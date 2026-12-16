import { describe, expect, it } from 'vitest';
import { parseTeamImport, planTeamImport } from '@/lib/teams/import';

describe('parseTeamImport', () => {
  it('parses team blocks separated by blank lines', () => {
    const parsed = parseTeamImport(
      ['Red Knights', 'Alice, 1900', 'Bob', 'Cara, 1750, sub', '', 'Blue Rooks:', 'Dan', 'Eve, 1600'].join('\n')
    );
    expect(parsed.format).toBe('blocks');
    expect(parsed.errors).toEqual([]);
    expect(parsed.teams.map((t) => t.name)).toEqual(['Red Knights', 'Blue Rooks']);
    expect(parsed.teams[0].players).toEqual([
      { name: 'Alice', rating: 1900, role: null, email: null, line: 2 },
      { name: 'Bob', rating: null, role: null, email: null, line: 3 },
      { name: 'Cara', rating: 1750, role: 'substitute', email: null, line: 4 },
    ]);
  });

  it('treats a line ending with a colon as a new team even without a blank line', () => {
    const parsed = parseTeamImport('Team A:\nAlice\nTeam B:\nBob');
    expect(parsed.teams.map((t) => [t.name, t.players.length])).toEqual([
      ['Team A', 1],
      ['Team B', 1],
    ]);
  });

  it('parses CSV rows with a header and groups players by team', () => {
    const parsed = parseTeamImport(
      ['Team,Player,Rating,Role', 'Red Knights,Alice,1900,', 'Blue Rooks,Dan,,', 'red knights,Bob,1800,regular'].join(
        '\n'
      )
    );
    expect(parsed.format).toBe('rows');
    expect(parsed.errors).toEqual([]);
    expect(parsed.teams.map((t) => [t.name, t.players.map((p) => p.name)])).toEqual([
      ['Red Knights', ['Alice', 'Bob']],
      ['Blue Rooks', ['Dan']],
    ]);
    expect(parsed.teams[0].players[1].role).toBe('regular');
  });

  it('parses CSV rows without a header', () => {
    const parsed = parseTeamImport('Red Knights\tAlice\t1900\nRed Knights\tBob');
    expect(parsed.format).toBe('rows');
    expect(parsed.teams[0].players.map((p) => p.name)).toEqual(['Alice', 'Bob']);
  });

  it('reports unknown fields with their line number', () => {
    const parsed = parseTeamImport('Red Knights\nAlice, banana');
    expect(parsed.errors).toEqual(['Line 2: "banana" is not an email, a rating (0–3500) or a role (regular/sub).']);
  });
});

describe('planTeamImport', () => {
  const six = ['Red', ...[1, 2, 3, 4, 5, 6].map((n) => `P${n}, p${n}@x.com`)].join('\n');

  it('fills four regular seats, then two substitutes', () => {
    const plan = planTeamImport(parseTeamImport(six), []);
    expect(plan.canImport).toBe(true);
    expect(plan.teams[0].players.map((p) => p.role)).toEqual([
      'regular',
      'regular',
      'regular',
      'regular',
      'substitute',
      'substitute',
    ]);
    expect(plan.newTeamCount).toBe(1);
    expect(plan.playerCount).toBe(6);
  });

  it('blocks a seventh player', () => {
    const plan = planTeamImport(parseTeamImport(`${six}\nP7, p7@x.com`), []);
    expect(plan.canImport).toBe(false);
    expect(plan.teams[0].errors[0]).toContain('more than 6 players');
  });

  it('respects explicit substitute roles when placing others', () => {
    const plan = planTeamImport(parseTeamImport('Red\nS1, sub, s@x.com\nA, a@x.com\nB, b@x.com\nC, c@x.com\nD, d@x.com'), []);
    expect(plan.teams[0].players.map((p) => p.role)).toEqual(['substitute', 'regular', 'regular', 'regular', 'regular']);
  });

  it('adds to an existing team with the same name and counts its current roster', () => {
    const plan = planTeamImport(parseTeamImport('red\nNew One, n1@x.com\nNew Two, n2@x.com'), [
      {
        id: 't1',
        name: 'Red',
        players: [
          { name: 'Old1', team_role: 'regular' },
          { name: 'Old2', team_role: 'regular' },
          { name: 'Old3', team_role: 'regular' },
        ],
      },
    ]);
    expect(plan.teams[0].existingTeamId).toBe('t1');
    expect(plan.teams[0].name).toBe('Red');
    expect(plan.teams[0].players.map((p) => p.role)).toEqual(['regular', 'substitute']);
    expect(plan.newTeamCount).toBe(0);
  });

  it('rejects a player already on the team', () => {
    const plan = planTeamImport(parseTeamImport('Red\nAlice, a@x.com\nalice, a2@x.com'), []);
    expect(plan.canImport).toBe(false);
    expect(plan.teams[0].errors).toEqual(['Line 3: "alice" is already on Red.']);
  });

  it('warns about short rosters without blocking', () => {
    const plan = planTeamImport(parseTeamImport('Red\nAlice, a@x.com'), []);
    expect(plan.canImport).toBe(true);
    expect(plan.teams[0].warnings[0]).toContain('Only 1 of 4 regular players');
  });

  it('reports empty input', () => {
    const plan = planTeamImport(parseTeamImport('   \n'), []);
    expect(plan.canImport).toBe(false);
    expect(plan.errors[0]).toContain('No teams found');
  });
});

