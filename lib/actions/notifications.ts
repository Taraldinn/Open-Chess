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

  revalidatePath(`/t/${tournament.slug}`);
  revalidatePath(`/t/${tournament.slug}/manage/notices`);

  return {
    success: true,
    notice,
    sentCount,
    prunedCount,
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
