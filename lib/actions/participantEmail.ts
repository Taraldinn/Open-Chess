'use server';

import { createClient } from '@/lib/supabase/server';
import { checkEmailConnection, getSmtpFromAddress, isSmtpConfigured, sendSmtpEmail } from '@/lib/email/smtp';
import { buildNoticeEmail, sendEmailBatch } from '@/lib/email/notice';
import { isDeliverableEmail } from '@/lib/email/recipients';
import {
  participantEmailSchema,
  testEmailSchema,
  type ParticipantEmailInput,
} from '@/lib/validations/notifications';
import { logEmail } from '@/lib/email/log';
import { assertTournamentAdmin } from './authGuards';

export interface EmailParticipant {
  id: string;
  name: string;
  rating: number | null;
  email: string | null;
}

/** Players of the tournament with their private email (admin-only data). */
export async function getEmailParticipantsAction(tournamentId: string): Promise<{
  players: EmailParticipant[];
  smtpConfigured: boolean;
  from: string | null;
  contactsError: string | null;
}> {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const [{ data: players, error }, { data: contacts, error: cErr }] = await Promise.all([
    supabase
      .from('players')
      .select('id, name, rating')
      .eq('tournament_id', tournamentId)
      .order('name'),
    supabase.from('participant_contacts').select('player_id, email').eq('tournament_id', tournamentId),
  ]);
  if (error) throw new Error(error.message);
  // A failing contacts lookup must not take the whole page down.
  const emailByPlayer = new Map<string, string>();
  for (const c of cErr ? [] : contacts || []) {
    const email = c.email ? String(c.email).trim() : '';
    if (c.player_id && isDeliverableEmail(email)) emailByPlayer.set(c.player_id, email);
  }

  return {
    players: (players || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      rating: p.rating ?? null,
      email: emailByPlayer.get(p.id) ?? null,
    })),
    smtpConfigured: isSmtpConfigured(),
    from: getSmtpFromAddress(),
    contactsError: cErr ? String(cErr.message || 'Could not load participant emails.') : null,
  };
}

export interface ParticipantEmailResult {
  sent: number;
  failed: { to: string; error: string }[];
  skippedNoEmail: number;
  smtpConfigured: boolean;
}

/** One-off email to chosen participants (plus optional extra addresses). */
export async function sendParticipantEmailAction(
  tournamentId: string,
  input: ParticipantEmailInput
): Promise<ParticipantEmailResult> {
  const { tournament } = await assertTournamentAdmin(tournamentId);
  const v = participantEmailSchema.parse(input);
  const ids = Array.from(new Set(v.playerIds));
  if (ids.length === 0 && v.extraEmails.length === 0) {
    throw new Error('Choose at least one recipient.');
  }
  if (!isSmtpConfigured()) {
    return { sent: 0, failed: [], skippedNoEmail: 0, smtpConfigured: false };
  }

  const supabase = (await createClient()) as any;
  const emailByPlayer = new Map<string, string>();
  if (ids.length > 0) {
    const { data: players, error } = await supabase
      .from('players')
      .select('id')
      .eq('tournament_id', tournamentId)
      .in('id', ids);
    if (error) throw new Error(error.message);
    if ((players || []).length !== ids.length) {
      throw new Error('Some selected participants are not in this tournament.');
    }
    const { data: contacts, error: cErr } = await supabase
      .from('participant_contacts')
      .select('player_id, email')
      .eq('tournament_id', tournamentId)
      .in('player_id', ids);
    if (cErr) throw new Error(cErr.message);
    for (const c of contacts || []) {
      const email = c.email ? String(c.email).trim() : '';
      if (c.player_id && isDeliverableEmail(email)) emailByPlayer.set(c.player_id, email);
    }
  }

  const seen = new Set<string>();
  const addresses: string[] = [];
  for (const id of ids) {
    const email = emailByPlayer.get(id);
    if (email && !seen.has(email.toLowerCase())) {
      seen.add(email.toLowerCase());
      addresses.push(email);
    }
  }
  const skippedNoEmail = ids.filter((id) => !emailByPlayer.has(id)).length;
  for (const extra of v.extraEmails) {
    if (!seen.has(extra.toLowerCase())) {
      seen.add(extra.toLowerCase());
      addresses.push(extra);
    }
  }

  const built = buildNoticeEmail({
    tournamentName: tournament.name,
    title: v.subject,
    bodyMarkdown: v.body,
    portalUrl: null,
  });
  const batch = await sendEmailBatch(
    addresses.map((to) => ({ to, ...built, ...(v.replyTo ? { replyTo: v.replyTo } : {}) }))
  );
  await logEmail(supabase, tournamentId, {
    subject: v.subject,
    sent: batch.sent,
    failed: batch.failed.length,
    skipped: skippedNoEmail,
  });
  return { sent: batch.sent, failed: batch.failed, skippedNoEmail, smtpConfigured: true };
}

/** Sends a single test message so organizers can check SMTP before a real send. */
export async function sendTestEmailAction(
  tournamentId: string,
  to: string
): Promise<{ sent: boolean; smtpConfigured: boolean; from: string | null; error?: string }> {
  const { tournament } = await assertTournamentAdmin(tournamentId);
  const address = testEmailSchema.parse(to);
  const from = getSmtpFromAddress();
  if (!isSmtpConfigured()) return { sent: false, smtpConfigured: false, from };

  const built = buildNoticeEmail({
    tournamentName: tournament.name,
    title: 'Test email',
    bodyMarkdown: 'This is a test email. If you can read it, your email settings work.',
    portalUrl: null,
  });
  const res = await sendSmtpEmail({ to: address, ...built });
  return { sent: res.sent, smtpConfigured: true, from, error: res.error };
}

export async function checkEmailConnectionAction(tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  return checkEmailConnection();
}
