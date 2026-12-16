'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { assertTournamentAdmin } from './authGuards';
import { affiliationError, ensureClub } from '@/lib/teams/clubs';
import { savePlayerEmails } from '@/lib/participantContacts';
import { generatePortalToken } from '@/lib/notifications/dispatch';

const submitRegistrationSchema = z.object({
  tournamentSlug: z.string().min(1),
  token: z.string().optional().nullable(),
  name: z.string().min(1, 'Name is required').max(100),
  rating: z.number().int().optional().nullable(),
  club: z.string().max(100).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  phone: z.string().max(30).optional().nullable().or(z.literal('')),
  notes: z.string().max(300).optional().nullable().or(z.literal('')),
  checkInNow: z.boolean().optional(),
});

/** Merge admin-only contact emails into registration rows. */
async function attachContactEmails(supabase: any, tournamentId: string, regs: any[]) {
  const { data: contacts } = await supabase
    .from('participant_contacts')
    .select('registration_id, email')
    .eq('tournament_id', tournamentId);
  const byReg = new Map<string, string>();
  for (const c of contacts || []) {
    if (c.registration_id && c.email) byReg.set(c.registration_id, c.email);
  }
  return regs.map((r) => ({ ...r, email: byReg.get(r.id) ?? r.email ?? null }));
}

/** Point each registration's contact row at the player created from it. */
async function linkContactsToPlayers(
  supabase: any,
  pairs: { registrationId: string; playerId: string }[]
) {
  for (const { registrationId, playerId } of pairs) {
    try {
      await supabase
        .from('participant_contacts')
        .update({ player_id: playerId })
        .eq('registration_id', registrationId);
    } catch (err) {
      console.warn('Could not link participant contact to player:', err);
    }
  }
}

export async function submitRegistrationAction(input: z.infer<typeof submitRegistrationSchema>) {
  try {
    const validated = submitRegistrationSchema.parse(input);
    const supabase = (await createClient()) as any;

    // 1. Fetch tournament by slug
    const { data: tournament, error: tErr } = await supabase
      .from('tournaments')
      .select('id, name, slug, status, settings')
      .eq('slug', validated.tournamentSlug)
      .single();

    if (tErr || !tournament) {
      return { success: false, error: 'Tournament not found.' };
    }

    const settings = (tournament.settings || {}) as any;

    // 2. Validate registration open
    if (settings.registrationOpen === false) {
      return { success: false, error: 'Registration for this tournament is currently closed.' };
    }

    // 3. Validate registration token if provided or explicitly required
    const expectedToken = settings.registrationToken;
    const requireToken = settings.requireRegistrationToken === true;
    if (
      (requireToken && (!validated.token || validated.token !== expectedToken)) ||
      (validated.token && expectedToken && validated.token !== expectedToken)
    ) {
      return {
        success: false,
        error: 'Invalid registration link. Please request the official invite link from the host.',
      };
    }

    const registrationData = {
      tournament_id: tournament.id,
      name: validated.name.trim(),
      rating: validated.rating ?? null,
      club: validated.club?.trim() ?? null,
      // Email is kept in the admin-only participant_contacts table, never here.
      email: null,
      phone: validated.phone?.trim() || null,
      notes: validated.notes?.trim() || null,
      status: 'pending' as const,
    };
    const contactEmail = validated.email?.trim() || null;

    // 4. The id is generated here: visitors cannot read registrations back.
    const registrationId = crypto.randomUUID();
    const { error: insErr } = await supabase
      .from('tournament_registrations')
      .insert({ ...registrationData, id: registrationId });

    if (insErr) {
      console.warn('tournament_registrations insert failed:', insErr.message);
      return { success: false, error: 'Could not save registration. Please try again or contact the organizer.' };
    }

    if (contactEmail) {
      const { error: contactErr } = await supabase.from('participant_contacts').insert({
        tournament_id: tournament.id,
        registration_id: registrationId,
        email: contactEmail,
      });
      if (contactErr) {
        console.warn('Could not save participant contact email:', contactErr.message);
      }
    }

    return {
      success: true,
      registrationId,
      message: 'Your registration has been submitted and is pending host approval.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Could not submit registration. Please check your details and try again.',
    };
  }
}

