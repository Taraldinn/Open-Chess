import { createClient } from '@/lib/supabase/server';

export async function assertTournamentAdmin(tournamentId: string) {
  const supabase = (await createClient()) as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized: Authentication required.');
  }

  const { data: tournament, error } = await supabase
    .from('tournaments')
    .select('id, owner_id, slug, name, settings')
    .eq('id', tournamentId)
    .single();

  if (error || !tournament) {
    throw new Error('Tournament not found');
  }

  // Strict User Isolation Check
  const isOwner = tournament.owner_id === user.id;

  if (!isOwner) {
    // 1. Check if user is in tournament_members
    const { data: member } = await supabase
      .from('tournament_members')
      .select('role')
      .eq('tournament_id', tournamentId)
      .eq('user_id', user.id)
      .single();

    // 2. Check settings.coArbiters fallback (matching by userId or invited email)
    const coArbiters = (tournament.settings?.coArbiters || []) as any[];
    const isCoArbiterInSettings = coArbiters.some(
      (ca: any) =>
        ca.status !== 'revoked' &&
        (ca.userId === user.id ||
          (user.email && ca.email && ca.email.trim().toLowerCase() === user.email.trim().toLowerCase()))
    );

    if (!member && !isCoArbiterInSettings) {
      throw new Error('Forbidden: You do not have permission to manage this tournament.');
    }

    // If matched by settings/email but missing in tournament_members, auto-link
    if (!member && isCoArbiterInSettings) {
      try {
        await supabase
          .from('tournament_members')
          .insert({
            tournament_id: tournamentId,
            user_id: user.id,
            role: 'arbiter',
          })
          .select()
          .single();
      } catch {
        // Non-blocking sync
      }
    }
  }

  return { authorized: true, user, tournament };
}

export async function verifyUserIsTournamentAdmin(slug: string): Promise<boolean> {
  const supabase = (await createClient()) as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return false;

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, owner_id, settings')
    .eq('slug', slug)
    .single();

  if (!tournament) return false;

  if (tournament.owner_id === user.id) return true;

  const { data: member } = await supabase
    .from('tournament_members')
    .select('role')
    .eq('tournament_id', tournament.id)
    .eq('user_id', user.id)
    .single();

  if (member) return true;

  const coArbiters = (tournament.settings?.coArbiters || []) as any[];
  return coArbiters.some(
    (ca: any) =>
      ca.status !== 'revoked' &&
      (ca.userId === user.id ||
        (user.email && ca.email && ca.email.trim().toLowerCase() === user.email.trim().toLowerCase()))
  );
}

