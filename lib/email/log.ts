/** History for the Emails page. A missing or failing log never affects the send itself. */
export async function logEmail(
  supabase: any,
  tournamentId: string,
  entry: { subject: string; sent: number; failed: number; skipped: number }
): Promise<void> {
  try {
    const { error } = await supabase
      .from('email_log')
      .insert({ tournament_id: tournamentId, ...entry, subject: entry.subject.slice(0, 300) });
    if (error) console.warn('Could not record the email in the log:', error.message);
  } catch (err) {
    console.warn('Could not record the email in the log:', err);
  }
}
