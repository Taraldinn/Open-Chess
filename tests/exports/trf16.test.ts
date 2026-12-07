import { describe, expect, it } from 'vitest';
import { generateTrf16Export } from '@/lib/exports/trf16';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import type { PastGame, PlayerInfo, TournamentSettings } from '@/lib/formats/types';

const settings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: ['buchholz'],
  allowLateEntry: false,
};

describe('FIDE TRF16 Export', () => {
  it('generates valid 012/062/072 headers and 001 player lines with FIDE metadata and round codes', () => {
    const players: PlayerInfo[] = [
      {
        id: 'p1',
        name: 'Carlsen, Magnus',
        rating: 2830,
        seed: 1,
        status: 'active',
        title: 'GM',
        federation: 'NOR',
        fideId: '1503014',
        birthYear: 1990,
      },
      {
        id: 'p2',
        name: 'Nakamura, Hikaru',
        rating: 2794,
        seed: 2,
        status: 'active',
        title: 'GM',
        federation: 'USA',
        fideId: '2016192',
        birthYear: 1987,
      },
    ];

    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' },
      { id: 'g2', roundNumber: 2, board: 1, whiteId: 'p1', blackId: null, result: 'half_point_bye' },
      { id: 'g3', roundNumber: 2, board: 2, whiteId: 'p2', blackId: null, result: 'zero_point_bye' },
    ];

    const standings = computeStandingsEngine({ players, games, settings });
    const trf = generateTrf16Export({
      tournamentName: 'Open Chess Masters',
      venue: 'Oslo',
      startDate: '2026-12-07T00:00:00Z',
      timeControl: '90+30',
      format: 'swiss',
      totalRounds: 2,
      players,
      games,
      standings,
    });

    expect(trf).toContain('012 Open Chess Masters');
    expect(trf).toContain('022 Oslo');
    expect(trf).toContain('042 2026/12/07');
    expect(trf).toContain('062 2');
    expect(trf).toContain('072 2');
    expect(trf).toContain('001    1    GM Carlsen, Magnus');
    expect(trf).toContain('0002 w 1  0000 - H');
    expect(trf).toContain('0001 b 0  0000 - Z');
  });
});
