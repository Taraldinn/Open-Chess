import type { TeamRole } from '@/types/database';

export const ROSTER_LIMITS = {
  regular: 4,
  substitute: 2,
} as const;

export const ROSTER_MAX_SIZE = ROSTER_LIMITS.regular + ROSTER_LIMITS.substitute;

export interface RosterMember {
  id: string;
  name: string;
  team_role: TeamRole | null;
}

export interface RosterSummary {
  regular: number;
  substitutes: number;
  total: number;
  missingRegular: number;
  isComplete: boolean;
}

export function summarizeRoster(members: Pick<RosterMember, 'team_role'>[]): RosterSummary {
  const regular = members.filter((m) => m.team_role === 'regular').length;
  const substitutes = members.filter((m) => m.team_role === 'substitute').length;
  return {
    regular,
    substitutes,
    total: regular + substitutes,
    missingRegular: Math.max(0, ROSTER_LIMITS.regular - regular),
    isComplete: regular === ROSTER_LIMITS.regular,
  };
}

export type RosterCheck = { ok: true } | { ok: false; reason: string };

/** Whether a player with `role` can be added to (or moved into) a team with the given members. */
export function canAddToRoster(
  members: Pick<RosterMember, 'team_role'>[],
  role: TeamRole
): RosterCheck {
  const summary = summarizeRoster(members);
  if (role === 'regular' && summary.regular >= ROSTER_LIMITS.regular) {
    return { ok: false, reason: `A team can have at most ${ROSTER_LIMITS.regular} regular players.` };
  }
  if (role === 'substitute' && summary.substitutes >= ROSTER_LIMITS.substitute) {
    return { ok: false, reason: `A team can have at most ${ROSTER_LIMITS.substitute} substitutes.` };
  }
  return { ok: true };
}

/** The role a new player should get by default: fill regular seats first, then substitutes. */
export function nextAvailableRole(members: Pick<RosterMember, 'team_role'>[]): TeamRole | null {
  if (canAddToRoster(members, 'regular').ok) return 'regular';
  if (canAddToRoster(members, 'substitute').ok) return 'substitute';
  return null;
}

/** Problems that block a team from being entered into a round. */
export function validateRosterForPlay(members: Pick<RosterMember, 'team_role'>[]): string[] {
  const summary = summarizeRoster(members);
  const errors: string[] = [];
  if (summary.regular < ROSTER_LIMITS.regular) {
    errors.push(`Needs ${summary.missingRegular} more regular player${summary.missingRegular === 1 ? '' : 's'}.`);
  }
  return errors;
}

/** Whether two names collide when compared the way the database index does (case-insensitive, trimmed). */
export function normalizeTeamName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
