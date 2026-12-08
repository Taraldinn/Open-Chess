'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  formatCustomNoticeNotification,
  formatMatchupNotification,
  getVapidConfig,
  sendWebPush,
} from '@/lib/notifications/web-push';
import { sendNoticeSchema, type SendNoticeInput } from '@/lib/validations/notifications';
import { assertTournamentAdmin } from './authGuards';

export function generatePortalToken(): string {
  return `pt_${crypto.randomUUID().replace(/-/g, '')}`;
}

export async function ensurePlayerPortalTokenAction(
  tournamentId: string,
  playerId: string
): Promise<string> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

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

  const token = generatePortalToken();
  const { data: inserted, error: insertErr } = await supabase
    .from('player_portal_tokens')
    .insert({
      player_id: playerId,
      tournament_id: tournamentId,
      token,
    })
    .select('token')
    .single();

  if (insertErr) {
    throw new Error(insertErr.message);
  }

  return inserted?.token || token;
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

async function pruneGoneSubscriptions(
  supabase: any,
  tournamentId: string,
  endpoints: string[]
): Promise<number> {
  if (endpoints.length === 0) return 0;
  try {
    const uniqueEndpoints = Array.from(new Set(endpoints));
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('tournament_id', tournamentId)
      .in('endpoint', uniqueEndpoints);
    if (error) {
      console.warn('Failed to prune expired push subscriptions:', error.message);
      return 0;
    }
    return uniqueEndpoints.length;
  } catch (err) {
    console.warn('Error pruning expired push subscriptions:', err);
    return 0;
  }
}

export async function sendTournamentNoticeAction(
  tournamentId: string,
  input: SendNoticeInput
) {
  const { user, tournament } = await assertTournamentAdmin(tournamentId);
  const validated = sendNoticeSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data: notice, error: insertErr } = await supabase
    .from('tournament_notices')
    .insert({
      tournament_id: tournamentId,
      title: validated.title,
      body: validated.body,
      created_by: user.id,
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
      const { data: subscriptions } = await supabase
        .from('push_subscriptions')
        .select('id, player_id, endpoint, p256dh, auth')
        .eq('tournament_id', tournamentId);

      if (subscriptions && subscriptions.length > 0) {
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

export async function notifyRoundPairings(
  tournamentId: string,
  roundNumber: number
): Promise<void> {
  try {
    const vapid = getVapidConfig();
    if (!vapid) return;

    const supabase = (await createClient()) as any;

    const { data: subscriptions } = await supabase
      .from('push_subscriptions')
      .select('id, player_id, endpoint, p256dh, auth')
      .eq('tournament_id', tournamentId);

    if (!subscriptions || subscriptions.length === 0) return;

    const { data: tournament } = await supabase
      .from('tournaments')
      .select('id, name, slug')
      .eq('id', tournamentId)
      .single();

    if (!tournament) return;

    const { data: round } = await supabase
      .from('rounds')
      .select('id, number')
      .eq('tournament_id', tournamentId)
      .eq('number', roundNumber)
      .single();

    if (!round) return;

    const { data: games } = await supabase
      .from('games')
      .select('id, board, white_id, black_id, result')
      .eq('tournament_id', tournamentId)
      .eq('round_id', round.id);

    if (!games || games.length === 0) return;

    const [{ data: players }, { data: tokenRows }] = await Promise.all([
      supabase
        .from('players')
        .select('id, name, rating')
        .eq('tournament_id', tournamentId),
      supabase
        .from('player_portal_tokens')
        .select('player_id, token')
        .eq('tournament_id', tournamentId),
    ]);

    const playerMap = new Map<
      string,
      { id: string; name: string; rating: number | null }
    >();
    for (const p of players || []) {
      playerMap.set(p.id, {
        id: p.id,
        name: p.name,
        rating: p.rating ?? null,
      });
    }

    const tokenMap = new Map<string, string>();
    for (const row of tokenRows || []) {
      if (row.player_id && row.token) {
        tokenMap.set(row.player_id, row.token);
      }
    }

    const subsByPlayer = new Map<string, any[]>();
    for (const sub of subscriptions) {
      if (!sub.player_id) continue;
      const list = subsByPlayer.get(sub.player_id) || [];
      list.push(sub);
      subsByPlayer.set(sub.player_id, list);
    }

    const goneEndpoints: string[] = [];
    const sendTasks: Promise<void>[] = [];

    const enqueuePlayerPush = (
      playerId: string,
      payload: ReturnType<typeof formatMatchupNotification>
    ) => {
      const playerSubs = subsByPlayer.get(playerId);
      if (!playerSubs || playerSubs.length === 0) return;

      for (const sub of playerSubs) {
        sendTasks.push(
          (async () => {
            try {
              const result = await sendWebPush(
                {
                  endpoint: sub.endpoint,
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
                payload,
                vapid
              );
              if (result.gone) {
                goneEndpoints.push(sub.endpoint);
              }
            } catch (err) {
              console.warn('Failed to send matchup push notification:', err);
            }
          })()
        );
      }
    };

    for (const game of games) {
      const isBye = game.black_id === null || game.result === 'bye';

      if (game.white_id) {
        const portalToken = tokenMap.get(game.white_id) || '';
        if (isBye) {
          enqueuePlayerPush(
            game.white_id,
            formatMatchupNotification({
              tournamentName: tournament.name,
              slug: tournament.slug,
              portalToken,
              roundNumber,
              isBye: true,
            })
          );
        } else {
          const opponent = game.black_id ? playerMap.get(game.black_id) : undefined;
          enqueuePlayerPush(
            game.white_id,
            formatMatchupNotification({
              tournamentName: tournament.name,
              slug: tournament.slug,
              portalToken,
              roundNumber,
              isBye: false,
              color: 'White',
              boardNumber: game.board,
              opponentName: opponent?.name ?? null,
              opponentRating: opponent?.rating ?? null,
            })
          );
        }
      }

      if (!isBye && game.black_id) {
        const portalToken = tokenMap.get(game.black_id) || '';
        const opponent = game.white_id ? playerMap.get(game.white_id) : undefined;
        enqueuePlayerPush(
          game.black_id,
          formatMatchupNotification({
            tournamentName: tournament.name,
            slug: tournament.slug,
            portalToken,
            roundNumber,
            isBye: false,
            color: 'Black',
            boardNumber: game.board,
            opponentName: opponent?.name ?? null,
            opponentRating: opponent?.rating ?? null,
          })
        );
      }
    }

    await Promise.all(sendTasks);
    await pruneGoneSubscriptions(supabase, tournamentId, goneEndpoints);
  } catch (err) {
    console.warn('notifyRoundPairings failed:', err);
  }
}
