import { generatePortalToken } from '@/lib/notifications/dispatch';

/**
 * Returns portal tokens for the given players, creating any that are missing.
 * Admin context only (callers must already have asserted tournament admin).
 */
export async function ensurePortalTokens(
  supabase: any,
  tournamentId: string,
  playerIds: string[]
): Promise<Record<string, string>> {
  const ids = Array.from(new Set(playerIds));
  const tokens: Record<string, string> = {};
  if (ids.length === 0) return tokens;

  const { data: existing, error } = await supabase
    .from('player_portal_tokens')
    .select('player_id, token')
    .eq('tournament_id', tournamentId)
    .in('player_id', ids);
  if (error) throw new Error(error.message);
  for (const row of existing || []) {
    if (row.player_id && row.token) tokens[row.player_id] = row.token;
  }

  const missing = ids.filter((id) => !tokens[id]);
  if (missing.length > 0) {
    const rows = missing.map((id) => ({
      player_id: id,
      tournament_id: tournamentId,
      token: generatePortalToken(),
    }));
    const { error: upErr } = await supabase
      .from('player_portal_tokens')
      .upsert(rows, { onConflict: 'player_id', ignoreDuplicates: true });
    if (upErr) throw new Error(upErr.message);

    const { data: created, error: reErr } = await supabase
      .from('player_portal_tokens')
      .select('player_id, token')
      .eq('tournament_id', tournamentId)
      .in('player_id', missing);
    if (reErr) throw new Error(reErr.message);
    for (const row of created || []) {
      if (row.player_id && row.token) tokens[row.player_id] = row.token;
    }
  }
  return tokens;
}
