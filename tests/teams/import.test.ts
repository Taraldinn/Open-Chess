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
      { name: 'Alice', rating: 1900, role: null, line: 2 },
      { name: 'Bob', rating: null, role: null, line: 3 },
      { name: 'Cara', rating: 1750, role: 'substitute', line: 4 },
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
    expect(parsed.errors).toEqual(['Line 2: "banana" is not a rating (0–3500) or a role (regular/sub).']);
  });
});

describe('planTeamImport', () => {
  const six = ['Red', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'].join('\n');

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
    const plan = planTeamImport(parseTeamImport(`${six}\nP7`), []);
    expect(plan.canImport).toBe(false);
    expect(plan.teams[0].errors[0]).toContain('more than 6 players');
  });

  it('respects explicit substitute roles when placing others', () => {
    const plan = planTeamImport(parseTeamImport('Red\nS1, sub\nA\nB\nC\nD'), []);
    expect(plan.teams[0].players.map((p) => p.role)).toEqual(['substitute', 'regular', 'regular', 'regular', 'regular']);
  });

  it('adds to an existing team with the same name and counts its current roster', () => {
    const plan = planTeamImport(parseTeamImport('red\nNew One\nNew Two'), [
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
    const plan = planTeamImport(parseTeamImport('Red\nAlice\nalice'), []);
    expect(plan.canImport).toBe(false);
    expect(plan.teams[0].errors).toEqual(['Line 3: "alice" is already on Red.']);
  });

  it('warns about short rosters without blocking', () => {
    const plan = planTeamImport(parseTeamImport('Red\nAlice'), []);
    expect(plan.canImport).toBe(true);
    expect(plan.teams[0].warnings[0]).toContain('Only 1 of 4 regular players');
  });

  it('reports empty input', () => {
    const plan = planTeamImport(parseTeamImport('   \n'), []);
    expect(plan.canImport).toBe(false);
    expect(plan.errors[0]).toContain('No teams found');
  });
});