export async function getTournamentRegistrationsAction(tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data, error } = await supabase
    .from('tournament_registrations')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return attachContactEmails(supabase, tournamentId, data || []);
}

export async function acceptRegistrationAction(tournamentId: string, registrationId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // 1. Find registration details
  const { data: reg } = await supabase
    .from('tournament_registrations')
    .select('*')
    .eq('id', registrationId)
    .eq('tournament_id', tournamentId)
    .single();

  if (!reg) {
    throw new Error('Registration request not found');
  }

  // 2. Count existing players to determine next seed
  const { count } = await supabase
    .from('players')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId);

  const seed = (count ?? 0) + 1;

  // 3. Add to players table
  const { data: newPlayer, error: pErr } = await supabase
    .from('players')
    .insert({
      tournament_id: tournamentId,
      name: reg.name,
      rating: reg.rating,
      club: reg.club,
      seed,
      status: 'active',
      checked_in: false,
    })
    .select()
    .single();

  if (pErr) {
    console.error('Error adding approved player:', pErr.message);
    throw new Error(pErr.message);
  }

  if (newPlayer?.id) {
    try {
      const { error: tokenErr } = await supabase
        .from('player_portal_tokens')
        .insert({
          player_id: newPlayer.id,
          tournament_id: tournamentId,
          token: generatePortalToken(),
        });
      if (tokenErr) {
        console.warn('Could not create player portal token:', tokenErr.message);
      }
    } catch (tokenErr) {
      console.warn('Could not create player portal token:', tokenErr);
    }
  }

  if (newPlayer?.id) {
    await linkContactsToPlayers(supabase, [{ registrationId, playerId: newPlayer.id }]);
  }

  // 4. Mark registration approved in table
  try {
    await supabase
      .from('tournament_registrations')
      .update({ status: 'approved' })
      .eq('id', registrationId);
  } catch {
    // ignore
  }

  return { success: true, player: newPlayer };
}

export async function rejectRegistrationAction(tournamentId: string, registrationId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // 1. Update table status
  try {
    await supabase
      .from('tournament_registrations')
      .update({ status: 'rejected' })
      .eq('id', registrationId);
  } catch {
    // ignore
  }

  return { success: true };
}

export async function acceptAllRegistrationsAction(tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // Fetch pending registrations
  const regs = await getTournamentRegistrationsAction(tournamentId);
  const pending = regs.filter((r: any) => r.status === 'pending');

  if (pending.length === 0) {
    return { success: true, count: 0 };
  }

  const { count } = await supabase
    .from('players')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId);

  let currentSeed = (count ?? 0) + 1;
  // Seeds are unique per new player, so they pair inserted rows back to their registration
  // even if the database returns the rows in a different order.
  const registrationIdBySeed = new Map<number, string>();
  const newPlayerRows = pending.map((r: any) => {
    const seed = currentSeed++;
    registrationIdBySeed.set(seed, r.id);
    return {
      tournament_id: tournamentId,
      name: r.name,
      rating: r.rating,
      club: r.club,
      seed,
      status: 'active' as const,
      checked_in: false,
    };
  });

  const { data: insertedPlayers, error: insErr } = await supabase
    .from('players')
    .insert(newPlayerRows)
    .select('id, seed');
  if (insErr) {
    throw new Error(insErr.message);
  }

  if (insertedPlayers && insertedPlayers.length > 0) {
    await linkContactsToPlayers(
      supabase,
      insertedPlayers.flatMap((p: { id: string; seed: number }) => {
        const registrationId = registrationIdBySeed.get(p.seed);
        return registrationId ? [{ registrationId, playerId: p.id }] : [];
      })
    );
    try {
      const tokenRows = insertedPlayers.map((p: { id: string }) => ({
        player_id: p.id,
        tournament_id: tournamentId,
        token: generatePortalToken(),
      }));
      const { error: tokenErr } = await supabase
        .from('player_portal_tokens')
        .insert(tokenRows);
      if (tokenErr) {
        console.warn('Could not create player portal tokens:', tokenErr.message);
      }
    } catch (tokenErr) {
      console.warn('Could not create player portal tokens:', tokenErr);
    }
  }

  // Mark all pending as approved
  const pendingIds = pending.map((r: any) => r.id);
  try {
    await supabase
      .from('tournament_registrations')
      .update({ status: 'approved' })
      .in('id', pendingIds);
  } catch {
    // ignore
  }

  return { success: true, count: pending.length };
}

