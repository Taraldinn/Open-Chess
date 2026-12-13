'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  generatePortalToken,
  pruneGoneSubscriptions,
} from '@/lib/notifications/dispatch';
import {
  formatCustomNoticeNotification,
  getVapidConfig,
  sendWebPush,
} from '@/lib/notifications/web-push';
import { sendNoticeSchema, type SendNoticeInput } from '@/lib/validations/notifications';
import { isSmtpConfigured } from '@/lib/email/smtp';
import { buildNoticeEmail, buildPortalLinkEmail, sendEmailBatch } from '@/lib/email/notice';
import { isDeliverableEmail, resolveEmailRecipients } from '@/lib/email/recipients';
import { logEmail } from '@/lib/email/log';
import { ensurePortalTokens } from '@/lib/email/portalTokens';
import { getRequestOrigin } from '@/lib/utils/origin';
import { assertTournamentAdmin } from './authGuards';

export async function ensurePlayerPortalTokenAction(
  tournamentId: string,
  playerId: string
): Promise<string> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data: player, error: playerErr } = await supabase
    .from('players')
    .select('id')
    .eq('id', playerId)
    .eq('tournament_id', tournamentId)
    .single();

  if (playerErr || !player) {
    throw new Error('Player not found in this tournament.');
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('player_portal_tokens')
    .select('token')
    .eq('tournament_id', tournamentId)
    .eq('player_id', playerId)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(fetchErr.message);
  }

  if (existing?.token) {
    return existing.token;
  }

  const { error: upsertErr } = await supabase
    .from('player_portal_tokens')
    .upsert(
      {
        player_id: playerId,
        tournament_id: tournamentId,
        token: generatePortalToken(),
      },
      { onConflict: 'player_id', ignoreDuplicates: true }
    );

  if (upsertErr) {
    throw new Error(upsertErr.message);
  }

  const { data: row, error: selectErr } = await supabase
    .from('player_portal_tokens')
    .select('token')
    .eq('player_id', playerId)
    .single();

  if (selectErr || !row?.token) {
    throw new Error(selectErr?.message || 'Failed to resolve player portal token.');
  }

  return row.token;
}

export async function getPlayerPortalTokensMapAction(
  tournamentId: string
): Promise<Record<string, string>> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data, error } = await supabase
    .from('player_portal_tokens')
    .select('player_id, token')
    .eq('tournament_id', tournamentId);

  if (error) {
    throw new Error(error.message);
  }

  const tokenMap: Record<string, string> = {};
  for (const row of data || []) {
    if (row.player_id && row.token) {
      tokenMap[row.player_id] = row.token;
    }
  }
  return tokenMap;
}

