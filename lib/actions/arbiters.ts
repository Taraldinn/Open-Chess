'use server';

import { z } from 'zod';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getCanonicalSiteUrl } from '@/lib/utils/url';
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

export async function getTournamentArbitersAction(slug: string) {
  const supabase = (await createClient()) as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('slug', slug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  const isOwner = user?.id === tournament.owner_id;
  const settings = (tournament.settings || {}) as any;
  const generalToken = settings.arbiterInviteToken || `arb_${tournament.id.replace(/-/g, '').substring(0, 10)}`;

  // 1. Fetch Owner Profile
  const { data: ownerProfile } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url')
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

  // 2. Fetch Members from tournament_members
  const coArbitersMap = new Map<string, CoArbiterInfo>();

  try {
    const { data: members } = await supabase
      .from('tournament_members')
      .select('tournament_id, user_id, role, created_at, profiles(id, display_name, avatar_url)')
      .eq('tournament_id', tournament.id);

    if (members) {
      for (const m of members) {
        if (m.user_id === tournament.owner_id) continue;
        const prof = m.profiles as any;
        coArbitersMap.set(m.user_id, {
          id: m.user_id,
          userId: m.user_id,
          name: prof?.display_name || 'Co-Arbiter',
          email: '',
          role: (m.role as any) || 'arbiter',
          status: 'active',
          createdAt: m.created_at || new Date().toISOString(),
        });
      }
    }
  } catch (mErr) {
    console.warn('Error fetching tournament_members:', mErr);
  }

  // 3. Merge with tournament_arbiter_invites
  try {
    const { data: invites } = await supabase
      .from('tournament_arbiter_invites')
      .select('*')
      .eq('tournament_id', tournament.id)
      .neq('status', 'revoked');

    if (invites) {
      for (const inv of invites) {
        const key = inv.email ? inv.email.toLowerCase() : inv.id;
        const existing = Array.from(coArbitersMap.values()).find(
          (ca) => ca.email && ca.email.toLowerCase() === inv.email?.toLowerCase()
        );
        if (!existing) {
          coArbitersMap.set(key, {
            id: inv.id,
            email: inv.email || '',
            name: inv.email?.split('@')[0] || 'Invited Arbiter',
            role: (inv.role as any) || 'arbiter',
            status: inv.status === 'accepted' ? 'active' : 'invited',
            inviteToken: inv.token,
            createdAt: inv.created_at || new Date().toISOString(),
          });
        }
      }
    }
  } catch (iErr) {
    console.warn('Error fetching tournament_arbiter_invites:', iErr);
  }

  // 4. Merge with settings.coArbiters
  const storedCoArbiters = (settings.coArbiters || []) as CoArbiterInfo[];
  for (const stored of storedCoArbiters) {
    if (stored.status === 'revoked') continue;
    const key = stored.userId || (stored.email ? stored.email.toLowerCase() : stored.id);
    if (!coArbitersMap.has(key)) {
      coArbitersMap.set(key, stored);
    } else {
      // Enrich with stored email if available
      const existing = coArbitersMap.get(key)!;
      if (!existing.email && stored.email) existing.email = stored.email;
      if (!existing.inviteToken && stored.inviteToken) existing.inviteToken = stored.inviteToken;
    }
  }

  return {
    chiefArbiter,
    coArbiters: Array.from(coArbitersMap.values()),
    arbiterInviteToken: generalToken,
    isOwner,
    currentUserId: user?.id,
  };
}

async function resolveOriginFromRequest(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get('x-forwarded-host') || h.get('host');
    if (host) {
      const proto = h.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  } catch {
    // Fallback outside request context
  }
  return getCanonicalSiteUrl();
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
  const html = `<p>You have been invited as <strong>${roleLabel}</strong> for <strong>${tournamentName}</strong> on Bengal Swiss.</p><p><a href="${inviteUrl}">Accept Arbiter Invitation</a></p><p>Or copy this link: ${inviteUrl}</p>`;

  // 1. Prefer SMTP if configured
  if (isSmtpConfigured()) {
    const smtpResult = await sendSmtpEmail({ to: toEmail, subject, html });
    if (smtpResult.sent) return smtpResult;
    console.warn('SMTP send failed, trying next provider:', smtpResult.error);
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
    } catch (err: any) {
      console.warn('Resend request failed:', err?.message);
    }
  }

  // 2. Fallback to Supabase Auth magic-link / invite email (implicit flow, no PKCE cookie needed)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (supabaseUrl && supabaseKey && !supabaseUrl.includes('placeholder-project')) {
    try {
      const authClient = createSupabaseJsClient(supabaseUrl, supabaseKey, {
        auth: {
          flowType: 'implicit',
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const { error } = await authClient.auth.signInWithOtp({
        email: toEmail,
        options: {
          emailRedirectTo: inviteUrl,
          shouldCreateUser: true,
        },
      });
      if (!error) {
        return { sent: true, provider: 'supabase_otp' };
      }
      return { sent: false, error: error.message };
    } catch (err: any) {
      return { sent: false, error: err?.message || 'Email delivery failed' };
    }
  }

  return {
    sent: false,
    error: 'No email provider configured (set SMTP_HOST, RESEND_API_KEY, or enable Supabase Auth email).',
  };
}

export async function addCoArbiterByEmailAction(input: z.infer<typeof addByEmailSchema>) {
  const validated = addByEmailSchema.parse(input);
  const normalizedEmail = validated.email.trim().toLowerCase();
  const supabase = (await createClient()) as any;

  // 1. Verify caller is tournament admin
  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('slug', validated.tournamentSlug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  await assertTournamentAdmin(tournament.id);

  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  const settings = (tournament.settings || {}) as any;
  const currentCoArbiters = (settings.coArbiters || []) as CoArbiterInfo[];

  // Check if email already added
  const existingArbiter = currentCoArbiters.find(
    (ca) => ca.email && ca.email.toLowerCase() === normalizedEmail && ca.status !== 'revoked'
  );
  if (existingArbiter) {
    throw new Error(`An arbiter invitation for ${validated.email} is already ${existingArbiter.status}.`);
  }

  const inviteToken = `arb_inv_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 8)}`;
  const arbiterId = `ca_${Math.random().toString(36).substring(2, 10)}`;

  let matchedUserId: string | undefined = undefined;
  let matchedDisplayName: string | undefined = undefined;

  // Check if profile exists (e.g., if display_name matches or if profiles table has user)
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, display_name')
      .ilike('display_name', normalizedEmail.split('@')[0])
      .limit(1)
      .single();

    if (profile) {
      matchedUserId = profile.id;
      matchedDisplayName = profile.display_name;
    }
  } catch {
    // Ignore profile lookup misses
  }

  const newCoArbiter: CoArbiterInfo = {
    id: arbiterId,
    userId: matchedUserId,
    email: normalizedEmail,
    name: matchedDisplayName || normalizedEmail.split('@')[0],
    role: validated.role,
    status: matchedUserId ? 'active' : 'invited',
    inviteToken,
    createdAt: new Date().toISOString(),
  };

  // If user matched immediately, insert into tournament_members
  if (matchedUserId) {
    try {
      await supabase
        .from('tournament_members')
        .insert({
          tournament_id: tournament.id,
          user_id: matchedUserId,
          role: validated.role,
        });
    } catch (mErr) {
      console.warn('Could not insert to tournament_members:', mErr);
    }
  }

  // Insert into tournament_arbiter_invites
  try {
    await supabase
      .from('tournament_arbiter_invites')
      .insert({
        tournament_id: tournament.id,
        email: normalizedEmail,
        token: inviteToken,
        role: validated.role,
        invited_by: currentUser?.id,
        status: matchedUserId ? 'accepted' : 'pending',
      });
  } catch (iErr) {
    console.warn('Could not insert to tournament_arbiter_invites:', iErr);
  }

  // Dual persistence in tournaments.settings
  const updatedCoArbiters = [...currentCoArbiters, newCoArbiter];
  const updatedSettings = {
    ...settings,
    coArbiters: updatedCoArbiters,
  };

  await supabase
    .from('tournaments')
    .update({ settings: updatedSettings })
    .eq('id', tournament.id);

  const origin = await resolveOriginFromRequest();
  const inviteUrl = `${origin}/t/${tournament.slug}/arbiter-invite?token=${inviteToken}`;
  const emailResult = await sendArbiterInvitationEmail({
    toEmail: normalizedEmail,
    tournamentName: tournament.name,
    role: validated.role,
    inviteUrl,
  });

  return {
    success: true,
    coArbiter: newCoArbiter,
    inviteToken,
    inviteUrl,
    emailSent: emailResult.sent,
    emailError: emailResult.error,
  };
}

export async function regenerateArbiterInviteTokenAction(slug: string) {
  const supabase = (await createClient()) as any;

  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('slug', slug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  await assertTournamentAdmin(tournament.id);

  const newToken = `arb_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 8)}`;
  const settings = (tournament.settings || {}) as any;
  const updatedSettings = {
    ...settings,
    arbiterInviteToken: newToken,
  };

  await supabase
    .from('tournaments')
    .update({ settings: updatedSettings })
    .eq('id', tournament.id);

  return { success: true, token: newToken };
}

export async function verifyArbiterInviteAction(input: z.infer<typeof tokenActionSchema>) {
  const validated = tokenActionSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, format, status, settings')
    .eq('slug', validated.tournamentSlug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const settings = (tournament.settings || {}) as any;
  const generalToken = settings.arbiterInviteToken;
  const coArbiters = (settings.coArbiters || []) as CoArbiterInfo[];

  let isValid = false;
  let invitedRole = 'arbiter';
  let invitedEmail: string | undefined = undefined;

  // Check general invite token
  if (generalToken && generalToken === validated.token) {
    isValid = true;
  }

  // Check individual invites in settings
  const matchedStored = coArbiters.find(
    (ca) => ca.inviteToken === validated.token && ca.status !== 'revoked'
  );
  if (matchedStored) {
    isValid = true;
    invitedRole = matchedStored.role;
    invitedEmail = matchedStored.email;
  }

  // Check database table tournament_arbiter_invites
  if (!isValid) {
    try {
      const { data: invite } = await supabase
        .from('tournament_arbiter_invites')
        .select('*')
        .eq('tournament_id', tournament.id)
        .eq('token', validated.token)
        .neq('status', 'revoked')
        .single();

      if (invite) {
        isValid = true;
        invitedRole = invite.role;
        invitedEmail = invite.email;
      }
    } catch {
      // Ignore query errors
    }
  }

  if (!isValid) {
    throw new Error('Invalid or expired arbiter invitation link.');
  }

  // Check if current user is already an arbiter
  let alreadyArbiter = false;
  if (user) {
    if (user.id === tournament.owner_id) {
      alreadyArbiter = true;
    } else {
      try {
        const { data: member } = await supabase
          .from('tournament_members')
          .select('role')
          .eq('tournament_id', tournament.id)
          .eq('user_id', user.id)
          .single();
        if (member) alreadyArbiter = true;
      } catch {
        // Ignore
      }
      if (!alreadyArbiter && coArbiters.some((ca) => ca.userId === user.id && ca.status === 'active')) {
        alreadyArbiter = true;
      }
    }
  }

  return {
    valid: true,
    tournament: {
      name: tournament.name,
      slug: tournament.slug,
      format: tournament.format,
      status: tournament.status,
    },
    role: invitedRole,
    invitedEmail,
    isLoggedIn: Boolean(user),
    userEmail: user?.email,
    alreadyArbiter,
  };
}

export async function acceptArbiterInviteAction(input: z.infer<typeof tokenActionSchema>) {
  const validated = tokenActionSchema.parse(input);
  const supabase = (await createClient()) as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Please sign in or create an account to accept the arbiter invitation.');
  }

  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('slug', validated.tournamentSlug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  // Verify the invite token
  const settings = (tournament.settings || {}) as any;
  const generalToken = settings.arbiterInviteToken;
  const coArbiters = (settings.coArbiters || []) as CoArbiterInfo[];

  let isValid = false;
  let assignedRole = 'arbiter';
  let matchedInviteId: string | undefined = undefined;

  if (generalToken && generalToken === validated.token) {
    isValid = true;
  }

  const matchedStoredIndex = coArbiters.findIndex(
    (ca) => ca.inviteToken === validated.token && ca.status !== 'revoked'
  );
  if (matchedStoredIndex !== -1) {
    isValid = true;
    assignedRole = coArbiters[matchedStoredIndex].role;
    matchedInviteId = coArbiters[matchedStoredIndex].id;
  }

  if (!isValid) {
    try {
      const { data: invite } = await supabase
        .from('tournament_arbiter_invites')
        .select('*')
        .eq('tournament_id', tournament.id)
        .eq('token', validated.token)
        .neq('status', 'revoked')
        .single();

      if (invite) {
        isValid = true;
        assignedRole = invite.role;
        matchedInviteId = invite.id;
      }
    } catch {
      // Ignore
    }
  }

  if (!isValid) {
    throw new Error('Invalid or expired arbiter invitation link.');
  }

  // 1. Insert into tournament_members table
  try {
    await supabase
      .from('tournament_members')
      .upsert({
        tournament_id: tournament.id,
        user_id: user.id,
        role: assignedRole,
      });
  } catch (mErr) {
    console.warn('tournament_members upsert warning:', mErr);
  }

  // 2. Update tournament_arbiter_invites status
  try {
    if (matchedInviteId) {
      await supabase
        .from('tournament_arbiter_invites')
        .update({ status: 'accepted' })
        .eq('id', matchedInviteId);
    } else {
      await supabase
        .from('tournament_arbiter_invites')
        .update({ status: 'accepted' })
        .eq('token', validated.token);
    }
  } catch (iErr) {
    console.warn('tournament_arbiter_invites update warning:', iErr);
  }

  // 3. Update settings.coArbiters
  const updatedCoArbiters = [...coArbiters];
  const userDisplayName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Co-Arbiter';

  if (matchedStoredIndex !== -1) {
    updatedCoArbiters[matchedStoredIndex] = {
      ...updatedCoArbiters[matchedStoredIndex],
      userId: user.id,
      name: userDisplayName,
      email: user.email || updatedCoArbiters[matchedStoredIndex].email,
      status: 'active',
    };
  } else {
    // Add new active co-arbiter entry
    updatedCoArbiters.push({
      id: `ca_${Math.random().toString(36).substring(2, 10)}`,
      userId: user.id,
      name: userDisplayName,
      email: user.email || '',
      role: assignedRole as any,
      status: 'active',
      createdAt: new Date().toISOString(),
    });
  }

  await supabase
    .from('tournaments')
    .update({
      settings: {
        ...settings,
        coArbiters: updatedCoArbiters,
      },
    })
    .eq('id', tournament.id);

  return {
    success: true,
    redirectUrl: `/t/${tournament.slug}/manage/rounds`,
  };
}

export async function removeCoArbiterAction(input: z.infer<typeof removeArbiterSchema>) {
  const validated = removeArbiterSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data: tournament, error: tErr } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('slug', validated.tournamentSlug)
    .single();

  if (tErr || !tournament) {
    throw new Error('Tournament not found');
  }

  await assertTournamentAdmin(tournament.id);

  // Prevent removing tournament owner
  if (validated.arbiterIdOrUserId === tournament.owner_id) {
    throw new Error('The Chief Arbiter / Tournament Owner cannot be removed.');
  }

  // 1. Delete from tournament_members
  try {
    await supabase
      .from('tournament_members')
      .delete()
      .eq('tournament_id', tournament.id)
      .eq('user_id', validated.arbiterIdOrUserId);
  } catch (mErr) {
    console.warn('tournament_members delete error:', mErr);
  }

  // 2. Mark revoked in tournament_arbiter_invites
  try {
    await supabase
      .from('tournament_arbiter_invites')
      .update({ status: 'revoked' })
      .eq('tournament_id', tournament.id)
      .or(`id.eq.${validated.arbiterIdOrUserId},email.eq.${validated.email || ''}`);
  } catch (iErr) {
    console.warn('tournament_arbiter_invites update error:', iErr);
  }

  // 3. Remove from settings.coArbiters
  const settings = (tournament.settings || {}) as any;
  const currentCoArbiters = (settings.coArbiters || []) as CoArbiterInfo[];
  const updatedCoArbiters = currentCoArbiters.filter(
    (ca) =>
      ca.id !== validated.arbiterIdOrUserId &&
      ca.userId !== validated.arbiterIdOrUserId &&
      (!validated.email || ca.email?.toLowerCase() !== validated.email.toLowerCase())
  );

  await supabase
    .from('tournaments')
    .update({
      settings: {
        ...settings,
        coArbiters: updatedCoArbiters,
      },
    })
    .eq('id', tournament.id);

  return { success: true };
}
