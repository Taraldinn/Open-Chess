'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { TournamentFormat, TournamentVisibility, TournamentStatus } from '@/types/database';
import {
  createTournamentSchema,
  updateTournamentSchema,
  type CreateTournamentInput,
  type UpdateTournamentInput,
} from '@/lib/validations/tournament';
import {
  buildTournamentUpdatePayload,
  type ExistingTournamentSettings,
} from '@/lib/tournament-settings';
import { assertTournamentAdmin } from './authGuards';

function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 30);
  const rand = Math.random().toString(36).substring(2, 7);
  return `${base || 'tournament'}-${rand}`;
}

export async function createTournamentAction(input: CreateTournamentInput) {
  const validated = createTournamentSchema.parse(input);
  const supabase = (await createClient()) as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Authentication required. Please sign in to create a tournament.');
  }

  const ownerId = user.id;
  const slug = generateSlug(validated.name);

  const defaultRegToken = `reg_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 6)}`;
  const defaultArbiterToken = `arb_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 6)}`;
  const tournamentSettings = {
    ...validated.settings,
    registrationToken: validated.settings.registrationToken || defaultRegToken,
    registrationOpen: validated.settings.registrationOpen ?? true,
    requireCheckIn: validated.settings.requireCheckIn ?? false,
    allowSelfCheckIn: validated.settings.allowSelfCheckIn ?? true,
    checkedInPlayerIds: validated.settings.checkedInPlayerIds || [],
    roundPairingMethods: validated.settings.roundPairingMethods || {},
    arbiterInviteToken: validated.settings.arbiterInviteToken || defaultArbiterToken,
    coArbiters: validated.settings.coArbiters || [],
  };

  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      owner_id: ownerId,
      slug,
      name: validated.name,
      description: validated.description || null,
      format: validated.format as TournamentFormat,
      status: 'draft' as TournamentStatus,
      visibility: validated.visibility as TournamentVisibility,
      total_rounds: validated.totalRounds,
      current_round: 0,
      time_control: validated.timeControl || null,
      venue: validated.venue || null,
      start_date: validated.startDate || new Date().toISOString(),
      settings: tournamentSettings,
    } as any)
    .select('slug')
    .single();

  if (error) {
    console.error('Supabase create tournament error:', error.message);
    if (error.message.includes('schema cache') || error.message.includes('does not exist')) {
      throw new Error(
        'Database tables not initialized yet! Please execute the SQL migration script in your Supabase SQL Editor.'
      );
    }
    throw new Error(error.message);
  }

  return { success: true, slug: data?.slug || slug };
}

export async function getTournamentsAction() {
  const supabase = (await createClient()) as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  // 1. Tournaments owned by user
  const { data: owned, error } = await supabase
    .from('tournaments')
    .select('*')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Error fetching tournaments:', error.message);
  }

  // 2. Tournaments where user is a member / co-arbiter
  let memberTournaments: any[] = [];
  try {
    const { data: members } = await supabase
      .from('tournament_members')
      .select('tournament_id, role')
      .eq('user_id', user.id);

    if (members && members.length > 0) {
      const tIds = members.map((m: any) => m.tournament_id);
      const { data: memberT } = await supabase
        .from('tournaments')
        .select('*')
        .in('id', tIds);

      if (memberT) {
        memberTournaments = memberT.map((t: any) => ({
          ...t,
          userRole: members.find((m: any) => m.tournament_id === t.id)?.role || 'arbiter',
        }));
      }
    }
  } catch (mErr) {
    console.warn('Error checking member tournaments:', mErr);
  }

  // Combine and deduplicate
  const map = new Map<string, any>();
  for (const t of owned || []) {
    map.set(t.id, { ...t, userRole: 'owner' });
  }
  for (const t of memberTournaments) {
    if (!map.has(t.id)) {
      map.set(t.id, t);
    }
  }

  return Array.from(map.values());
}

export async function getTournamentBySlugAction(slug: string) {
  const supabase = (await createClient()) as any;
  const { data, error } = await supabase
    .from('tournaments')
    .select('*, players(*), rounds(*, games(*))')
    .eq('slug', slug)
    .single();

  if (error) {
    console.warn(`Error fetching tournament with slug ${slug}:`, error.message);
    return null;
  }

  const t = data as any;
  if (t && t.settings) {
    if (!t.settings.registrationToken) {
      t.settings.registrationToken = `reg_${t.id.replace(/-/g, '').substring(0, 10)}`;
    }
    if (!t.settings.arbiterInviteToken) {
      t.settings.arbiterInviteToken = `arb_${t.id.replace(/-/g, '').substring(0, 10)}`;
    }
  }

  return t;
}

export async function updateTournamentAction(
  tournamentId: string,
  input: UpdateTournamentInput
): Promise<{ success: true; slug: string }> {
  await assertTournamentAdmin(tournamentId);
  const validated = updateTournamentSchema.parse(input);
  const supabase = (await createClient()) as any;

  const { data: existing, error: fetchError } = await supabase
    .from('tournaments')
    .select('format, total_rounds, current_round, visibility, settings, slug')
    .eq('id', tournamentId)
    .single();

  if (fetchError || !existing) {
    console.error('Supabase fetch tournament error:', fetchError?.message);
    throw new Error(fetchError?.message || 'Tournament not found');
  }

  const payload = buildTournamentUpdatePayload(
    {
      format: existing.format,
      total_rounds: existing.total_rounds,
      current_round: existing.current_round ?? 0,
      visibility: existing.visibility,
      settings: (existing.settings ?? {}) as ExistingTournamentSettings,
    },
    validated
  );

  const { error: updateError } = await supabase
    .from('tournaments')
    .update(payload)
    .eq('id', tournamentId);

  if (updateError) {
    console.error('Supabase update tournament error:', updateError.message);
    throw new Error(updateError.message);
  }

  revalidatePath(`/t/${existing.slug}`);
  revalidatePath(`/t/${existing.slug}/manage/settings`);
  revalidatePath('/dashboard');

  return { success: true, slug: existing.slug };
}

export async function deleteTournamentAction(
  tournamentId: string,
  confirmName: string
): Promise<{ success: true }> {
  const supabase = (await createClient()) as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized: Authentication required.');
  }

  const { data: tournament, error: fetchError } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name')
    .eq('id', tournamentId)
    .single();

  if (fetchError || !tournament) {
    throw new Error('Tournament not found');
  }
  if (tournament.owner_id !== user.id) {
    throw new Error('Forbidden: Only the tournament owner can delete it.');
  }
  if (confirmName.trim() !== tournament.name) {
    throw new Error('Tournament name does not match. Deletion cancelled.');
  }

  const { error: deleteError } = await supabase
    .from('tournaments')
    .delete()
    .eq('id', tournamentId);

  if (deleteError) {
    console.error('Supabase delete tournament error:', deleteError.message);
    throw new Error(deleteError.message);
  }

  revalidatePath(`/t/${tournament.slug}`);
  revalidatePath('/dashboard');

  return { success: true };
}
