'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { addTeamPlayerSchema, createTeamSchema, teamFlagSchema, teamNameSchema } from '@/lib/validations/team';
import { canAddToRoster, nextAvailableRole } from '@/lib/teams/roster';
import { parseTeamImport, planTeamImport } from '@/lib/teams/import';
import type { TeamRole } from '@/types/database';
import { assertTournamentAdmin } from './authGuards';
import { ensureClub } from '@/lib/teams/clubs';
import { loadPlayerEmails, savePlayerEmails } from '@/lib/participantContacts';
import { isDeliverableEmail } from '@/lib/email/recipients';
import { generatePortalToken } from '@/lib/notifications/dispatch';

type Supabase = any;

async function loadTeam(supabase: Supabase, teamId: string) {
  const { data, error } = await supabase
    .from('teams')
    .select('id, tournament_id, name, captain_player_id')
    .eq('id', teamId)
    .single();
  if (error || !data) throw new Error('Team not found');
  return data as { id: string; tournament_id: string; name: string; captain_player_id: string | null };
}

async function assertTeamTournament(supabase: Supabase, tournamentId: string) {
  await assertTournamentAdmin(tournamentId);
  const { data } = await supabase.from('tournaments').select('format').eq('id', tournamentId).single();
  if (data?.format !== 'team_swiss') {
    throw new Error('Teams are only available in team tournaments.');
  }
}

async function loadRoster(supabase: Supabase, teamId: string) {
  const { data, error } = await supabase
    .from('players')
    .select('id, name, rating, team_role, seed')
    .eq('team_id', teamId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; name: string; rating: number | null; team_role: TeamRole | null; seed: number | null }[];
}

async function persistTeamFlag(
  supabase: Supabase,
  tournamentId: string,
  teamId: string,
  flag: string | null
) {
  const { data: t, error: fetchErr } = await supabase
    .from('tournaments')
    .select('settings')
    .eq('id', tournamentId)
    .single();
  if (fetchErr) throw new Error(fetchErr.message);

  const settings = (t?.settings || {}) as Record<string, any>;
  const teamFlags = { ...(settings.teamFlags || {}) } as Record<string, string>;
  const cleaned = flag?.trim() || null;

  if (cleaned) {
    teamFlags[teamId] = cleaned;
  } else {
    delete teamFlags[teamId];
  }

  const { error: updateErr } = await supabase
    .from('tournaments')
    .update({
      settings: {
        ...settings,
        teamFlags,
      },
    })
    .eq('id', tournamentId);
  if (updateErr) throw new Error(updateErr.message);
}

export async function createTeamAction(input: z.infer<typeof createTeamSchema>) {
  const validated = createTeamSchema.parse(input);
  const supabase = (await createClient()) as Supabase;
  await assertTeamTournament(supabase, validated.tournamentId);

  let seed = validated.seed ?? null;
  if (!seed) {
    const { count } = await supabase
      .from('teams')
      .select('*', { count: 'exact', head: true })
      .eq('tournament_id', validated.tournamentId);
    seed = (count ?? 0) + 1;
  }

  const clubId = await ensureClub(supabase, validated.tournamentId, validated.institute, validated.club);

  const { data, error } = await supabase
    .from('teams')
    .insert({ tournament_id: validated.tournamentId, name: validated.name, seed, ...(clubId ? { club_id: clubId } : {}) })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('A team with that name already exists.');
    throw new Error(error.message);
  }

  if (validated.flag) {
    await persistTeamFlag(supabase, validated.tournamentId, data.id, validated.flag);
  }

  return { success: true, team: data };
}

export async function renameTeamAction(teamId: string, name: string) {
  const parsed = teamNameSchema.parse(name);
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  const { error } = await supabase.from('teams').update({ name: parsed }).eq('id', teamId);
  if (error) {
    if (error.code === '23505') throw new Error('A team with that name already exists.');
    throw new Error(error.message);
  }
  return { success: true };
}

export async function deleteTeamAction(teamId: string) {
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  const { count } = await supabase
    .from('players')
    .select('*', { count: 'exact', head: true })
    .eq('team_id', teamId);
  const { count: gameCount } = await supabase
    .from('games')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', team.tournament_id);
  if ((gameCount ?? 0) > 0) {
    throw new Error('Teams cannot be deleted once games exist. Withdraw the team instead.');
  }

  // Players only exist to serve their team in team tournaments, so remove them with it.
  if ((count ?? 0) > 0) {
    const { error: playersError } = await supabase.from('players').delete().eq('team_id', teamId);
    if (playersError) throw new Error(playersError.message);
  }

  const { error } = await supabase.from('teams').delete().eq('id', teamId);
  if (error) throw new Error(error.message);
  await persistTeamFlag(supabase, team.tournament_id, teamId, null).catch(() => {});
  return { success: true };
}

