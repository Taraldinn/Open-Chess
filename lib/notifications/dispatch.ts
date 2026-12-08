import { createClient } from '@/lib/supabase/server';
import {
  formatMatchupNotification,
  getVapidConfig,
  sendWebPush,
} from '@/lib/notifications/web-push';

export function generatePortalToken(): string {
  return `pt_${crypto.randomUUID().replace(/-/g, '')}`;
}

export async function pruneGoneSubscriptions(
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
      const isBye =
        game.black_id === null ||
        game.result === 'bye' ||
        game.result === 'half_point_bye' ||
        game.result === 'zero_point_bye';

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
