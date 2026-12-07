import type { TiebreakContext } from './types';
import { isByeResult } from '../formats/swiss/byes';

/**
 * FIDE Progressive Score (Cumulative):
 * Sum of the player's running cumulative score after each round 1..N.
 */
export function computeProgressive(ctx: TiebreakContext): number {
  const { playerId, games, settings } = ctx;
  const maxRound = games.reduce((max, g) => (g.roundNumber > max ? g.roundNumber : max), 0);
  if (maxRound === 0) return 0;

  const winPts = settings.winPoints ?? 1;
  const drawPts = settings.drawPoints ?? 0.5;
  const byePts = settings.byePoints ?? 1;

  const roundPoints = new Map<number, number>();
  for (const g of games) {
    if (g.whiteId !== playerId && g.blackId !== playerId) continue;
    if (g.result === 'unplayed') continue;

    let pts = 0;
    if (g.result === 'half_point_bye') {
      if (g.whiteId === playerId) pts = drawPts;
    } else if (g.result === 'zero_point_bye') {
      pts = 0;
    } else if (isByeResult(g.result) || g.blackId === null) {
      if (g.whiteId === playerId) pts = byePts;
    } else {
      const isWhite = g.whiteId === playerId;
      const won =
        (isWhite && (g.result === 'white_win' || g.result === 'black_forfeit_win')) ||
        (!isWhite && (g.result === 'black_win' || g.result === 'white_forfeit_win'));
      if (won) pts = winPts;
      else if (g.result === 'draw') pts = drawPts;
    }

    roundPoints.set(g.roundNumber, (roundPoints.get(g.roundNumber) ?? 0) + pts);
  }

  let running = 0;
  let progressive = 0;
  for (let r = 1; r <= maxRound; r++) {
    running += roundPoints.get(r) ?? 0;
    progressive += running;
  }

  return progressive;
}
