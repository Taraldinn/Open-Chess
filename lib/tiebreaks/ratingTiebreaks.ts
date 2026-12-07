import type { TiebreakContext } from './types';

function getPlayedRatedOpponents(ctx: TiebreakContext): { oppRatings: number[]; points: number; count: number } {
  const { playerId, players, games } = ctx;
  const ratingById = new Map(players.map((p) => [p.id, p.rating ?? null]));
  const oppRatings: number[] = [];
  let points = 0;
  let count = 0;

  for (const g of games) {
    if (g.whiteId !== playerId && g.blackId !== playerId) continue;
    if (g.result !== 'white_win' && g.result !== 'black_win' && g.result !== 'draw') continue;
    if (!g.whiteId || !g.blackId) continue;

    const isWhite = g.whiteId === playerId;
    const oppId = isWhite ? g.blackId : g.whiteId;
    const oppRating = ratingById.get(oppId);
    if (oppRating == null || oppRating <= 0) continue;

    oppRatings.push(oppRating);
    count++;
    if ((isWhite && g.result === 'white_win') || (!isWhite && g.result === 'black_win')) {
      points += 1;
    } else if (g.result === 'draw') {
      points += 0.5;
    }
  }

  return { oppRatings, points, count };
}

/**
 * Average Rating of Opponents (AROC):
 * Mean rating of rated opponents played over the board.
 */
export function computeAroc(ctx: TiebreakContext): number {
  const { oppRatings } = getPlayedRatedOpponents(ctx);
  if (oppRatings.length === 0) return 0;

  const sum = oppRatings.reduce((acc, r) => acc + r, 0);
  return Math.round(sum / oppRatings.length);
}

/**
 * Average Rating of Opponents Cut-1 (AROC-1):
 * Mean rating of rated opponents after dropping the lowest-rated opponent.
 */
export function computeArocCut1(ctx: TiebreakContext): number {
  const { oppRatings } = getPlayedRatedOpponents(ctx);
  if (oppRatings.length <= 1) return 0;

  const minRating = Math.min(...oppRatings);
  const sum = oppRatings.reduce((acc, r) => acc + r, 0) - minRating;
  return Math.round(sum / (oppRatings.length - 1));
}

/**
 * FIDE Tournament Performance Rating (TPR):
 * Rp = Ra + dp, using standard Elo logistic inverse dp = -400 * log10(1/p - 1),
 * clamped at +800 for 100% score and -800 for 0% score.
 */
export function computePerformanceRating(ctx: TiebreakContext): number {
  const { oppRatings, points, count } = getPlayedRatedOpponents(ctx);
  if (count === 0) return 0;

  const avgRating = oppRatings.reduce((acc, r) => acc + r, 0) / oppRatings.length;
  const pct = points / count;

  let dp = 0;
  if (pct >= 1) {
    dp = 800;
  } else if (pct <= 0) {
    dp = -800;
  } else {
    dp = -400 * Math.log10(1 / pct - 1);
  }

  return Math.round(avgRating + dp);
}
