'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { addTeamPlayerSchema, createTeamSchema, teamFlagSchema, teamNameSchema } from '@/lib/validations/team';
import { canAddToRoster, nextAvailableRole } from '@/lib/teams/roster';
import type { TeamRole } from '@/types/database';
import { assertTournamentAdmin } from './authGuards';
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

  const { data, error } = await supabase
    .from('teams')
    .insert({ tournament_id: validated.tournamentId, name: validated.name, seed })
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