export async function updateRegistrationSettingsAction(
  tournamentId: string,
  newSettings: {
    registrationOpen?: boolean;
    registrationToken?: string;
    requireCheckIn?: boolean;
    allowSelfCheckIn?: boolean;
  }
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { data: t, error: fetchErr } = await supabase
    .from('tournaments')
    .select('settings')
    .eq('id', tournamentId)
    .single();

  if (fetchErr || !t) {
    throw new Error('Tournament not found');
  }

  const currentSettings = (t.settings || {}) as any;
  const updatedSettings = {
    ...currentSettings,
    ...newSettings,
  };

  const { error } = await supabase
    .from('tournaments')
    .update({ settings: updatedSettings })
    .eq('id', tournamentId);

  if (error) {
    throw new Error(error.message);
  }

  return { success: true, settings: updatedSettings };
}

const teamRegistrationPlayerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address or leave it blank').max(254).optional().or(z.literal('')),
  name: z.string().trim().min(1, 'Player name is required').max(80),
  rating: z.number().int().min(0).max(3500).optional().nullable(),
  role: z.enum(['regular', 'substitute']),
});

const submitTeamRegistrationSchema = z.object({
  tournamentSlug: z.string().min(1),
  token: z.string().optional().nullable(),
  teamName: z.string().trim().min(2, 'Team name must be at least 2 characters').max(60),
  flag: z.string().trim().max(16).optional().nullable(),
  captainEmail: z.string().email().optional().nullable().or(z.literal('')),
  captainPhone: z.string().max(30).optional().nullable().or(z.literal('')),
  notes: z.string().max(300).optional().nullable().or(z.literal('')),
  institute: z.string().trim().max(80).optional().nullable(),
  club: z.string().trim().max(80).optional().nullable(),
  players: z.array(teamRegistrationPlayerSchema).min(4).max(6),
});

