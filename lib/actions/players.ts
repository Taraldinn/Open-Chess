'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { assertTournamentAdmin } from './authGuards';
import { generatePortalToken } from '@/lib/notifications/dispatch';

const addPlayerSchema = z.object({
  tournamentId: z.string().uuid(),
  name: z.string().min(1, 'Player name is required'),
  rating: z.number().int().optional().nullable(),
  club: z.string().optional().nullable(),
  seed: z.number().int().optional().nullable(),
});

export async function addPlayerAction(input: z.infer<typeof addPlayerSchema>) {
  const validated = addPlayerSchema.parse(input);
  await assertTournamentAdmin(validated.tournamentId);
  const supabase = (await createClient()) as any;

  // If seed is not provided, set to current player count + 1
  let seed = validated.seed;
  if (!seed) {
    const { count } = await supabase
      .from('players')
      .select('*', { count: 'exact', head: true })
      .eq('tournament_id', validated.tournamentId);
    seed = (count ?? 0) + 1;
  }

  const { data, error } = await supabase
    .from('players')
    .insert({
      tournament_id: validated.tournamentId,
      name: validated.name.trim(),
      rating: validated.rating || null,
      club: validated.club?.trim() || null,
      seed,
      status: 'active',
    })
    .select()
    .single();

  if (error) {
    console.error('Error adding player:', error.message);
    throw new Error(error.message);
  }

  let portalToken: string | null = null;
  if (data?.id) {
    try {
      const candidateToken = generatePortalToken();
      const { error: tokenErr } = await supabase
        .from('player_portal_tokens')
        .insert({
          player_id: data.id,
          tournament_id: validated.tournamentId,
          token: candidateToken,
        });
      if (tokenErr) {
        console.warn('Could not create player portal token:', tokenErr.message);
      } else {
        portalToken = candidateToken;
      }
    } catch (tokenErr) {
      console.warn('Could not create player portal token:', tokenErr);
    }
  }

  return { success: true, player: { ...data, portal_token: portalToken } };
}

export async function bulkAddPlayersAction(
  tournamentId: string,
  playersList: { name: string; rating?: number | null; club?: string | null }[]
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  const { count } = await supabase
    .from('players')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId);

  let currentSeed = (count ?? 0) + 1;

  const rows = playersList.map((p) => ({
    tournament_id: tournamentId,
    name: p.name.trim(),
    rating: p.rating || null,
    club: p.club?.trim() || null,
    seed: currentSeed++,
    status: 'active' as const,
  }));

  const { data, error } = await supabase.from('players').insert(rows).select();

  if (error) {
    console.error('Error bulk adding players:', error.message);
    throw new Error(error.message);
  }

  if (data && data.length > 0) {
    try {
      const tokenRows = data.map((p: any) => ({
        player_id: p.id,
        tournament_id: tournamentId,
        token: generatePortalToken(),
      }));
      await supabase.from('player_portal_tokens').insert(tokenRows);
    } catch (tokenErr) {
      console.warn('Could not create bulk player portal tokens:', tokenErr);
    }
  }

  return { success: true, count: data?.length ?? 0 };
}

export async function togglePlayerWithdrawalAction(playerId: string, currentRound: number) {
  const supabase = (await createClient()) as any;

  // Get current status and tournament_id
  const { data: player, error: fetchErr } = await supabase
    .from('players')
    .select('tournament_id, status')
    .eq('id', playerId)
    .single();

  if (fetchErr || !player) {
    throw new Error('Player not found');
  }

  // Strict ownership check
  await assertTournamentAdmin(player.tournament_id);

  const newStatus = player.status === 'active' ? 'withdrawn' : 'active';
  const withdrawnAfter = newStatus === 'withdrawn' ? currentRound : null;

  const { error } = await supabase
    .from('players')
    .update({
      status: newStatus,
      withdrawn_after_round: withdrawnAfter,
    })
    .eq('id', playerId);

  if (error) throw new Error(error.message);

  return { success: true, newStatus };
}

