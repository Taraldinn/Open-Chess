'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getRequestOrigin } from '@/lib/utils/origin';
import { isSmtpConfigured, sendSmtpEmail } from '@/lib/email/smtp';
import { assertTournamentAdmin } from './authGuards';
import type { CoArbiterInfo } from '@/types/database';

const addByEmailSchema = z.object({
  tournamentSlug: z.string().min(1),
  email: z.string().email('Please enter a valid email address'),
  role: z.enum(['arbiter', 'deputy_arbiter']).default('arbiter'),
});

const tokenActionSchema = z.object({
  tournamentSlug: z.string().min(1),
  token: z.string().min(1),
});

const removeArbiterSchema = z.object({
  tournamentSlug: z.string().min(1),
  arbiterIdOrUserId: z.string().min(1),
  email: z.string().optional().nullable(),
});

const newInviteToken = () => `arb_${crypto.randomUUID().replace(/-/g, '')}`;

async function loadTournament(supabase: any, slug: string) {
  const { data, error } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, created_at')
    .eq('slug', slug)
    .single();
  if (error || !data) throw new Error('Tournament not found');
  return data;
}

async function createSharedInvite(supabase: any, tournamentId: string, userId?: string) {
  const token = newInviteToken();
  const { error } = await supabase.from('tournament_arbiter_invites').insert({
    tournament_id: tournamentId,
    email: null,
    token,
    role: 'arbiter',
    invited_by: userId,
    status: 'pending',
  });
  if (error) throw new Error(`Could not create the invite link: ${error.message}`);
  return token;
}

export async function getTournamentArbitersAction(slug: string) {
  const supabase = (await createClient()) as any;
  const tournament = await loadTournament(supabase, slug);
  await assertTournamentAdmin(tournament.id);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: ownerProfile } = await supabase
    .from('profiles')
    .select('id, display_name')
    .eq('id', tournament.owner_id)
    .single();

  const chiefArbiter = {
    id: tournament.owner_id,
    userId: tournament.owner_id,
    name: ownerProfile?.display_name || 'Tournament Organizer',
    email: '',
    role: 'chief_arbiter' as const,
    status: 'active' as const,
    createdAt: tournament.created_at || new Date().toISOString(),
    isOwner: true,
  };

  const { data: members } = await supabase
    .from('tournament_members')
    .select('user_id, role, created_at, profiles(display_name)')
    .eq('tournament_id', tournament.id);

  const coArbiters: CoArbiterInfo[] = (members || [])
    .filter((m: any) => m.user_id !== tournament.owner_id)
    .map((m: any) => ({
      id: m.user_id,
      userId: m.user_id,
      name: m.profiles?.display_name || 'Co-Arbiter',
      email: '',
      role: m.role || 'arbiter',
      status: 'active' as const,
      createdAt: m.created_at || new Date().toISOString(),
    }));

  const { data: invites } = await supabase
    .from('tournament_arbiter_invites')
    .select('*')
    .eq('tournament_id', tournament.id)
    .eq('status', 'pending');

  let sharedToken: string | undefined;
  for (const inv of invites || []) {
    if (!inv.email) {
      sharedToken = inv.token;
      continue;
    }
    coArbiters.push({
      id: inv.id,
      email: inv.email,
      name: inv.email.split('@')[0],
      role: inv.role || 'arbiter',
      status: 'invited',
      inviteToken: inv.token,
      createdAt: inv.created_at || new Date().toISOString(),
    });
  }

  return {
    chiefArbiter,
    coArbiters,
    arbiterInviteToken: sharedToken ?? (await createSharedInvite(supabase, tournament.id, user?.id)),
    isOwner: user?.id === tournament.owner_id,
    currentUserId: user?.id,
  };
}

