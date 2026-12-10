import type { TeamRole } from '@/types/database';
import { canAddToRoster, nextAvailableRole, normalizeTeamName, ROSTER_MAX_SIZE } from './roster';

export interface ParsedImportPlayer {
  name: string;
  rating: number | null;
  role: TeamRole | null;
  line: number;
}

export interface ParsedImportTeam {
  name: string;
  players: ParsedImportPlayer[];
  line: number;
}

export interface ParsedImport {
  format: 'blocks' | 'rows';
  teams: ParsedImportTeam[];
  errors: string[];
}

const SEPARATOR = /\s*[,;\t]\s*/;

const SUBSTITUTE_WORDS = new Set(['sub', 'subs', 'substitute', 's', 'reserve', 'res', 'r2']);
const REGULAR_WORDS = new Set(['regular', 'reg', 'main', 'starter', 'r']);

function parseRole(raw: string): TeamRole | null | 'invalid' {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (SUBSTITUTE_WORDS.has(v)) return 'substitute';
  if (REGULAR_WORDS.has(v)) return 'regular';
  return 'invalid';
}

function parseRating(raw: string): number | null | 'invalid' {
  const v = raw.trim();
  if (!v) return null;
  if (!/^\d{1,4}$/.test(v)) return 'invalid';
  const n = Number(v);
  return n <= 3500 ? n : 'invalid';
}

/** Turns "Name, 1850, sub" style fields into a player, reporting problems with the line number. */
function parsePlayerFields(fields: string[], line: number, errors: string[]): ParsedImportPlayer | null {
  const [rawName = '', ...rest] = fields;
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (!name) {
    errors.push(`Line ${line}: missing player name.`);
    return null;
  }

  let rating: number | null = null;
  let role: TeamRole | null = null;
  for (const field of rest) {
    if (!field.trim()) continue;
    const asRating = parseRating(field);
    if (asRating !== 'invalid' && rating === null) {
      rating = asRating;
      continue;
    }
    const asRole = parseRole(field);
    if (asRole !== 'invalid' && role === null) {
      role = asRole;
      continue;
    }
    errors.push(`Line ${line}: "${field.trim()}" is not a rating (0–3500) or a role (regular/sub).`);
  }

  return { name, rating, role, line };
}

function stripTeamHeader(raw: string): string {
  return raw.trim().replace(/:$/, '').replace(/^team\s*[:\-]\s*/i, '').trim();
}

/**
 * Accepts either
 *   blocks: a team name line, then one player per line ("Name, rating, role"); blank line between teams
 *   rows:   one player per line as "Team, Player, Rating, Role" (optional header row starting with "team")
 */
export function parseTeamImport(text: string): ParsedImport {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const firstContent = lines.find((l) => l.trim().length > 0) ?? '';
  const firstFields = firstContent.split(SEPARATOR);
  const hasHeaderRow = firstFields.length >= 2 && /^team/i.test(firstFields[0].trim());
  const format: ParsedImport['format'] =
    hasHeaderRow || (firstFields.length >= 2 && !firstContent.trim().endsWith(':')) ? 'rows' : 'blocks';

  const errors: string[] = [];
  const teams: ParsedImportTeam[] = [];
  const teamByKey = new Map<string, ParsedImportTeam>();

  const teamFor = (rawName: string, line: number) => {
    const name = rawName.trim().replace(/\s+/g, ' ');
    const key = normalizeTeamName(name);
    let team = teamByKey.get(key);
    if (!team) {
      team = { name, players: [], line };
      teamByKey.set(key, team);
      teams.push(team);
    }
    return team;
  };

  if (format === 'rows') {
    let skippedHeader = false;
    lines.forEach((raw, i) => {
      const line = i + 1;
      if (!raw.trim()) return;
      const fields = raw.split(SEPARATOR);
      if (hasHeaderRow && !skippedHeader) {
        skippedHeader = true;
        return;
      }
      const teamName = fields[0]?.trim();
      if (!teamName) {
        errors.push(`Line ${line}: missing team name.`);
        return;
      }
      if (fields.length < 2 || !fields[1].trim()) {
        errors.push(`Line ${line}: missing player name after "${teamName}".`);
        return;
      }
      const player = parsePlayerFields(fields.slice(1), line, errors);
      if (player) teamFor(teamName, line).players.push(player);
    });
    return { format, teams, errors };
  }

  let current: ParsedImportTeam | null = null;
  lines.forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) {
      current = null;
      return;
    }
    if (current === null || raw.trim().endsWith(':')) {
      const name = stripTeamHeader(raw);
      if (!name) {
        errors.push(`Line ${line}: missing team name.`);
        return;
      }
      current = teamFor(name, line);
      return;
    }
    const player = parsePlayerFields(raw.split(SEPARATOR), line, errors);
    if (player) current.players.push(player);
  });

  return { format, teams, errors };
}