export async function setTeamFlagAction(teamId: string, flag: string | null) {
  const parsedFlag = teamFlagSchema.parse(flag);
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);
  await persistTeamFlag(supabase, team.tournament_id, teamId, parsedFlag ?? null);
  return { success: true, flag: parsedFlag ?? null };
}

export async function setTeamFlagByCaptainAction(token: string, flag: string | null) {
  try {
    const parsedFlag = teamFlagSchema.parse(flag);
    const supabase = (await createClient()) as Supabase;

    const { data: resolved, error: resolveErr } = await supabase.rpc('resolve_captain_token', {
      p_token: token,
    });
    const match = Array.isArray(resolved) ? resolved[0] : resolved;
    if (resolveErr || !match) {
      return { success: false, error: 'Invalid or expired captain link.' };
    }

    await persistTeamFlag(supabase, match.tournament_id, match.team_id, parsedFlag ?? null);
    return { success: true, flag: parsedFlag ?? null };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not update team flag.' };
  }
}

export async function addTeamPlayerAction(input: z.infer<typeof addTeamPlayerSchema>) {
  const validated = addTeamPlayerSchema.parse(input);
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, validated.teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  const roster = await loadRoster(supabase, team.id);
  const role = validated.role ?? nextAvailableRole(roster);
  if (!role) throw new Error('This team roster is full (4 regular players and 2 substitutes).');

  const check = canAddToRoster(roster, role);
  if (!check.ok) throw new Error(check.reason);

  const { count } = await supabase
    .from('players')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', team.tournament_id);

  const { data, error } = await supabase
    .from('players')
    .insert({
      tournament_id: team.tournament_id,
      team_id: team.id,
      team_role: role,
      name: validated.name,
      rating: validated.rating ?? null,
      seed: (count ?? 0) + 1,
      status: 'active',
    })
    .select()
    .single();

  if (error) throw new Error(error.message);

  if (data?.id) {
    try {
      await savePlayerEmails(supabase, team.tournament_id, [{ playerId: data.id, email: validated.email }]);
    } catch (err) {
      await supabase.from('players').delete().eq('id', data.id);
      throw err;
    }
    try {
      const { error: tokenErr } = await supabase
        .from('player_portal_tokens')
        .insert({
          player_id: data.id,
          tournament_id: team.tournament_id,
          token: generatePortalToken(),
        });
      if (tokenErr) {
        console.warn('Could not create team player portal token:', tokenErr.message);
      }
    } catch (tokenErr) {
      console.warn('Could not create team player portal token:', tokenErr);
    }
  }

  return { success: true, player: data };
}

async function loadTeamPlayer(supabase: Supabase, playerId: string) {
  const { data, error } = await supabase
    .from('players')
    .select('id, tournament_id, team_id, team_role')
    .eq('id', playerId)
    .single();
  if (error || !data || !data.team_id) throw new Error('Team player not found');
  return data as { id: string; tournament_id: string; team_id: string; team_role: TeamRole };
}

