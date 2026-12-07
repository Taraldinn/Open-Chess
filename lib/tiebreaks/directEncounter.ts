import type { TiebreakContext } from './types';

/**
 * Computes FIDE Direct Encounter (head-to-head) points among players tied on the same score.
 * Returns 0 if fewer than 2 players share the score or if not all tied players have played each other.
 */
export function computeDirectEncounter(ctx: TiebreakContext): number {
  const { playerId, players, games, scores, settings } = ctx;
  const myScore = scores.get(playerId) ?? 0;
  const tiedIds = new Set(
    players.filter((p) => (scores.get(p.id) ?? 0) === myScore).map((p) => p.id)
  );

  if (tiedIds.size <= 1) return 0;

  // Verify every pair in the tied group has played at least one decisive/drawn/forfeited game
  const metPairs = new Set<string>();
  for (const g of games) {
    if (g.result === 'bye' || g.result === 'unplayed' || !g.whiteId || !g.blackId) continue;
    if (!tiedIds.has(g.whiteId) || !tiedIds.has(g.blackId)) continue;
    const key = g.whiteId < g.blackId ? `${g.whiteId}-${g.blackId}` : `${g.blackId}-${g.whiteId}`;
    metPairs.add(key);
  }

  const expectedPairs = (tiedIds.size * (tiedIds.size - 1)) / 2;
  if (metPairs.size < expectedPairs) {
    return 0;
  }

  const winPts = settings.winPoints ?? 1;
  const drawPts = settings.drawPoints ?? 0.5;
  let points = 0;

  for (const g of games) {
    if (g.result === 'bye' || g.result === 'unplayed' || !g.whiteId || !g.blackId) continue;
    if (g.whiteId !== playerId && g.blackId !== playerId) continue;

    const oppId = g.whiteId === playerId ? g.blackId : g.whiteId;
    if (!tiedIds.has(oppId)) continue;

    const isWhite = g.whiteId === playerId;
    const won =
      (isWhite && (g.result === 'white_win' || g.result === 'black_forfeit_win')) ||
      (!isWhite && (g.result === 'black_win' || g.result === 'white_forfeit_win'));
    const drawn = g.result === 'draw';

    if (won) points += winPts;
    else if (drawn) points += drawPts;
  }

  return points;
}
