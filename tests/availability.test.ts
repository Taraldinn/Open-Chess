import { describe, expect, it } from 'vitest';
import { applyRoundAvailability } from '@/lib/availability';
import { computeTeamStandings, TeamSwissEngine } from '@/lib/formats/teamSwiss';
import { teamRoundResults } from '@/lib/teamRoundResults';
import type { PlayerInfo, TeamInfo } from '@/lib/formats/types';


const players: PlayerInfo[] = ['A', 'B'].flatMap((team) =>
  [1, 2, 3, 4, 5].map((n) => ({
    id: `${team}${n}`,
    name: `${team}${n}`,
    seed: n,
    status: 'active' as const,
    teamId: team,
    teamRole: n === 5 ? ('substitute' as const) : ('regular' as const),
  }))
);
const teams: TeamInfo[] = [
  { id: 'A', name: 'A', seed: 1, status: 'active' },
  { id: 'B', name: 'B', seed: 2, status: 'active' },
];
const settings = { roundUnavailable: { '1': ['A1'] } };

describe('applyRoundAvailability', () => {
  it('brings in the substitute when a regular is away', () => {
    const list = applyRoundAvailability(players, settings, 1, 'team_swiss');
    const result = new TeamSwissEngine().generateRound({
      tournamentId: 't',
      roundNumber: 1,
      players: list,
      pastGames: [],
      settings: {} as never,
      teams,
    });
    const paired = result.boards.flatMap((b) => [b.whiteId, b.blackId]);
    expect(paired).not.toContain('A1');
    expect(paired).toContain('A5');
    expect(result.boards).toHaveLength(4);
  });

  it('only affects the chosen round', () => {
    expect(applyRoundAvailability(players, settings, 2, 'team_swiss')).toEqual(players);
  });

  it('is ignored for fixed-schedule formats', () => {
    expect(applyRoundAvailability(players, settings, 1, 'round_robin')).toEqual(players);
  });
});

describe('teamRoundResults', () => {
  it('scores a forfeit for the side that turned up', () => {
    const teamOf = (id: string) => id[0];
    const round = teamRoundResults(
      [{ id: 'g', roundNumber: 1, board: 1, whiteId: 'A1', blackId: 'B1', result: 'black_forfeit_win' }],
      teamOf
    ).get(1)!;
    expect(round.get('A')).toMatchObject({ opponentId: 'B', own: 1, other: 0 });
    expect(round.get('B')).toMatchObject({ opponentId: 'A', own: 0, other: 1 });
  });
});

describe('a board with no opponent inside a match', () => {
  const short = applyRoundAvailability(players, { roundUnavailable: { '1': ['B4', 'B5'] } }, 1, 'team_swiss');
  const drawn = new TeamSwissEngine().generateRound({
    tournamentId: 't',
    roundNumber: 1,
    players: short,
    pastGames: [],
    settings: {} as never,
    teams,
  });
  const games = drawn.boards.map((b) => ({
    id: `g${b.board}`,
    roundNumber: 1,
    board: b.board,
    whiteId: b.whiteId,
    blackId: b.blackId,
    result: (b.isBye ? 'bye' : 'draw') as 'bye' | 'draw',
  }));

  it('adds a board point to the match, not a second team bye', () => {
    const rows = computeTeamStandings({ players, games, settings: {} as never, teams });
    expect(rows.find((r) => r.teamId === 'A')).toMatchObject({ matchPoints: 2, gamePoints: 2.5, matchesPlayed: 1 });
    expect(rows.find((r) => r.teamId === 'B')).toMatchObject({ matchPoints: 0, gamePoints: 1.5, matchesPlayed: 1 });
  });

  it('includes the point in the round score', () => {
    const round = teamRoundResults(games, (id) => id[0]).get(1)!;
    expect(round.get('A')).toMatchObject({ opponentId: 'B', own: 2.5, other: 1.5 });
    expect(round.get('B')).toMatchObject({ opponentId: 'A', own: 1.5, other: 2.5 });
  });
});
