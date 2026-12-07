import type { TiebreakContext } from './types';

/**
 * FIDE Greater Number of Games Played with Black:
 * Counts played over-the-board games where the player had the Black pieces (excludes forfeits/byes/unplayed).
 */
export function computeGamesWithBlack(ctx: TiebreakContext): number {
  const { playerId, games } = ctx;
  let count = 0;

  for (const g of games) {
    if (g.blackId !== playerId) continue;
    if (g.result === 'white_win' || g.result === 'black_win' || g.result === 'draw') {
      count++;
    }
  }

  return count;
}