export interface ExistingTeamForImport {
  id: string;
  name: string;
  players: { name: string; team_role: TeamRole | null }[];
}

export interface PlannedImportPlayer {
  name: string;
  rating: number | null;
  role: TeamRole;
}

export interface PlannedImportTeam {
  name: string;
  existingTeamId: string | null;
  players: PlannedImportPlayer[];
  errors: string[];
  warnings: string[];
}

export interface ImportPlan {
  teams: PlannedImportTeam[];
  errors: string[];
  newTeamCount: number;
  playerCount: number;
  canImport: boolean;
}

/**
 * Matches imported teams to existing ones by name, assigns roles (regular seats first,
 * then substitutes) and reports anything that would break the 4 + 2 roster rule.
 */
export function planTeamImport(parsed: ParsedImport, existing: ExistingTeamForImport[]): ImportPlan {
  const existingByKey = new Map(existing.map((t) => [normalizeTeamName(t.name), t]));

  const teams: PlannedImportTeam[] = parsed.teams.map((team) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const match = existingByKey.get(normalizeTeamName(team.name)) ?? null;

    if (!match && (team.name.length < 2 || team.name.length > 60)) {
      errors.push(`Team name "${team.name}" must be 2–60 characters.`);
    }
    if (team.players.length === 0 && !match) {
      warnings.push('No players listed; the team will be created empty.');
    }

    const roster: { team_role: TeamRole | null }[] = [...(match?.players ?? [])];
    const seen = new Set((match?.players ?? []).map((p) => p.name.trim().toLowerCase()));
    const players: PlannedImportPlayer[] = [];

    for (const p of team.players) {
      const key = p.name.toLowerCase();
      if (p.name.length > 80) {
        errors.push(`Line ${p.line}: player name is longer than 80 characters.`);
        continue;
      }
      if (seen.has(key)) {
        errors.push(`Line ${p.line}: "${p.name}" is already on ${team.name}.`);
        continue;
      }
      seen.add(key);

      const role = p.role ?? nextAvailableRole(roster);
      if (!role) {
        errors.push(
          `Line ${p.line}: ${team.name} would have more than ${ROSTER_MAX_SIZE} players (4 regular + 2 substitutes).`
        );
        continue;
      }
      const check = canAddToRoster(roster, role);
      if (!check.ok) {
        errors.push(`Line ${p.line}: ${check.reason}`);
        continue;
      }
      roster.push({ team_role: role });
      players.push({ name: p.name, rating: p.rating, role });
    }

    const regular = roster.filter((r) => r.team_role === 'regular').length;
    if (regular < 4 && (players.length > 0 || !match)) {
      warnings.push(`Only ${regular} of 4 regular players; add more before the team can play.`);
    }

    return { name: match ? match.name : team.name, existingTeamId: match?.id ?? null, players, errors, warnings };
  });

  const errors = [...parsed.errors];
  if (parsed.teams.length === 0 && errors.length === 0) {
    errors.push('No teams found. Put a team name on its own line, then its players below it.');
  }

  const teamErrorCount = teams.reduce((n, t) => n + t.errors.length, 0);
  return {
    teams,
    errors,
    newTeamCount: teams.filter((t) => !t.existingTeamId).length,
    playerCount: teams.reduce((n, t) => n + t.players.length, 0),
    canImport: errors.length === 0 && teamErrorCount === 0 && teams.length > 0,
  };
}