describe('player emails on import', () => {
  it('reads the email in any position and treats it as optional', () => {
    const parsed = parseTeamImport('Red\nAlice, alice@example.com, 1900\nBob, 1800');
    expect(parsed.errors).toEqual([]);
    expect(parsed.teams[0].players.map((p) => p.email)).toEqual(['alice@example.com', null]);
    const plan = planTeamImport(parsed, []);
    expect(plan.canImport).toBe(true);
    expect(plan.teams[0].players.map((p) => [p.name, p.email])).toEqual([
      ['Alice', 'alice@example.com'],
      ['Bob', null],
    ]);
  });

  it('rejects a malformed email', () => {
    expect(parseTeamImport('Red\nAlice, alice@nowhere').errors[0]).toContain('not a valid email');
  });

  it('fills a missing email for a player already on the team', () => {
    const plan = planTeamImport(parseTeamImport('Red\nAlice, alice@example.com'), [
      { id: 't1', name: 'Red', players: [{ id: 'p1', name: 'Alice', team_role: 'regular', hasEmail: false }] },
    ]);
    expect(plan.canImport).toBe(true);
    expect(plan.teams[0].players).toEqual([]);
    expect(plan.teams[0].emailUpdates).toEqual([{ playerId: 'p1', name: 'Alice', email: 'alice@example.com' }]);
  });
});

describe('institutes and clubs', () => {
  it('reads Institute and Club lines before or after the team name', () => {
    const parsed = parseTeamImport(
      'Institute: PU\nClub: CSE Club\nRed\nAlice, a@x.com\n\nBlue\nInstitute: PU\nClub: EEE Club\nBob, b@x.com'
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.teams.map((t) => [t.name, t.institute, t.club, t.players.length])).toEqual([
      ['Red', 'PU', 'CSE Club', 1],
      ['Blue', 'PU', 'EEE Club', 1],
    ]);
  });

  it('reads CSV columns by their header, in any order', () => {
    const parsed = parseTeamImport(
      'Institute,Club,Team,Player,Email,Rating,Role\nPU,CSE Club,Red,Alice,a@x.com,1900,sub'
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.teams[0]).toMatchObject({ name: 'Red', institute: 'PU', club: 'CSE Club' });
    expect(parsed.teams[0].players[0]).toMatchObject({ name: 'Alice', email: 'a@x.com', rating: 1900, role: 'substitute' });
  });

  it('refuses an institute without a club, and two clubs for one team', () => {
    expect(planTeamImport(parseTeamImport('Red\nInstitute: PU\nAlice, a@x.com'), []).canImport).toBe(false);
    expect(parseTeamImport('Red\nClub: A1\nClub: B1').errors[0]).toContain('two different clubs');
  });
});