export async function sendTournamentNoticeAction(
  tournamentId: string,
  input: SendNoticeInput
) {
  const { user, tournament } = await assertTournamentAdmin(tournamentId);
  const validated = sendNoticeSchema.parse(input);
  const supabase = (await createClient()) as any;

  // null = all participants; otherwise only these players receive the notice.
  let recipientIds: string[] | null = null;
  if (validated.recipientMode === 'selected') {
    const uniqueIds = Array.from(new Set(validated.playerIds));
    const { data: validPlayers, error: playersErr } = await supabase
      .from('players')
      .select('id')
      .eq('tournament_id', tournamentId)
      .in('id', uniqueIds);

    if (playersErr) {
      throw new Error(playersErr.message);
    }

    const validSet = new Set((validPlayers || []).map((p: any) => p.id));
    if (uniqueIds.some((id) => !validSet.has(id))) {
      throw new Error('Some selected participants are not in this tournament.');
    }
    recipientIds = uniqueIds;
  }

  const { data: notice, error: insertErr } = await supabase
    .from('tournament_notices')
    .insert({
      tournament_id: tournamentId,
      title: validated.title,
      body: validated.body,
      created_by: user.id,
      recipient_player_ids: recipientIds,
      email_rule: validated.emailRule,
    })
    .select()
    .single();

  if (insertErr) {
    throw new Error(insertErr.message);
  }

  let sentCount = 0;
  let prunedCount = 0;

  const vapid = getVapidConfig();
  if (vapid) {
    try {
      const { data: allSubscriptions } = await supabase
        .from('push_subscriptions')
        .select('id, player_id, endpoint, p256dh, auth')
        .eq('tournament_id', tournamentId);

      const recipientSet = recipientIds ? new Set(recipientIds) : null;
      const subscriptions = (allSubscriptions || []).filter(
        (sub: any) => !recipientSet || recipientSet.has(sub.player_id)
      );

      if (subscriptions.length > 0) {
        const { data: tokenRows } = await supabase
          .from('player_portal_tokens')
          .select('player_id, token')
          .eq('tournament_id', tournamentId);

        const tokenMap = new Map<string, string>();
        for (const row of tokenRows || []) {
          if (row.player_id && row.token) {
            tokenMap.set(row.player_id, row.token);
          }
        }

        const goneEndpoints: string[] = [];

        await Promise.all(
          subscriptions.map(async (sub: any) => {
            try {
              const portalToken = tokenMap.get(sub.player_id) || '';
              const payload = formatCustomNoticeNotification({
                slug: tournament.slug,
                portalToken,
                title: validated.title,
                body: validated.body,
                ...(notice?.id ? { tag: `notice-${notice.id}` } : {}),
              });

              const result = await sendWebPush(
                {
                  endpoint: sub.endpoint,
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
                payload,
                vapid
              );

              if (result.ok) {
                sentCount++;
              } else if (result.gone) {
                goneEndpoints.push(sub.endpoint);
              }
            } catch (pushErr) {
              console.warn('Failed to send notice push notification:', pushErr);
            }
          })
        );

        prunedCount = await pruneGoneSubscriptions(
          supabase,
          tournamentId,
          goneEndpoints
        );
      }
    } catch (err) {
      console.warn('Error dispatching notice push notifications:', err);
    }
  }

  // Email delivery: participants per the chosen rule, plus custom addresses.
  const emailConfigured = isSmtpConfigured();
  let emailSent = 0;
  let emailFailed: { to: string; error: string }[] = [];
  let emailSkippedNoAddress = 0;
  let emailError: string | null = null;

  const wantsEmail = validated.emailRule !== 'off' || validated.extraEmails.length > 0;
  if (wantsEmail && emailConfigured) {
    try {
      const [
        { data: playerRows, error: playersLookupErr },
        { data: contactRows, error: contactsLookupErr },
        { data: subRows, error: subsLookupErr },
      ] = await Promise.all([
        supabase.from('players').select('id, name').eq('tournament_id', tournamentId),
        supabase
          .from('participant_contacts')
          .select('player_id, email')
          .eq('tournament_id', tournamentId),
        supabase.from('push_subscriptions').select('player_id').eq('tournament_id', tournamentId),
      ]);

      const lookupErr = playersLookupErr || contactsLookupErr || subsLookupErr;
      if (lookupErr) throw new Error(lookupErr.message);

      const emailByPlayerId: Record<string, string> = {};
      for (const c of contactRows || []) {
        if (c.player_id && c.email) emailByPlayerId[c.player_id] = c.email;
      }

      const { recipients, skippedNoEmail } = resolveEmailRecipients({
        rule: validated.emailRule,
        audiencePlayerIds: recipientIds,
        players: playerRows || [],
        emailByPlayerId,
        subscribedPlayerIds: new Set((subRows || []).map((r: any) => r.player_id)),
        extraEmails: validated.extraEmails,
      });
      emailSkippedNoAddress = skippedNoEmail;

      if (recipients.length > 0) {
        const origin = await getRequestOrigin();
        const tokens = await ensurePortalTokens(
          supabase,
          tournamentId,
          recipients.flatMap((r) => (r.playerId ? [r.playerId] : []))
        );
        const items = recipients.map((r) => {
          const token = r.playerId ? tokens[r.playerId] : null;
          const built = buildNoticeEmail({
            tournamentName: tournament.name,
            title: validated.title,
            bodyMarkdown: validated.body,
            portalUrl: token ? `${origin}/t/${tournament.slug}/my/${token}` : null,
          });
          return { to: r.email, ...built };
        });
        const batch = await sendEmailBatch(items);
        emailSent = batch.sent;
        emailFailed = batch.failed;
      }

      if (notice?.id) {
        await supabase
          .from('tournament_notices')
          .update({ email_sent_count: emailSent })
          .eq('id', notice.id);
        notice.email_sent_count = emailSent;
      }
    } catch (err: any) {
      console.warn('Error dispatching notice emails:', err);
      emailError = err?.message || 'Email delivery failed.';
    }
  }

  revalidatePath(`/t/${tournament.slug}`);
  revalidatePath(`/t/${tournament.slug}/manage/notices`);

  return {
    success: true,
    notice,
    sentCount,
    prunedCount,
    emailConfigured,
    emailSent,
    emailFailed,
    emailSkippedNoAddress,
    emailError,
  };
}

export async function getTournamentNoticesAction(tournamentId: string) {
  const supabase = (await createClient()) as any;
  const { data, error } = await supabase
    .from('tournament_notices')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return data || [];
}

export async function getTournamentSubscriberCountAction(
  tournamentId: string
): Promise<number> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { count, error } = await supabase
    .from('push_subscriptions')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

export async function getNoticeAudienceInfoAction(tournamentId: string): Promise<{
  players: { id: string; hasEmail: boolean; hasPush: boolean }[];
  smtpConfigured: boolean;
}> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const [{ data: players, error: pErr }, { data: contacts }, { data: subs }] = await Promise.all([
    supabase.from('players').select('id').eq('tournament_id', tournamentId),
    supabase
      .from('participant_contacts')
      .select('player_id, email')
      .eq('tournament_id', tournamentId),
    supabase.from('push_subscriptions').select('player_id').eq('tournament_id', tournamentId),
  ]);
  if (pErr) throw new Error(pErr.message);

  const withEmail = new Set(
    (contacts || [])
      .filter((c: any) => c.email && isDeliverableEmail(String(c.email).trim()))
      .map((c: any) => c.player_id)
  );
  const withPush = new Set((subs || []).map((s: any) => s.player_id));
  return {
    players: (players || []).map((p: any) => ({
      id: p.id,
      hasEmail: withEmail.has(p.id),
      hasPush: withPush.has(p.id),
    })),
    smtpConfigured: isSmtpConfigured(),
  };
}

