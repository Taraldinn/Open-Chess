import { normalizeTeamName } from './roster';

export interface TeamAffiliation {
  institute: string | null;
  club: string | null;
}

const clean = (value?: string | null) => value?.trim().replace(/\s+/g, ' ') || null;

/** Returns a problem message, or null when the pair can be saved. */
export function affiliationError(institute?: string | null, club?: string | null): string | null {
  const i = clean(institute);
  const c = clean(club);
  if (i && !c) return 'Add a club name too: a team joins an institute through one of its clubs.';
  if ([i, c].some((n) => n && (n.length < 2 || n.length > 80))) return 'Institute and club names must be 2–80 characters.';
  return null;
}

/** Institute and club of every club id. Empty when the tables are not there yet. */
export async function loadClubs(supabase: any, tournamentId: string) {
  const [institutes, clubs] = await Promise.all([
    supabase.from('institutes').select('id, name').eq('tournament_id', tournamentId),
    supabase.from('clubs').select('id, name, institute_id').eq('tournament_id', tournamentId),
  ]);
  const instituteName = new Map<string, string>((institutes.data ?? []).map((i: any) => [i.id, i.name]));
  return new Map<string, TeamAffiliation>(
    (clubs.data ?? []).map((c: any) => [c.id, { club: c.name, institute: instituteName.get(c.institute_id) ?? null }])
  );
}

/**
 * Finds the club (and its institute) by name, ignoring case, creating what is missing.
 * Returns null when no club is named. Admin context only.
 */
export async function ensureClub(
  supabase: any,
  tournamentId: string,
  institute?: string | null,
  club?: string | null
): Promise<string | null> {
  const problem = affiliationError(institute, club);
  if (problem) throw new Error(problem);
  const instituteName = clean(institute);
  const clubName = clean(club);
  if (!clubName) return null;

  const findOrCreate = async (table: 'institutes' | 'clubs', name: string, extra: Record<string, unknown>) => {
    const { data, error } = await supabase.from(table).select('*').eq('tournament_id', tournamentId);
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    const found = (data ?? []).find(
      (row: any) =>
        normalizeTeamName(row.name) === normalizeTeamName(name) &&
        Object.entries(extra).every(([key, value]) => (row[key] ?? null) === value)
    );
    if (found) return found.id as string;
    const inserted = await supabase
      .from(table)
      .insert({ tournament_id: tournamentId, name, ...extra })
      .select('id')
      .single();
    if (inserted.error) throw new Error(`Could not save ${name}: ${inserted.error.message}`);
    return inserted.data.id as string;
  };

  const instituteId = instituteName ? await findOrCreate('institutes', instituteName, {}) : null;
  return findOrCreate('clubs', clubName, { institute_id: instituteId });
}
