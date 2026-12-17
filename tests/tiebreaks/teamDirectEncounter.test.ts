import { describe, expect, it } from 'vitest';
import { teamDirectEncounterClasses, teamDirectEncounterPoints } from '@/lib/tiebreaks/teamDirectEncounter';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';
import type { PastGame, PlayerInfo, TeamInfo, TournamentSettings } from '@/lib/formats/types';

const m = (teamA: string, teamB: string, ptsA: number, ptsB: number) => ({ teamA, teamB, ptsA, ptsB });

describe('teamDirectEncounterClasses', () => {
  it('ranks two level teams by the match they played', () => {
    const c = teamDirectEncounterClasses(['A', 'B'], [m('A', 'B', 1, 3)]);
    expect(c.get('B')).toBe(0);
    expect(c.get('A')).toBe(1);
  });

  it('leaves two teams level when they never met', () => {
    const c = teamDirectEncounterClasses(['A', 'B'], [m('A', 'C', 3, 1)]);
    expect(c.get('A')).toBe(c.get('B'));
  });

  it('falls back to game points when match points break no tie (two meetings, one win each)', () => {
    // MP average 1 each; GP average 2.25 vs 1.75.
    const c = teamDirectEncounterClasses(['A', 'B'], [m('A', 'B', 3, 1), m('A', 'B', 1.5, 2.5)]);
    expect(c.get('A')).toBe(0);
    expect(c.get('B')).toBe(1);
  });

  it('ranks a round robin of three and re-ranks a level pair on its own', () => {
    // A beat B and C; B and C drew.
    const enc = [m('A', 'B', 3, 1), m('A', 'C', 2.5, 1.5), m('B', 'C', 2, 2)];
    const c = teamDirectEncounterClasses(['A', 'B', 'C'], enc);
    expect(c.get('A')).toBe(0);
    expect(c.get('B')).toBe(c.get('C'));
  });

  it('separates a team that is first whatever the missing match gives (FIDE 6.3)', () => {
    // A beat B and C (4 MP); B and C did not meet: each could reach at most 2.
    const c = teamDirectEncounterClasses(['A', 'B', 'C'], [m('A', 'B', 3, 1), m('A', 'C', 3, 1)]);
    expect(c.get('A')).toBe(0);
    expect(c.get('B')).toBe(c.get('C'));
  });

  it('separates nobody when a missing match could still change the top', () => {
    // A beat B; C met nobody: C could still beat A.
    const c = teamDirectEncounterClasses(['A', 'B', 'C'], [m('A', 'B', 3, 1)]);
    expect(new Set(c.values()).size).toBe(1);
  });

  it('shows match points scored against the group', () => {
    expect(teamDirectEncounterPoints('A', ['A', 'B'], [m('A', 'B', 3, 1)])).toBe(2);
    expect(teamDirectEncounterPoints('B', ['A', 'B'], [m('A', 'B', 2, 2)])).toBe(1);
  });
});

describe('computeTeamStandings with Direct Encounter', () => {
  const teams: TeamInfo[] = ['T1', 'T2', 'T3', 'T4'].map((id, i) => ({ id, name: id, seed: i + 1, status: 'active' }));
  const players: PlayerInfo[] = teams.flatMap((t) =>
    [1, 2, 3, 4].map((b) => ({ id: `${t.id}-${b}`, name: `${t.id} ${b}`, rating: 1500, seed: b, status: 'active' as const, teamId: t.id, teamRole: 'regular' }))
  );
  // One match, 4 boards; `wins` = boards won by team x (rest won by y).
  let n = 0;
  const match = (round: number, x: string, y: string, wins: number): PastGame[] =>
    [1, 2, 3, 4].map((b) => ({
      id: `g${++n}`,
      roundNumber: round,
      board: b,
      whiteId: `${x}-${b}`,
      blackId: `${y}-${b}`,
      result: b <= wins ? 'white_win' : 'black_win',
    }));

  // R1: T2 beats T1 3-1 (T1 has more game points overall); T3 beats T4 4-0.
  // R2: T1 beats T4 4-0; T2 beats T3 3-1 -> T2 4 MP, T1 2 MP, T3 2 MP.
  // R3: T1 beats T3 3-1; T4 beats T2 3-1 -> T1 4 MP (GP 8), T2 4 MP (GP 7).
  const games = [
    ...match(1, 'T1', 'T2', 1),
    ...match(1, 'T3', 'T4', 4),
    ...match(2, 'T1', 'T4', 4),
    ...match(2, 'T2', 'T3', 3),
    ...match(3, 'T1', 'T3', 3),
    ...match(3, 'T4', 'T2', 3),
  ];

  const settings = (tieBreaks: TournamentSettings['tieBreaks']): TournamentSettings => ({
    winPoints: 1,
    drawPoints: 0.5,
    byePoints: 1,
    firstRound: 'seeded',
    tieBreaks,
    allowLateEntry: false,
  });

  it('puts the head-to-head winner first when DE is the first tie-break', () => {
    const rows = computeTeamStandings({ players, games, teams, settings: settings(['direct_encounter', 'buchholz']) });
    expect(rows[0].teamId).toBe('T2');
    expect(rows[1].teamId).toBe('T1');
    expect(rows[0].tiebreaks.direct_encounter).toBe(2);
    expect(rows[1].tiebreaks.direct_encounter).toBe(0);
    expect(rows[0].tieGroup).not.toBe(rows[1].tieGroup);
  });

  it('uses DE only among teams still level on the tie-breaks before it', () => {
    // Both have 2 match wins, so DE still decides.
    const rows = computeTeamStandings({ players, games, teams, settings: settings(['wins', 'direct_encounter']) });
    expect(rows.slice(0, 2).map((r) => r.teamId)).toEqual(['T2', 'T1']);
  });

  it('ranks by game points when DE is not selected', () => {
    const rows = computeTeamStandings({ players, games, teams, settings: settings(['wins']) });
    expect(rows.slice(0, 2).map((r) => r.teamId)).toEqual(['T1', 'T2']);
  });
});