export async function getPlayerEmailIdsAction(tournamentId: string): Promise<string[]> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data, error } = await supabase
    .from('participant_contacts')
    .select('player_id, email')
    .eq('tournament_id', tournamentId);
  if (error) {
    // Only drives button state on the players page; never block that page on it.
    console.warn('Could not load participant contacts:', error.message);
    return [];
  }

  return (data || [])
    .filter((c: any) => c.player_id && c.email && isDeliverableEmail(String(c.email).trim()))
    .map((c: any) => c.player_id as string);
}

export async function emailPlayerPortalLinksAction(
  tournamentId: string,
  playerIds: string[]
): Promise<{
  sent: number;
  failed: { to: string; error: string }[];
  skippedNoEmail: number;
  smtpConfigured: boolean;
}> {
  const { tournament } = await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;
  const ids = Array.from(new Set(playerIds));

  if (!isSmtpConfigured()) {
    return { sent: 0, failed: [], skippedNoEmail: 0, smtpConfigured: false };
  }
  if (ids.length === 0) {
    return { sent: 0, failed: [], skippedNoEmail: 0, smtpConfigured: true };
  }

  const { data: players, error: playersErr } = await supabase
    .from('players')
    .select('id, name')
    .eq('tournament_id', tournamentId)
    .in('id', ids);
  if (playersErr) throw new Error(playersErr.message);
  if ((players || []).length !== ids.length) {
    throw new Error('Some selected participants are not in this tournament.');
  }

  const { data: contacts, error: contactsErr } = await supabase
    .from('participant_contacts')
    .select('player_id, email')
    .eq('tournament_id', tournamentId)
    .in('player_id', ids);
  if (contactsErr) throw new Error(contactsErr.message);

  const emailByPlayerId = new Map<string, string>();
  for (const c of contacts || []) {
    if (c.player_id && c.email && isDeliverableEmail(String(c.email).trim())) {
      emailByPlayerId.set(c.player_id, String(c.email).trim());
    }
  }

  const targets = (players as { id: string; name: string }[]).filter((p) =>
    emailByPlayerId.has(p.id)
  );
  const skippedNoEmail = ids.length - targets.length;
  if (targets.length === 0) {
    return { sent: 0, failed: [], skippedNoEmail, smtpConfigured: true };
  }

  const tokens = await ensurePortalTokens(
    supabase,
    tournamentId,
    targets.map((p) => p.id)
  );
  const origin = await getRequestOrigin();
  const batch = await sendEmailBatch(
    targets.map((p) => ({
      to: emailByPlayerId.get(p.id)!,
      ...buildPortalLinkEmail({
        tournamentName: tournament.name,
        playerName: p.name,
        portalUrl: `${origin}/t/${tournament.slug}/my/${tokens[p.id]}`,
      }),
    }))
  );

  await logEmail(supabase, tournamentId, {
    subject: 'Private URLs',
    sent: batch.sent,
    failed: batch.failed.length,
    skipped: skippedNoEmail,
  });
  return { sent: batch.sent, failed: batch.failed, skippedNoEmail, smtpConfigured: true };
}
