import { isDeliverableEmail } from '@/lib/email/recipients';

/** Player emails live in the admin-only participant_contacts table, never on the public players row. */
export async function loadPlayerEmails(supabase: any, tournamentId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from('participant_contacts')
    .select('player_id, email')
    .eq('tournament_id', tournamentId);
  if (error) throw new Error(error.message);
  const out = new Map<string, string>();
  for (const c of data || []) {
    const email = c.email ? String(c.email).trim() : '';
    if (c.player_id && isDeliverableEmail(email)) out.set(c.player_id, email);
  }
  return out;
}

export async function savePlayerEmails(
  supabase: any,
  tournamentId: string,
  entries: { playerId: string; email?: string | null }[]
): Promise<void> {
  // Email is optional for participants: those without one simply get no contact row.
  const rows = entries.flatMap((e) => {
    const email = e.email?.trim();
    return email ? [{ tournament_id: tournamentId, player_id: e.playerId, email }] : [];
  });
  if (rows.length === 0) return;
  const { error } = await supabase.from('participant_contacts').upsert(
    rows,
    { onConflict: 'player_id' }
  );
  if (error) throw new Error(`Could not save player emails: ${error.message}`);
}
