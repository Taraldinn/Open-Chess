import { describe, it, expect } from 'vitest';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import type { PastGame, PlayerInfo, TournamentSettings } from '@/lib/formats/types';

const testSettings: TournamentSettings = {
  winPoints: 1,
  drawPoints: 0.5,
  byePoints: 1,
  firstRound: 'seeded',
  tieBreaks: ['buchholz', 'sonneborn_berger', 'wins', 'direct_encounter'],
  allowLateEntry: false,
};

describe('Standings and Tiebreak Calculations', () => {
  it('correctly calculates score, Buchholz, and Sonneborn-Berger for a 4-player tournament', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', seed: 2, status: 'active' },
      { id: 'p3', name: 'Charlie', seed: 3, status: 'active' },
      { id: 'p4', name: 'David', seed: 4, status: 'active' },
    ];

    // Round 1:
    // Alice (W) beats Bob (B) -> Alice 1, Bob 0
    // Charlie (W) draws David (B) -> Charlie 0.5, David 0.5
    // Round 2:
    // Alice (B) beats Charlie (W) -> Alice 2, Charlie 0.5
    // Bob (W) beats David (B) -> Bob 1, David 0.5

    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' },
      { id: 'g2', roundNumber: 1, board: 2, whiteId: 'p3', blackId: 'p4', result: 'draw' },
      { id: 'g3', roundNumber: 2, board: 1, whiteId: 'p3', blackId: 'p1', result: 'black_win' },
      { id: 'g4', roundNumber: 2, board: 2, whiteId: 'p2', blackId: 'p4', result: 'white_win' },
    ];

    const standings = computeStandingsEngine({
      players,
      games,
      settings: testSettings,
    });

    expect(standings.length).toBe(4);

    // 1st: Alice (p1): 2 pts. Opponents: Bob (1 pt) + Charlie (0.5 pt) -> Buchholz = 1.5
    // Sonneborn-Berger: beat Bob (1.0) + beat Charlie (0.5) = 1.5
    const alice = standings.find((s) => s.playerId === 'p1')!;
    expect(alice.rank).toBe(1);
    expect(alice.score).toBe(2);
    expect(alice.wins).toBe(2);
    expect(alice.tiebreaks.buchholz).toBe(1.5);
    expect(alice.tiebreaks.sonneborn_berger).toBe(1.5);

    // 2nd: Bob (p2): 1 pt. Opponents: Alice (2 pts) + David (0.5 pt) -> Buchholz = 2.5
    // Sonneborn-Berger: lost to Alice (0), beat David (0.5) = 0.5
    const bob = standings.find((s) => s.playerId === 'p2')!;
    expect(bob.rank).toBe(2);
    expect(bob.score).toBe(1);
    expect(bob.wins).toBe(1);
    expect(bob.tiebreaks.buchholz).toBe(2.5);
    expect(bob.tiebreaks.sonneborn_berger).toBe(0.5);

    // 3rd & 4th: Charlie and David both have 0.5 pt
    // Charlie: Opponents: David (0.5) + Alice (2.0) -> Buchholz = 2.5
    // David: Opponents: Charlie (0.5) + Bob (1.0) -> Buchholz = 1.5
    // Charlie has higher Buchholz (2.5 > 1.5), so Charlie ranks above David!
    const charlie = standings.find((s) => s.playerId === 'p3')!;
    const david = standings.find((s) => s.playerId === 'p4')!;
    expect(charlie.score).toBe(0.5);
    expect(david.score).toBe(0.5);
    expect(charlie.tiebreaks.buchholz).toBe(2.5);
    expect(david.tiebreaks.buchholz).toBe(1.5);
    expect(charlie.rank).toBe(3);
    expect(david.rank).toBe(4);
  });

  it('computes direct_encounter only among tied players who all met, and excludes byes from played/wins', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', seed: 2, status: 'active' },
      { id: 'p3', name: 'Charlie', seed: 3, status: 'active' },
      { id: 'p4', name: 'David', seed: 4, status: 'active' },
    ];

    // p1 beats p2 in R1, p2 beats p3 in R2, p1 gets a bye in R2? Wait: give p2 and p3 identical Buchholz by symmetric opponents:
    // Actually test direct_encounter directly with tieBreaks: ['direct_encounter']
    const games: PastGame[] = [
      // R1: p1 beats p2, p3 beats p4
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p2', result: 'white_win' },
      { id: 'g2', roundNumber: 1, board: 2, whiteId: 'p3', blackId: 'p4', result: 'white_win' },
      // R2: p2 beats p3, p1 loses to p4 -> p1=1, p2=1, p3=1, p4=1? No:
      // Let's make p1=1, p2=1 (p1 beat p2, p2 beat p4, p1 lost to p3, p3=2, p4=0)
      { id: 'g3', roundNumber: 2, board: 1, whiteId: 'p1', blackId: 'p3', result: 'black_win' },
      { id: 'g4', roundNumber: 2, board: 2, whiteId: 'p2', blackId: 'p4', result: 'white_win' },
      // Unplayed R3 game should not affect Buchholz
      { id: 'g5', roundNumber: 3, board: 1, whiteId: 'p1', blackId: 'p4', result: 'unplayed' },
    ];

    const standings = computeStandingsEngine({
      players,
      games,
      settings: { ...testSettings, tieBreaks: ['direct_encounter'] },
    });

    const alice = standings.find((s) => s.playerId === 'p1')!;
    const bob = standings.find((s) => s.playerId === 'p2')!;
    expect(alice.score).toBe(1);
    expect(bob.score).toBe(1);
    expect(alice.tiebreaks.direct_encounter).toBe(1);
    expect(bob.tiebreaks.direct_encounter).toBe(0);
    expect(alice.rank).toBeLessThan(bob.rank);
    // Unplayed R3 game between p1 and p4 must not inflate Buchholz
    expect(alice.tiebreaks.buchholz).toBe(3); // p2 (1) + p3 (2)

    // Bye does not increment played or wins
    const byeStandings = computeStandingsEngine({
      players: [players[0], players[1]],
      games: [{ id: 'b1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: null, result: 'bye' }],
      settings: testSettings,
    });
    const p1Bye = byeStandings.find((s) => s.playerId === 'p1')!;
    expect(p1Bye.score).toBe(1);
    expect(p1Bye.played).toBe(0);
    expect(p1Bye.wins).toBe(0);
  });

  it('computes Buchholz Cut-2, Progressive, Koya, Games with Black, AROC, AROC-1, and Performance Rating', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', rating: 2100, seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', rating: 2000, seed: 2, status: 'active' },
      { id: 'p3', name: 'Charlie', rating: 1800, seed: 3, status: 'active' },
      { id: 'p4', name: 'David', rating: 1600, seed: 4, status: 'active' },
    ];

    // 3-round round-robin:
    // R1: p1(W) beats p4, p2(W) beats p3
    // R2: p1(B) draws p2, p3(W) beats p4
    // R3: p1(W) beats p3, p2(B) beats p4
    // Final scores: p1 = 2.5, p2 = 2.5, p3 = 1.0, p4 = 0.0
    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: 'p4', result: 'white_win' },
      { id: 'g2', roundNumber: 1, board: 2, whiteId: 'p2', blackId: 'p3', result: 'white_win' },
      { id: 'g3', roundNumber: 2, board: 1, whiteId: 'p2', blackId: 'p1', result: 'draw' },
      { id: 'g4', roundNumber: 2, board: 2, whiteId: 'p3', blackId: 'p4', result: 'white_win' },
      { id: 'g5', roundNumber: 3, board: 1, whiteId: 'p1', blackId: 'p3', result: 'white_win' },
      { id: 'g6', roundNumber: 3, board: 2, whiteId: 'p4', blackId: 'p2', result: 'black_win' },
    ];

    const standings = computeStandingsEngine({
      players,
      games,
      settings: {
        ...testSettings,
        tieBreaks: [
          'buchholz_cut2',
          'progressive',
          'koya',
          'games_with_black',
          'aroc',
          'aroc_cut1',
          'performance_rating',
        ],
      },
    });

    const alice = standings.find((s) => s.playerId === 'p1')!;
    const bob = standings.find((s) => s.playerId === 'p2')!;

    // Buchholz Cut-2 for Alice: opponents scores [0, 1, 2.5] -> drop lowest 2 (0 and 1) = 2.5
    expect(alice.tiebreaks.buchholz_cut2).toBe(2.5);

    // Progressive:
    // Alice: R1=1, R2=1.5, R3=2.5 -> 1 + 1.5 + 2.5 = 5.0
    // Bob:   R1=1, R2=1.5, R3=2.5 -> 1 + 1.5 + 2.5 = 5.0
    expect(alice.tiebreaks.progressive).toBe(5);
    expect(bob.tiebreaks.progressive).toBe(5);

    // Koya (opponents >= 50% of 3 = 1.5): only Alice (2.5) and Bob (2.5) qualify
    // Alice drew Bob -> 0.5; Bob drew Alice -> 0.5
    expect(alice.tiebreaks.koya).toBe(0.5);
    expect(bob.tiebreaks.koya).toBe(0.5);

    // Games with Black: Alice had 1 (R2 vs Bob), Bob had 1 (R3 vs David)
    expect(alice.tiebreaks.games_with_black).toBe(1);
    expect(bob.tiebreaks.games_with_black).toBe(1);

    // AROC:
    // Alice played 1600, 2000, 1800 -> avg = 1800; AROC-1 (drop 1600) = 1900
    // Bob played 1800, 2100, 1600 -> avg = 1833; AROC-1 (drop 1600) = 1950
    expect(alice.tiebreaks.aroc).toBe(1800);
    expect(alice.tiebreaks.aroc_cut1).toBe(1900);
    expect(bob.tiebreaks.aroc).toBe(1833);
    expect(bob.tiebreaks.aroc_cut1).toBe(1950);

    // Performance Rating: both scored 2.5/3 (83.33% -> dp ≈ +279)
    // Bob's AROC (1833) > Alice's AROC (1800), so Bob's TPR > Alice's TPR
    expect(alice.tiebreaks.performance_rating).toBeGreaterThan(2050);
    expect(bob.tiebreaks.performance_rating).toBeGreaterThan(alice.tiebreaks.performance_rating);
  });

  it('scores half_point_bye as drawPoints (0.5) and zero_point_bye as 0 without incrementing played/wins', () => {
    const players: PlayerInfo[] = [
      { id: 'p1', name: 'Alice', seed: 1, status: 'active' },
      { id: 'p2', name: 'Bob', seed: 2, status: 'active' },
    ];
    const games: PastGame[] = [
      { id: 'g1', roundNumber: 1, board: 1, whiteId: 'p1', blackId: null, result: 'half_point_bye' },
      { id: 'g2', roundNumber: 2, board: 1, whiteId: 'p1', blackId: null, result: 'zero_point_bye' },
    ];

    const standings = computeStandingsEngine({
      players,
      games,
      settings: testSettings,
    });

    const alice = standings.find((s) => s.playerId === 'p1')!;
    expect(alice.score).toBe(0.5);
    expect(alice.played).toBe(0);
    expect(alice.wins).toBe(0);
    // Progressive: R1=0.5, R2=0.5 -> 0.5 + 0.5 = 1.0
    expect(alice.tiebreaks.progressive).toBe(1);
  });
});
