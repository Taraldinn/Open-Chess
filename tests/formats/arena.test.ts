import { describe, expect, it } from 'vitest';
import { getFormatEngine } from '@/lib/formats';
import { ArenaEngine } from '@/lib/formats/arena';
import type { PastGame, PlayerInfo, TournamentSettings } from '@/lib/formats/types';

const settings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: [],
  allowLateEntry: false,
};

describe('ArenaEngine', () => {
  const engine = new ArenaEngine();

  it('is registered in getFormatEngine for arena', () => {
    expect(getFormatEngine('arena')).toBeInstanceOf(ArenaEngine);
  });

  it('awards Lichess-style fire-streak bonus (4 pts) on 3rd+ consecutive win and avoids immediate rematches', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', seed: 2, status: 'active' },
      { id: 'p3', name: 'Charlie', seed: 3, status: 'active' },
      { id: 'p4', name: 'David', seed: 4, status: 'active' },
    ];

    const pastGames: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' }, // p1: 2 pts (streak 1)
      { id: 'g2', roundNumber: 1, board: 2, whiteId: 'p3', blackId: 'p4', result: 'white_win' }, // p3: 2 pts
      { id: 'g3', roundNumber: 2, board: 1, whiteId: 'p1', blackId: 'p3', result: 'white_win' }, // p1: 2+2=4 pts (streak 2 -> fire!)
      { id: 'g4', roundNumber: 2, board: 2, whiteId: 'p2', blackId: 'p4', result: 'draw' },
      { id: 'g5', roundNumber: 3, board: 1, whiteId: 'p4', blackId: 'p1', result: 'black_win' }, // p1: 4+4=8 pts!
    ];

    const standings = engine.computeStandings({ players, games: pastGames, settings });
    expect(standings[0].playerId).toBe('p1');
    expect(standings[0].score).toBe(8);

    // Round 4 should avoid pairing p1 vs p4 again (their Round 3 matchup)
    const r4 = engine.generateRound({
      tournamentId: 'arena-4',
      roundNumber: 4,
      players,
      pastGames,
      settings,
    });
    const p1Board = r4.boards.find((b) => b.whiteId === 'p1' || b.blackId === 'p1')!;
    const p1Opp = p1Board.whiteId === 'p1' ? p1Board.blackId : p1Board.whiteId;
    expect(p1Opp).not.toBe('p4');
  });
});
