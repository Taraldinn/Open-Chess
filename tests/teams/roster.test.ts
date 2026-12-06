import { describe, expect, it } from 'vitest';
import {
  canAddToRoster,
  nextAvailableRole,
  normalizeTeamName,
  summarizeRoster,
  validateRosterForPlay,
} from '@/lib/teams/roster';
import type { TeamRole } from '@/types/database';

const roster = (regular: number, substitutes: number) => [
  ...Array.from({ length: regular }, () => ({ team_role: 'regular' as TeamRole })),
  ...Array.from({ length: substitutes }, () => ({ team_role: 'substitute' as TeamRole })),
];

describe('team roster rules', () => {
  it('summarizes regular and substitute counts', () => {
    expect(summarizeRoster(roster(3, 1))).toEqual({
      regular: 3,
      substitutes: 1,
      total: 4,
      missingRegular: 1,
      isComplete: false,
    });
    expect(summarizeRoster(roster(4, 2)).isComplete).toBe(true);
  });

  it('allows at most 4 regular players', () => {
    expect(canAddToRoster(roster(3, 0), 'regular')).toEqual({ ok: true });
    const full = canAddToRoster(roster(4, 0), 'regular');
    expect(full.ok).toBe(false);
  });

  it('allows at most 2 substitutes', () => {
    expect(canAddToRoster(roster(4, 1), 'substitute')).toEqual({ ok: true });
    expect(canAddToRoster(roster(4, 2), 'substitute').ok).toBe(false);
  });

  it('fills regular seats before substitutes and returns null when full', () => {
    expect(nextAvailableRole(roster(2, 0))).toBe('regular');
    expect(nextAvailableRole(roster(4, 0))).toBe('substitute');
    expect(nextAvailableRole(roster(4, 2))).toBeNull();
  });

  it('requires four regular players to play', () => {
    expect(validateRosterForPlay(roster(4, 0))).toEqual([]);
    expect(validateRosterForPlay(roster(3, 2))).toEqual(['Needs 1 more regular player.']);
    expect(validateRosterForPlay(roster(1, 0))).toEqual(['Needs 3 more regular players.']);
  });

  it('normalizes team names for duplicate detection', () => {
    expect(normalizeTeamName('  Red   Knights ')).toBe(normalizeTeamName('red knights'));
  });
});