export async function setTeamPlayerRoleAction(playerId: string, role: TeamRole) {
  const supabase = (await createClient()) as Supabase;
  const player = await loadTeamPlayer(supabase, playerId);
  await assertTeamTournament(supabase, player.tournament_id);
  if (player.team_role === role) return { success: true };

  const others = (await loadRoster(supabase, player.team_id)).filter((m) => m.id !== playerId);
  const check = canAddToRoster(others, role);
  if (!check.ok) throw new Error(check.reason);

  const { error } = await supabase.from('players').update({ team_role: role }).eq('id', playerId);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function removeTeamPlayerAction(playerId: string) {
  const supabase = (await createClient()) as Supabase;
  const player = await loadTeamPlayer(supabase, playerId);
  await assertTeamTournament(supabase, player.tournament_id);

  const { count } = await supabase
    .from('games')
    .select('*', { count: 'exact', head: true })
    .or(`white_id.eq.${playerId},black_id.eq.${playerId}`);
  if ((count ?? 0) > 0) {
    throw new Error('This player has games on record and cannot be removed.');
  }

  const { error } = await supabase.from('players').delete().eq('id', playerId);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function setTeamCaptainAction(teamId: string, playerId: string | null) {
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  if (playerId) {
    const roster = await loadRoster(supabase, teamId);
    if (!roster.some((m) => m.id === playerId)) {
      throw new Error('The captain must be a player on this team.');
    }
  }

  const { error } = await supabase.from('teams').update({ captain_player_id: playerId }).eq('id', teamId);
  if (error) throw new Error(error.message);
  return { success: true };
}

/** Revokes any active invite for the team and issues a fresh one. */
export async function createCaptainInviteAction(teamId: string) {
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  await supabase
    .from('team_captain_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('team_id', teamId)
    .is('revoked_at', null);

  const { data, error } = await supabase
    .from('team_captain_invites')
    .insert({ tournament_id: team.tournament_id, team_id: teamId, created_by: user?.id ?? null })
    .select('token')
    .single();

  if (error || !data) throw new Error(error?.message ?? 'Could not create invite');
  return { success: true, token: data.token as string };
}

/**
 * Creates teams and their players from pasted text or CSV. Everything is validated against
 * the current rosters before anything is written; new teams are removed again if adding
 * players fails.
 */
export async function bulkImportTeamsAction(tournamentId: string, text: string) {
  const validatedId = z.string().uuid().parse(tournamentId);
  if (typeof text !== 'string' || text.length > 200_000) {
    throw new Error('Import text is missing or too long.');
  }

  const supabase = (await createClient()) as Supabase;
  await assertTeamTournament(supabase, validatedId);

  const [{ data: existingTeams, error: teamsErr }, { data: existingPlayers, error: playersErr }] = await Promise.all([
    supabase.from('teams').select('id, name, seed').eq('tournament_id', validatedId),
    supabase.from('players').select('id, name, team_id, team_role').eq('tournament_id', validatedId),
  ]);
  if (teamsErr) throw new Error(teamsErr.message);
  if (playersErr) throw new Error(playersErr.message);

  const emails = await loadPlayerEmails(supabase, validatedId);
  const plan = planTeamImport(
    parseTeamImport(text),
    (existingTeams ?? []).map((t: any) => ({
      id: t.id,
      name: t.name,
      players: (existingPlayers ?? [])
        .filter((p: any) => p.team_id === t.id)
        .map((p: any) => ({ ...p, hasEmail: emails.has(p.id) })),
    }))
  );

  if (!plan.canImport) {
    const problems = [...plan.errors, ...plan.teams.flatMap((t) => t.errors)];
    throw new Error(problems.slice(0, 5).join(' ') || 'Nothing to import.');
  }

  // Resolve clubs before writing teams, so a failure here leaves nothing half imported.
  const clubByTeam = new Map<string, string>();
  for (const t of plan.teams) {
    const clubId = await ensureClub(supabase, validatedId, t.institute, t.club);
    if (clubId) clubByTeam.set(t.name, clubId);
  }

  const maxSeed = Math.max(0, ...(existingTeams ?? []).map((t: any) => t.seed ?? 0), (existingTeams ?? []).length);
  const newTeams = plan.teams.filter((t) => !t.existingTeamId);
  const createdIds: string[] = [];
  const teamIdByName = new Map<string, string>(
    plan.teams.filter((t) => t.existingTeamId).map((t) => [t.name, t.existingTeamId as string])
  );

  if (newTeams.length > 0) {
    const { data: inserted, error } = await supabase
      .from('teams')
      .insert(
        newTeams.map((t, i) => ({
          tournament_id: validatedId,
          name: t.name,
          seed: maxSeed + i + 1,
          ...(clubByTeam.has(t.name) ? { club_id: clubByTeam.get(t.name) } : {}),
        }))
      )
      .select('id, name');
    if (error) {
      if (error.code === '23505') throw new Error('A team in the import has the same name as an existing team.');
      throw new Error(error.message);
    }
    for (const row of inserted ?? []) {
      createdIds.push(row.id);
      teamIdByName.set(row.name, row.id);
    }
  }

  let nextSeed = (existingPlayers ?? []).length + 1;
  const playerRows = plan.teams.flatMap((t) =>
    t.players.map((p) => ({
      tournament_id: validatedId,
      team_id: teamIdByName.get(t.name),
      team_role: p.role,
      name: p.name,
      rating: p.rating,
      seed: nextSeed++,
      status: 'active',
    }))
  );

  if (playerRows.length > 0) {
    const { data: insertedPlayers, error } = await supabase.from('players').insert(playerRows).select('id, name, team_id');
    if (error) {
      if (createdIds.length > 0) {
        await supabase.from('teams').delete().in('id', createdIds);
      }
      throw new Error(error.message);
    }

    // Match by team and name: RETURNING order is not guaranteed.
    const emailByKey = new Map<string, string | null>(
      plan.teams.flatMap((t) => t.players.map((p) => [`${teamIdByName.get(t.name)}|${p.name}`, p.email] as const))
    );
    try {
      await savePlayerEmails(
        supabase,
        validatedId,
        (insertedPlayers ?? []).map((p: any) => ({ playerId: p.id, email: emailByKey.get(`${p.team_id}|${p.name}`) }))
      );
    } catch (err) {
      await supabase.from('players').delete().in('id', (insertedPlayers ?? []).map((p: any) => p.id));
      if (createdIds.length > 0) await supabase.from('teams').delete().in('id', createdIds);
      throw err;
    }

    const tokenRows = (insertedPlayers ?? []).map((p: any) => ({
      player_id: p.id,
      tournament_id: validatedId,
      token: generatePortalToken(),
    }));
    if (tokenRows.length > 0) {
      const { error: tokenErr } = await supabase.from('player_portal_tokens').insert(tokenRows);
      if (tokenErr) console.warn('Could not create team player portal tokens:', tokenErr.message);
    }
  }

  await savePlayerEmails(supabase, validatedId, plan.teams.flatMap((t) => t.emailUpdates));

  for (const t of plan.teams) {
    if (!t.existingTeamId || !clubByTeam.has(t.name)) continue;
    const { error } = await supabase.from('teams').update({ club_id: clubByTeam.get(t.name) }).eq('id', t.existingTeamId);
    if (error) throw new Error(error.message);
  }

  return {
    success: true,
    emailsAdded: plan.teams.reduce((n, t) => n + t.emailUpdates.length, 0),
    teamsCreated: newTeams.length,
    teamsUpdated: plan.teams.length - newTeams.length,
    playersAdded: playerRows.length,
  };
}

export async function revokeCaptainInviteAction(teamId: string) {
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  const { error } = await supabase
    .from('team_captain_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('team_id', teamId)
    .is('revoked_at', null);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function setTeamPlayerEmailAction(playerId: string, email: string) {
  const address = email.trim();
  if (!isDeliverableEmail(address)) throw new Error('Enter a valid email address.');
  const supabase = (await createClient()) as Supabase;
  const { data: player, error } = await supabase
    .from('players')
    .select('id, tournament_id')
    .eq('id', playerId)
    .single();
  if (error || !player) throw new Error('Player not found');
  await assertTeamTournament(supabase, player.tournament_id);
  await savePlayerEmails(supabase, player.tournament_id, [{ playerId, email: address }]);
  return { success: true };
}

/** Sets or clears (both empty) the club a team plays for. */
export async function setTeamClubAction(teamId: string, institute: string, club: string) {
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);
  const clubId = await ensureClub(supabase, team.tournament_id, institute, club);
  const { error } = await supabase.from('teams').update({ club_id: clubId }).eq('id', teamId);
  if (error) throw new Error(error.message);
  return { success: true };
}

const teamDetailsSchema = z.object({
  name: teamNameSchema,
  seed: z.number().int().min(1).max(999).nullable(),
  institute: z.string().trim().max(80),
  club: z.string().trim().max(80),
});

/** Edits a team's name, seed and institute/club in one save. */
export async function updateTeamDetailsAction(teamId: string, input: z.infer<typeof teamDetailsSchema>) {
  const details = teamDetailsSchema.parse(input);
  const supabase = (await createClient()) as Supabase;
  const team = await loadTeam(supabase, teamId);
  await assertTeamTournament(supabase, team.tournament_id);

  // Checks the institute/club pair first, so a bad one changes nothing.
  const clubId = await ensureClub(supabase, team.tournament_id, details.institute, details.club);
  const { error } = await supabase
    .from('teams')
    .update({ name: details.name, seed: details.seed, club_id: clubId })
    .eq('id', teamId);
  if (error) {
    if (error.code === '23505') throw new Error('A team with that name already exists.');
    throw new Error(error.message);
  }
  return { success: true };
}

const playerDetailsSchema = z.object({
  name: z.string().trim().min(1, 'Player name is required').max(80),
  rating: z.number().int().min(0).max(3500).nullable(),
  email: z.string().trim().max(254),
});

/** Edits a team player's name, rating and email. A blank email removes it. */
export async function updateTeamPlayerAction(playerId: string, input: z.infer<typeof playerDetailsSchema>) {
  const details = playerDetailsSchema.parse(input);
  if (details.email && !isDeliverableEmail(details.email)) throw new Error('Enter a valid email address.');
  const supabase = (await createClient()) as Supabase;
  const { data: player, error } = await supabase
    .from('players')
    .select('id, tournament_id')
    .eq('id', playerId)
    .single();
  if (error || !player) throw new Error('Player not found');
  await assertTeamTournament(supabase, player.tournament_id);

  const { error: updateError } = await supabase
    .from('players')
    .update({ name: details.name, rating: details.rating })
    .eq('id', playerId);
  if (updateError) throw new Error(updateError.message);

  if (details.email) {
    await savePlayerEmails(supabase, player.tournament_id, [{ playerId, email: details.email }]);
  } else {
    const { error: removeError } = await supabase.from('participant_contacts').delete().eq('player_id', playerId);
    if (removeError) throw new Error(`Could not remove the email: ${removeError.message}`);
  }
  return { success: true };
}