export async function deletePlayerAction(playerId: string) {
  const supabase = (await createClient()) as any;

  // Get tournament_id first to verify permission
  const { data: player, error: fetchErr } = await supabase
    .from('players')
    .select('tournament_id')
    .eq('id', playerId)
    .single();

  if (fetchErr || !player) {
    throw new Error('Player not found');
  }

  // Strict ownership check
  await assertTournamentAdmin(player.tournament_id);

  const { error } = await supabase.from('players').delete().eq('id', playerId);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function reorderPlayersAction(
  tournamentId: string,
  orderedPlayerIds: string[]
) {
  await assertTournamentAdmin(tournamentId);
  const supabase = (await createClient()) as any;

  // Update seeds in parallel or sequence
  const updates = orderedPlayerIds.map((id, index) =>
    supabase
      .from('players')
      .update({ seed: index + 1 })
      .eq('id', id)
  );

  await Promise.all(updates);
  return { success: true };
}

const updatePlayerSchema = z.object({
  playerId: z.string().uuid(),
  name: z.string().min(1, 'Player name is required'),
  rating: z.number().int().optional().nullable(),
  club: z.string().optional().nullable(),
  seed: z.number().int().optional().nullable(),
});

export async function updatePlayerAction(input: z.infer<typeof updatePlayerSchema>) {
  const validated = updatePlayerSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data: player, error: fetchErr } = await supabase
    .from('players')
    .select('tournament_id')
    .eq('id', validated.playerId)
    .single();

  if (fetchErr || !player) {
    throw new Error('Player not found');
  }

  await assertTournamentAdmin(player.tournament_id);

  const updateData: Record<string, any> = {
    name: validated.name.trim(),
    rating: validated.rating ?? null,
    club: validated.club?.trim() ?? null,
  };
  if (typeof validated.seed === 'number') {
    updateData.seed = validated.seed;
  }

  const { data, error } = await supabase
    .from('players')
    .update(updateData)
    .eq('id', validated.playerId)
    .select()
    .single();

  if (error) {
    console.error('Error updating player:', error.message);
    throw new Error(error.message);
  }

  return { success: true, player: data };
}

export async function togglePlayerCheckInAction(playerId: string, targetCheckedIn?: boolean) {
  try {
    const supabase = (await createClient()) as any;

    const { data: player, error: fetchErr } = await supabase
      .from('players')
      .select('id, tournament_id')
      .eq('id', playerId)
      .single();

    if (fetchErr || !player) {
      return { success: false, error: fetchErr?.message || 'Player not found' };
    }

    await assertTournamentAdmin(player.tournament_id);

    const { data: t, error: tFetchErr } = await supabase
      .from('tournaments')
      .select('settings')
      .eq('id', player.tournament_id)
      .single();

    if (tFetchErr) {
      return { success: false, error: tFetchErr.message };
    }

    const settings = (t?.settings || {}) as any;
    const checkedSet = new Set<string>(settings.checkedInPlayerIds || []);
    const newCheckedIn =
      typeof targetCheckedIn === 'boolean' ? targetCheckedIn : !checkedSet.has(playerId);

    // 1. Best-effort update of players.checked_in column (may not exist on older schemas)
    const { error: playerUpdateErr } = await supabase
      .from('players')
      .update({ checked_in: newCheckedIn })
      .eq('id', playerId);

    if (playerUpdateErr) {
      console.warn('Could not update players.checked_in column directly:', playerUpdateErr.message);
    }

    // 2. Resilient sync in tournament.settings.checkedInPlayerIds
    if (newCheckedIn) {
      checkedSet.add(playerId);
    } else {
      checkedSet.delete(playerId);
    }

    const { error: settingsUpdateErr } = await supabase
      .from('tournaments')
      .update({
        settings: {
          ...settings,
          checkedInPlayerIds: Array.from(checkedSet),
        },
      })
      .eq('id', player.tournament_id);

    if (settingsUpdateErr && playerUpdateErr) {
      return { success: false, error: settingsUpdateErr.message };
    }

    return { success: true, checkedIn: newCheckedIn };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update check-in status.' };
  }
}

export async function checkInAllAction(tournamentId: string, checkedIn: boolean) {
  try {
    await assertTournamentAdmin(tournamentId);
    const supabase = (await createClient()) as any;

    // 1. Best-effort batch update of players.checked_in
    const { error: playerUpdateErr } = await supabase
      .from('players')
      .update({ checked_in: checkedIn })
      .eq('tournament_id', tournamentId);

    if (playerUpdateErr) {
      console.warn('Could not batch update players.checked_in:', playerUpdateErr.message);
    }

    // 2. Update tournament settings
    const { data: players } = await supabase
      .from('players')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('status', 'active');

    const { data: t } = await supabase
      .from('tournaments')
      .select('settings')
      .eq('id', tournamentId)
      .single();

    if (t) {
      const settings = (t.settings || {}) as any;
      const allIds = checkedIn && players ? players.map((p: any) => p.id) : [];
      const { error: settingsUpdateErr } = await supabase
        .from('tournaments')
        .update({
          settings: {
            ...settings,
            checkedInPlayerIds: allIds,
          },
        })
        .eq('id', tournamentId);

      if (settingsUpdateErr && playerUpdateErr) {
        return { success: false, error: settingsUpdateErr.message };
      }
    }

    return { success: true, checkedIn };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update check-ins.' };
  }
}
