import { describe, expect, it } from 'vitest';
import { getFormatEngine } from '@/lib/formats';
import { ScheveningenEngine } from '@/lib/formats/scheveningen';
import type { PlayerInfo, TournamentSettings } from '@/lib/formats/types';

const defaultSettings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: ['sonneborn_berger'],
  allowLateEntry: false,
};

describe('ScheveningenEngine', () => {
  const engine = new ScheveningenEngine();

  it('is registered in getFormatEngine for scheveningen', () => {
    expect(getFormatEngine('scheveningen')).toBeInstanceOf(ScheveningenEngine);
  });

  it('pairs every player in Team A against every player in Team B exactly once over N rounds', () => {
    const players: PlayerInfo[] = [
      { id: 'a1', name: 'A1', seed: 1, status: 'active', teamId: 'team-a' },
      { id: 'a2', name: 'A2', seed: 2, status: 'active', teamId: 'team-a' },
      { id: 'a3', name: 'A3', seed: 3, status: 'active', teamId: 'team-a' },
      { id: 'b1', name: 'B1', seed: 1, status: 'active', teamId: 'team-b' },
      { id: 'b2', name: 'B2', seed: 2, status: 'active', teamId: 'team-b' },
      { id: 'b3', name: 'B3', seed: 3, status: 'active', teamId: 'team-b' },
    ];

    const matchups = new Set<string>();

    for (let round = 1; round <= 3; round++) {
      const pairing = engine.generateRound({
        tournamentId: 'schev-3',
        roundNumber: round,
        players,
        pastGames: [],
        settings: defaultSettings,
      });

      expect(pairing.boards.length).toBe(3);
      for (const b of pairing.boards) {
        expect(b.whiteId![0]).not.toBe(b.blackId![0]); // Never same team
        const key = b.whiteId! < b.blackId! ? `${b.whiteId}-${b.blackId}` : `${b.blackId}-${b.whiteId}`;
        expect(matchups.has(key)).toBe(false);
        matchups.add(key);
      }
    }

    // 3 x 3 = 9 distinct cross-team pairings
    expect(matchups.size).toBe(9);
  });
});
