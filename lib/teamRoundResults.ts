import type { PastGame } from '@/lib/formats/types';

export interface TeamRoundResult {
  opponentId: string | null;
  own: number;
  other: number;
  decided: boolean;
  /** Boards of the match still without a result. */
  pending: number;
}

function whitePoints(result: PastGame['result']): [number, number] | null {
  switch (result) {
    case 'white_win':
    case 'black_forfeit_win':
      return [1, 0];
    case 'black_win':
    case 'white_forfeit_win':
      return [0, 1];
    case 'draw':
      return [0.5, 0.5];
    case 'double_forfeit':
      return [0, 0];
    default:
      return null;
  }
}

/** Round number -> team id -> who that team met and the board score. */
export function teamRoundResults(games: PastGame[], teamOf: (playerId: string) => string | undefined) {
  const rounds = new Map<number, Map<string, TeamRoundResult>>();
  // Empty boards last, so they add to a match that already exists.
  const ordered = [...games].sort((a, b) => Number(!a.blackId) - Number(!b.blackId));
  for (const g of ordered) {
    const round = rounds.get(g.roundNumber) ?? new Map<string, TeamRoundResult>();
    rounds.set(g.roundNumber, round);
    const white = g.whiteId ? teamOf(g.whiteId) : undefined;
    const black = g.blackId ? teamOf(g.blackId) : undefined;

    if (!g.blackId || !black) {
      if (!white) continue;
      const match = round.get(white);
      if (!match) round.set(white, { opponentId: null, own: 0, other: 0, decided: false, pending: 0 });
      else if (match.opponentId) {
        // Walkover board inside a match: the point counts for this team.
        const pts = g.result === 'bye' ? 1 : g.result === 'half_point_bye' ? 0.5 : 0;
        match.own += pts;
        match.decided = true;
        const opp = round.get(match.opponentId);
        if (opp) opp.other += pts;
      }
      continue;
    }
    if (!white) continue;

    const points = whitePoints(g.result);
    for (const [team, opp, side] of [
      [white, black, 0],
      [black, white, 1],
    ] as const) {
      const entry = round.get(team) ?? { opponentId: opp, own: 0, other: 0, decided: false, pending: 0 };
      if (points) {
        entry.own += points[side];
        entry.other += points[1 - side];
        entry.decided = true;
      } else entry.pending += 1;
      round.set(team, entry);
    }
  }
  return rounds;
}
