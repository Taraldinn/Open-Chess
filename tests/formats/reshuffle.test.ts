import { describe, expect, it } from 'vitest';
import { TeamSwissEngine } from '@/lib/formats/teamSwiss';
import { SwissEngine } from '@/lib/formats/swiss';
import type { PairingBoard, PairingContext, PlayerInfo, TeamInfo } from '@/lib/formats/types';

const teams: TeamInfo[] = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, name: `T${i}`, seed: i + 1, status: 'active' }));
const teamPlayers: PlayerInfo[] = teams.flatMap((t) =>
  [1, 2, 3, 4].map((b) => ({ id: `${t.id}-${b}`, name: `${t.id}-${b}`, seed: b, status: 'active' as const, teamId: t.id }))
);
const solo: PlayerInfo[] = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, seed: i + 1, status: 'active' }));

const teamOf = (id: string) => id.split('-')[0];
const matches = (boards: PairingBoard[], unit = (id: string) => id) =>
  [...new Set(boards.filter((b) => b.blackId).map((b) => [unit(b.whiteId!), unit(b.blackId!)].sort().join('|')))].sort();

const teamCtx = (extra: Partial<PairingContext> = {}): PairingContext => ({
  tournamentId: 'T',
  roundNumber: 1,
  players: teamPlayers,
  teams,
  pastGames: [],
  settings: { firstRound: 'random' } as any,
  ...extra,
});

const draws = (make: () => PairingBoard[], unit?: (id: string) => string) =>
  new Set(Array.from({ length: 30 }, () => matches(make(), unit).join(' ')));

describe('random draws', () => {
  const engine = new TeamSwissEngine();

  it('shuffles team round 1 when the first round is random', () => {
    expect(draws(() => engine.generateRound(teamCtx()).boards, teamOf).size).toBeGreaterThan(10);
  });

  it('keeps the seeded team draw when the organizer chose seeded', () => {
    const ctx = teamCtx({ settings: { firstRound: 'seeded' } as any });
    expect(draws(() => engine.generateRound(ctx).boards, teamOf).size).toBe(1);
  });

  it('repeats no match from the draw being replaced', () => {
    for (let i = 0; i < 30; i++) {
      const before = engine.generateRound(teamCtx()).boards;
      const after = engine.generateRound(teamCtx({ replacedBoards: before })).boards;
      const old = new Set(matches(before, teamOf));
      expect(matches(after, teamOf).filter((m) => old.has(m))).toEqual([]);
    }
  });

  it('shuffles later team rounds within the same score', () => {
    // Round 1: t0-t3 beat t4-t7, so round 2 pairs winners with winners.
    const pastGames = [0, 1, 2, 3].flatMap((i) =>
      [1, 2, 3, 4].map((b) => ({
        id: `g${i}-${b}`,
        roundNumber: 1,
        board: i * 4 + b,
        whiteId: `t${i}-${b}`,
        blackId: `t${i + 4}-${b}`,
        result: 'white_win' as const,
      }))
    );
    const make = () => engine.generateRound(teamCtx({ roundNumber: 2, pastGames })).boards;
    expect(draws(make, teamOf).size).toBeGreaterThan(3);
    for (const m of matches(make(), teamOf)) {
      const [a, b] = m.split('|').map((t) => Number(t.slice(1)) < 4);
      expect(a).toBe(b);
    }
  });

  it('shuffles later rounds of a random Swiss within the same score', () => {
    const pastGames = [0, 1, 2, 3].map((i) => ({
      id: `g${i}`,
      roundNumber: 1,
      board: i + 1,
      whiteId: `p${i}`,
      blackId: `p${i + 4}`,
      result: 'white_win' as const,
    }));
    const ctx: PairingContext = {
      tournamentId: 'T',
      roundNumber: 2,
      players: solo,
      pastGames,
      settings: {} as any,
      pairingMethod: 'swiss_random',
    };
    expect(draws(() => new SwissEngine().generateRound(ctx).boards).size).toBeGreaterThan(3);
    expect(draws(() => new SwissEngine().generateRound({ ...ctx, pairingMethod: 'swiss_dutch' }).boards).size).toBe(1);
  });
});
