import type { TiebreakContext } from './types';

/**
 * FIDE Koya System (Round Robin):
 * Points scored against all opponents who achieved 50% or more of the maximum possible score.
 */
export function computeKoya(ctx: TiebreakContext): number {
  const { playerId, games, scores, settings } = ctx;
  const maxRound = games.reduce((max, g) => (g.roundNumber > max ? g.roundNumber : max), 0);
  if (maxRound === 0) return 0;

  const winPts = settings.winPoints ?? 1;
  const drawPts = settings.drawPoints ?? 0.5;
  const threshold = (maxRound * winPts) / 2;

  let koya = 0;
  for (const g of games) {
    if (g.whiteId !== playerId && g.blackId !== playerId) continue;
    if (g.result === 'bye' || g.result === 'unplayed' || !g.whiteId || !g.blackId) continue;

    const isWhite = g.whiteId === playerId;
    const oppId = isWhite ? g.blackId : g.whiteId;
    const oppScore = scores.get(oppId) ?? 0;
    if (oppScore < threshold) continue;

    const won =
      (isWhite && (g.result === 'white_win' || g.result === 'black_forfeit_win')) ||
      (!isWhite && (g.result === 'black_win' || g.result === 'white_forfeit_win'));

    if (won) koya += winPts;
    else if (g.result === 'draw') koya += drawPts;
  }

  return koya;
}
