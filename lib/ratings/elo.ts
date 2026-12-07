import type { PastGame, PlayerInfo } from '@/lib/formats/types';

export interface LiveRatingResult {
  delta: number;
  expectedScore: number;
  actualScore: number;
  ratedGames: number;
}

/**
 * Estimates FIDE-style live Elo rating change (Delta R) over played rated OTB games.
 * Returns null if the player is unrated or has played no rated opponents.
 */
export function computeLiveRatingDelta(
  playerId: string,
  players: PlayerInfo[],
  games: PastGame[],
  kFactor?: number
): LiveRatingResult | null {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const player = playerMap.get(playerId);
  if (!player?.rating || player.rating <= 0) return null;

  const k = kFactor ?? (player.rating >= 2400 ? 10 : 20);
  let expectedScore = 0;
  let actualScore = 0;
  let ratedGames = 0;

  for (const g of games) {
    if (g.whiteId !== playerId && g.blackId !== playerId) continue;
    if (g.result !== 'white_win' && g.result !== 'black_win' && g.result !== 'draw') continue;
    if (!g.whiteId || !g.blackId) continue;

    const isWhite = g.whiteId === playerId;
    const opp = playerMap.get(isWhite ? g.blackId : g.whiteId);
    if (!opp?.rating || opp.rating <= 0) continue;

    const diff = opp.rating - player.rating;
    const expected = 1 / (1 + Math.pow(10, diff / 400));
    expectedScore += expected;

    if ((isWhite && g.result === 'white_win') || (!isWhite && g.result === 'black_win')) {
      actualScore += 1;
    } else if (g.result === 'draw') {
      actualScore += 0.5;
    }
    ratedGames++;
  }

  if (ratedGames === 0) return null;

  const delta = Math.round(k * (actualScore - expectedScore) * 10) / 10;
  return {
    delta,
    expectedScore: Math.round(expectedScore * 100) / 100,
    actualScore,
    ratedGames,
  };
}