export interface PendingTeamRegistration {
  id: string;
  tournament_id: string;
  team_name: string;
  flag: string | null;
  captain_email: string | null;
  captain_phone: string | null;
  notes: string | null;
  institute?: string | null;
  club?: string | null;
  players: { name: string; rating: number | null; role: 'regular' | 'substitute'; email?: string }[];
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export async function submitTeamRegistrationAction(
  input: z.infer<typeof submitTeamRegistrationSchema>
) {
  try {
    const validated = submitTeamRegistrationSchema.parse(input);
    const affiliation = affiliationError(validated.institute, validated.club);
    if (affiliation) return { success: false, error: affiliation };
    const regularCount = validated.players.filter((p) => p.role === 'regular').length;
    const subCount = validated.players.filter((p) => p.role === 'substitute').length;
    if (regularCount !== 4 || subCount > 2) {
      return {
        success: false,
        error: 'A team registration requires 4 regular players and at most 2 substitutes.',
      };
    }

    const supabase = (await createClient()) as any;
    const { data: tournament, error: tErr } = await supabase
      .from('tournaments')
      .select('id, format, settings')
      .eq('slug', validated.tournamentSlug)
      .single();

    if (tErr || !tournament) {
      return { success: false, error: 'Tournament not found.' };
    }

    if (tournament.format !== 'team_swiss') {
      return { success: false, error: 'Team registration is only available for team tournaments.' };
    }

    const settings = (tournament.settings || {}) as any;
    if (settings.registrationOpen === false) {
      return { success: false, error: 'Registration for this tournament is currently closed.' };
    }

    const expectedToken = settings.registrationToken;
    const requireToken = settings.requireRegistrationToken === true;
    if (
      (requireToken && (!validated.token || validated.token !== expectedToken)) ||
      (validated.token && expectedToken && validated.token !== expectedToken)
    ) {
      return {
        success: false,
        error: 'Invalid registration link. Please request the official invite link from the host.',
      };
    }

    const normalizedName = validated.teamName.trim().replace(/\s+/g, ' ').toLowerCase();
    const { data: existingTeams } = await supabase
      .from('teams')
      .select('name')
      .eq('tournament_id', tournament.id);

    const hasExistingTeam = (existingTeams || []).some(
      (t: any) => String(t.name).trim().replace(/\s+/g, ' ').toLowerCase() === normalizedName
    );
    if (hasExistingTeam) {
      return { success: false, error: 'A team with that name is already registered.' };
    }

    const { data: hasPendingSameName } = await supabase.rpc('pending_registration_name_exists', {
      t_id: tournament.id,
      p_name: validated.teamName,
    });
    if (hasPendingSameName) {
      return { success: false, error: 'A pending registration for that team name already exists.' };
    }

    const entry: PendingTeamRegistration = {
      id: '',
      tournament_id: tournament.id,
      team_name: validated.teamName.trim(),
      flag: validated.flag?.trim() || null,
      captain_email: validated.captainEmail?.trim() || null,
      captain_phone: validated.captainPhone?.trim() || null,
      notes: validated.notes?.trim() || null,
      institute: validated.institute?.trim() || null,
      club: validated.club?.trim() || null,
      players: validated.players.map((p) => ({
        name: p.name.trim(),
        rating: p.rating ?? null,
        role: p.role,
        email: p.email,
      })),
      status: 'pending',
      created_at: new Date().toISOString(),
    };

    const registrationId = crypto.randomUUID();
    const { error: insErr } = await supabase.from('tournament_registrations').insert({
      id: registrationId,
      tournament_id: tournament.id,
      name: entry.team_name,
      club: entry.flag,
      email: entry.captain_email,
      phone: entry.captain_phone,
      notes: JSON.stringify({
        type: 'team_registration',
        flag: entry.flag,
        notes: entry.notes,
        institute: entry.institute,
        club: entry.club,
        players: entry.players,
      }),
      status: 'pending',
    });

    if (insErr) {
      console.warn('tournament_registrations team insert failed:', insErr.message);
      return { success: false, error: 'Could not save team registration. Please try again.' };
    }

    return {
      success: true,
      registrationId,
      message: 'Your team registration has been submitted and is pending host approval.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Could not submit team registration. Check your roster details.',
    };
  }
}

function parseTeamRowFromRegistration(row: any): PendingTeamRegistration | null {
  if (!row?.notes || typeof row.notes !== 'string') return null;
  try {
    const parsed = JSON.parse(row.notes);
    if (parsed?.type !== 'team_registration' || !Array.isArray(parsed.players)) return null;
    return {
      id: row.id,
      tournament_id: row.tournament_id,
      team_name: row.name,
      flag: parsed.flag ?? row.club ?? null,
      captain_email: row.email ?? null,
      captain_phone: row.phone ?? null,
      notes: parsed.notes ?? null,
      institute: parsed.institute ?? null,
      club: parsed.club ?? null,
      players: parsed.players,
      status: row.status || 'pending',
      created_at: row.created_at || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function getTeamRegistrationsAction(tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const map = new Map<string, PendingTeamRegistration>();

  const { data: rows } = await supabase
    .from('tournament_registrations')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: false });

  for (const row of rows || []) {
    const parsed = parseTeamRowFromRegistration(row);
    if (parsed) map.set(parsed.id, parsed);
  }

  return Array.from(map.values());
}

export async function acceptTeamRegistrationAction(tournamentId: string, registrationId: string) {
  try {
    await assertTournamentAdmin(tournamentId);
    const supabase = (await createClient()) as any;

    const { data: t, error: tErr } = await supabase
      .from('tournaments')
      .select('settings')
      .eq('id', tournamentId)
      .single();
    if (tErr || !t) {
      return { success: false, error: 'Tournament not found.' };
    }

    const settings = (t.settings || {}) as any;
    const { data: row } = await supabase
      .from('tournament_registrations')
      .select('*')
      .eq('id', registrationId)
      .eq('tournament_id', tournamentId)
      .single();
    const reg = parseTeamRowFromRegistration(row);

    if (!reg) {
      return { success: false, error: 'Team registration not found.' };
    }

    const { count: teamCount } = await supabase
      .from('teams')
      .select('*', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId);

    const clubId = await ensureClub(supabase, tournamentId, reg.institute, reg.club);

    const { data: createdTeam, error: teamErr } = await supabase
      .from('teams')
      .insert({
        tournament_id: tournamentId,
        name: reg.team_name,
        seed: (teamCount ?? 0) + 1,
        ...(clubId ? { club_id: clubId } : {}),
      })
      .select()
      .single();

    if (teamErr || !createdTeam) {
      return {
        success: false,
        error:
          teamErr?.code === '23505'
            ? 'A team with that name already exists.'
            : teamErr?.message || 'Could not create team.',
      };
    }

    const { count: playerCount } = await supabase
      .from('players')
      .select('*', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId);

    const baseSeed = (playerCount ?? 0) + 1;
    const playerRows = reg.players.map((p, idx) => ({
      tournament_id: tournamentId,
      team_id: createdTeam.id,
      team_role: p.role,
      name: p.name,
      rating: p.rating ?? null,
      seed: baseSeed + idx,
      status: 'active',
    }));

    const { data: insertedPlayers, error: playersErr } = await supabase
      .from('players')
      .insert(playerRows)
      .select('id, name');
    if (playersErr) {
      return { success: false, error: playersErr.message };
    }

    const emailByName = new Map(reg.players.map((p) => [p.name, p.email]));
    try {
      await savePlayerEmails(
        supabase,
        tournamentId,
        (insertedPlayers ?? []).flatMap((p: any) => {
          const email = emailByName.get(p.name);
          return email ? [{ playerId: p.id, email }] : [];
        })
      );
    } catch (err) {
      await supabase.from('players').delete().in('id', (insertedPlayers ?? []).map((p: any) => p.id));
      await supabase.from('teams').delete().eq('id', createdTeam.id);
      throw err;
    }

    if (insertedPlayers && insertedPlayers.length > 0) {
      try {
        const tokenRows = insertedPlayers.map((p: { id: string }) => ({
          player_id: p.id,
          tournament_id: tournamentId,
          token: generatePortalToken(),
        }));
        const { error: tokenErr } = await supabase
          .from('player_portal_tokens')
          .insert(tokenRows);
        if (tokenErr) {
          console.warn('Could not create team player portal tokens:', tokenErr.message);
        }
      } catch (tokenErr) {
        console.warn('Could not create team player portal tokens:', tokenErr);
      }
    }

    const updatedFlags = { ...(settings.teamFlags || {}) } as Record<string, string>;
    if (reg.flag) {
      updatedFlags[createdTeam.id] = reg.flag;
    }

    await supabase
      .from('tournament_registrations')
      .update({ status: 'approved' })
      .eq('id', registrationId)
      .eq('tournament_id', tournamentId);

    await supabase
      .from('tournaments')
      .update({
        settings: {
          ...settings,
          teamFlags: updatedFlags,
        },
      })
      .eq('id', tournamentId);

    return { success: true, teamId: createdTeam.id };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not accept team registration.' };
  }
}

export async function rejectTeamRegistrationAction(tournamentId: string, registrationId: string) {
  try {
    await assertTournamentAdmin(tournamentId);
    const supabase = (await createClient()) as any;
    await supabase
      .from('tournament_registrations')
      .update({ status: 'rejected' })
      .eq('id', registrationId)
      .eq('tournament_id', tournamentId);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not reject team registration.' };
  }
}
