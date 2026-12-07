import { describe, expect, it } from 'vitest';
import { getFormatEngine } from '@/lib/formats';
import { DoubleEliminationEngine } from '@/lib/formats/doubleElimination';
import type { PastGame, PlayerInfo, TournamentSettings } from '@/lib/formats/types';

const defaultSettings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: [],
  allowLateEntry: false,
};

function createPlayers(count: number): PlayerInfo[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${i + 1}`,
    name: `Player ${i + 1}`,
    seed: i + 1,
    status: 'active',
  }));
}

describe('DoubleEliminationEngine', () => {
  const engine = new DoubleEliminationEngine();

  it('is registered in getFormatEngine for double_elimination', () => {
    expect(getFormatEngine('double_elimination')).toBeInstanceOf(DoubleEliminationEngine);
  });

  it('keeps 1-loss players alive in the Losers Bracket and eliminates 2-loss players', () => {
    const players = createPlayers(4);

    // Round 1: p-1 vs p-4, p-2 vs p-3
    const r1 = engine.generateRound({
      tournamentId: 'de-4',
      roundNumber: 1,
      players,
      pastGames: [],
      settings: defaultSettings,
    });
    expect(r1.boards.length).toBe(2);

    const pastGames: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: r1.boards[0].whiteId, blackId: r1.boards[0].blackId, result: 'white_win' },
      { id: 'g2', roundNumber: 1, board: 2, whiteId: r1.boards[1].whiteId, blackId: r1.boards[1].blackId, result: 'white_win' },
    ];

    // Round 2: Winners (p-1 vs p-2) AND Losers (p-4 vs p-3) both play
    const r2 = engine.generateRound({
      tournamentId: 'de-4',
      roundNumber: 2,
      players,
      pastGames,
      settings: defaultSettings,
    });
    expect(r2.boards.length).toBe(2);

    // Suppose p-1 wins WB and p-3 wins LB -> p-4 now has 2 losses (eliminated)
    pastGames.push(
      { id: 'g3', roundNumber: 2, board: 1, whiteId: 'p-1', blackId: 'p-2', result: 'white_win' },
      { id: 'g4', roundNumber: 2, board: 2, whiteId: 'p-4', blackId: 'p-3', result: 'black_win' }
    );

    // Round 3: Losers Final (p-2 vs p-3) while p-1 waits undefeated
    const r3 = engine.generateRound({
      tournamentId: 'de-4',
      roundNumber: 3,
      players,
      pastGames,
      settings: defaultSettings,
    });
    expect(r3.boards.some((b) => !b.isBye && b.whiteId === 'p-2' && b.blackId === 'p-3')).toBe(true);

    // p-2 wins Losers Final -> Grand Final is p-1 (0 losses) vs p-2 (1 loss)
    pastGames.push({ id: 'g5', roundNumber: 3, board: 1, whiteId: 'p-2', blackId: 'p-3', result: 'white_win' });
    const r4 = engine.generateRound({
      tournamentId: 'de-4',
      roundNumber: 4,
      players,
      pastGames,
      settings: defaultSettings,
    });
    expect(r4.boards.length).toBe(1);
    expect(r4.boards[0].whiteId).toBe('p-1');
    expect(r4.boards[0].blackId).toBe('p-2');

    // p-1 wins Grand Final -> p-2 has 2 losses -> tournament complete
    pastGames.push({ id: 'g6', roundNumber: 4, board: 1, whiteId: 'p-1', blackId: 'p-2', result: 'white_win' });
    const r5 = engine.generateRound({
      tournamentId: 'de-4',
      roundNumber: 5,
      players,
      pastGames,
      settings: defaultSettings,
    });
    expect(r5.boards.length).toBe(0);

    const standings = engine.computeStandings({ players, games: pastGames, settings: defaultSettings });
    expect(standings[0].playerId).toBe('p-1');
    expect(standings[1].playerId).toBe('p-2');
  });
});
