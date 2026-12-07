import { describe, expect, it } from 'vitest';
import { generatePgnExport } from '@/lib/exports/pgn';
import type { PastGame, PlayerInfo } from '@/lib/formats/types';

describe('PGN Export', () => {
  it('generates valid PGN headers and results for played games while excluding byes', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', rating: 2100, seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', rating: 1950, seed: 2, status: 'active' },
    ];

    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' },
      { id: 'g2', roundNumber: 2, board: 1, whiteId: 'p1', blackId: null, result: 'bye' },
    ];

    const pgn = generatePgnExport({
      tournamentName: 'Club Open',
      venue: 'Main Hall',
      startDate: '2026-12-07T00:00:00Z',
      players,
      games,
    });

    expect(pgn).toContain('[Event "Club Open"]');
    expect(pgn).toContain('[Round "1.1"]');
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('[Black "Bob"]');
    expect(pgn).toContain('[WhiteElo "2100"]');
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn).not.toContain('[Round "2.1"]');
  });
});