async function sendArbiterInvitationEmail(params: {
  toEmail: string;
  tournamentName: string;
  role: string;
  inviteUrl: string;
}): Promise<{ sent: boolean; provider?: string; error?: string }> {
  const { toEmail, tournamentName, role, inviteUrl } = params;
  const roleLabel = role === 'deputy_arbiter' ? 'Deputy Arbiter' : 'Co-Arbiter';
  const subject = `Arbiter invitation: ${tournamentName}`;
  const safeName = tournamentName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<p>You have been invited as <strong>${roleLabel}</strong> for <strong>${safeName}</strong> on Bengal Swiss.</p><p><a href="${inviteUrl}">Accept Arbiter Invitation</a></p><p>Or copy this link: ${inviteUrl}</p>`;

  let lastError = 'No email service is configured.';

  // 1. Prefer SMTP if configured
  if (isSmtpConfigured()) {
    const smtpResult = await sendSmtpEmail({ to: toEmail, subject, html });
    if (smtpResult.sent) return smtpResult;
    console.warn('SMTP send failed, trying next provider:', smtpResult.error);
    lastError = smtpResult.error || lastError;
  }

  // 2. Then Resend if configured
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const fromAddress = process.env.EMAIL_FROM || 'Bengal Swiss <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject,
          html,
        }),
      });
      if (res.ok) {
        return { sent: true, provider: 'resend' };
      }
      const errBody = await res.text();
      console.warn('Resend email failed:', errBody);
      lastError = errBody.slice(0, 200);
    } catch (err: any) {
      console.warn('Resend request failed:', err?.message);
      lastError = err?.message || lastError;
    }
  }

  return { sent: false, error: lastError };
}

export async function addCoArbiterByEmailAction(input: z.infer<typeof addByEmailSchema>) {
  const validated = addByEmailSchema.parse(input);
  const email = validated.email.trim().toLowerCase();
  const supabase = (await createClient()) as any;
  const tournament = await loadTournament(supabase, validated.tournamentSlug);
  await assertTournamentAdmin(tournament.id);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Inviting the same email again replaces the old link.
  await supabase
    .from('tournament_arbiter_invites')
    .update({ status: 'revoked' })
    .eq('tournament_id', tournament.id)
    .eq('email', email)
    .eq('status', 'pending');

  const inviteToken = newInviteToken();
  const { error } = await supabase.from('tournament_arbiter_invites').insert({
    tournament_id: tournament.id,
    email,
    token: inviteToken,
    role: validated.role,
    invited_by: user?.id,
    status: 'pending',
  });
  if (error) throw new Error(`Could not create the invitation: ${error.message}`);

  const coArbiter: CoArbiterInfo = {
    id: inviteToken,
    email,
    name: email.split('@')[0],
    role: validated.role,
    status: 'invited',
    inviteToken,
    createdAt: new Date().toISOString(),
  };

  const inviteUrl = `${await getRequestOrigin()}/t/${tournament.slug}/arbiter-invite?token=${inviteToken}`;
  const emailResult = await sendArbiterInvitationEmail({
    toEmail: email,
    tournamentName: tournament.name,
    role: validated.role,
    inviteUrl,
  });

  return {
    success: true,
    coArbiter,
    inviteToken,
    inviteUrl,
    emailSent: emailResult.sent,
    emailError: emailResult.error,
  };
}

export async function regenerateArbiterInviteTokenAction(slug: string) {
  const supabase = (await createClient()) as any;
  const tournament = await loadTournament(supabase, slug);
  await assertTournamentAdmin(tournament.id);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase
    .from('tournament_arbiter_invites')
    .update({ status: 'revoked' })
    .eq('tournament_id', tournament.id)
    .is('email', null);
  if (error) throw new Error(`Could not revoke the old link: ${error.message}`);

  return { success: true, token: await createSharedInvite(supabase, tournament.id, user?.id) };
}

export async function verifyArbiterInviteAction(input: z.infer<typeof tokenActionSchema>) {
  const validated = tokenActionSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data, error } = await supabase.rpc('get_arbiter_invite', {
    p_slug: validated.tournamentSlug,
    p_token: validated.token,
  });
  const invite = data?.[0];
  if (error || !invite) {
    throw new Error('Invalid or expired arbiter invitation link.');
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let alreadyArbiter = false;
  if (user) {
    const { data: tournament } = await supabase
      .from('tournaments')
      .select('owner_id')
      .eq('id', invite.tournament_id)
      .single();
    const { data: member } = await supabase
      .from('tournament_members')
      .select('role')
      .eq('tournament_id', invite.tournament_id)
      .eq('user_id', user.id)
      .single();
    alreadyArbiter = tournament?.owner_id === user.id || Boolean(member);
  }

  return {
    valid: true,
    tournament: { name: invite.name, slug: invite.slug, format: invite.format, status: invite.status },
    role: invite.role as string,
    invitedEmail: (invite.email ?? undefined) as string | undefined,
    isLoggedIn: Boolean(user),
    userEmail: user?.email,
    alreadyArbiter,
  };
}

export async function acceptArbiterInviteAction(input: z.infer<typeof tokenActionSchema>) {
  const validated = tokenActionSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { error } = await supabase.rpc('accept_arbiter_invite', {
    p_slug: validated.tournamentSlug,
    p_token: validated.token,
  });
  if (error) throw new Error(error.message);

  return {
    success: true,
    redirectUrl: `/t/${validated.tournamentSlug}/manage/rounds`,
  };
}

export async function removeCoArbiterAction(input: z.infer<typeof removeArbiterSchema>) {
  const validated = removeArbiterSchema.parse(input);
  const supabase = (await createClient()) as any;

  const tournament = await loadTournament(supabase, validated.tournamentSlug);

  await assertTournamentAdmin(tournament.id);

  // Prevent removing tournament owner
  if (validated.arbiterIdOrUserId === tournament.owner_id) {
    throw new Error('The Chief Arbiter / Tournament Owner cannot be removed.');
  }

  // The id is a member's user id, or a pending invite's email address.
  const id = validated.arbiterIdOrUserId;
  if (validated.email) {
    const { error } = await supabase
      .from('tournament_arbiter_invites')
      .update({ status: 'revoked' })
      .eq('tournament_id', tournament.id)
      .eq('email', validated.email.toLowerCase());
    if (error) throw new Error(`Could not revoke the invitation: ${error.message}`);
  } else {
    const { error } = await supabase
      .from('tournament_members')
      .delete()
      .eq('tournament_id', tournament.id)
      .eq('user_id', id);
    if (error) throw new Error(`Could not remove the arbiter: ${error.message}`);
  }

  return { success: true };
}

/** Pending invitations addressed to the signed-in user's own email. */
export async function getMyArbiterInvitesAction() {
  const supabase = (await createClient()) as any;
  const { data, error } = await supabase.rpc('my_arbiter_invites');
  // Not signed in, or the database has not been updated yet: show nothing rather than break the dashboard.
  if (error || !data) return [];
  return (data as { tournament_name: string; slug: string; role: string; token: string }[]).map((i) => ({
    tournamentName: i.tournament_name,
    slug: i.slug,
    role: i.role,
    token: i.token,
  }));
}
