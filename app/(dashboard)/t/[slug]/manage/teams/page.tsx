import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { createClient } from '@/lib/supabase/server';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { TeamRegistrationRequestsCard } from '@/components/teams/TeamRegistrationRequestsCard';
import { loadClubs } from '@/lib/teams/clubs';
import { loadPlayerEmails } from '@/lib/participantContacts';
import { TeamManagementClient, type TeamItem } from './TeamManagementClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageTeamsPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const supabase = (await createClient()) as any;
  const [emails, clubs, { data: teams }, { data: invites }] = await Promise.all([
    loadPlayerEmails(supabase, tournament.id),
    loadClubs(supabase, tournament.id),
    supabase.from('teams').select('*').eq('tournament_id', tournament.id).order('seed', { ascending: true }),
    supabase
      .from('team_captain_invites')
      .select('team_id, token')
      .eq('tournament_id', tournament.id)
      .is('revoked_at', null),
  ]);

  const inviteByTeam = new Map<string, string>((invites ?? []).map((i: any) => [i.team_id, i.token]));
  const players = (tournament.players || []) as any[];
  const teamFlags = (tournament.settings?.teamFlags || {}) as Record<string, string>;

  const initialTeams: TeamItem[] = (teams ?? []).map((t: any) => ({
    id: t.id,
    name: t.name,
    flag: teamFlags[t.id] ?? null,
    seed: t.seed,
    institute: clubs.get(t.club_id)?.institute ?? null,
    club: clubs.get(t.club_id)?.club ?? null,
    status: t.status,
    captainPlayerId: t.captain_player_id,
    inviteToken: inviteByTeam.get(t.id) ?? null,
    players: players
      .filter((p) => p.team_id === t.id)
      .map((p) => ({ id: p.id, name: p.name, rating: p.rating, role: p.team_role, email: emails.get(p.id) ?? null })),
  }));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />

      <div className="flex flex-col gap-6">
        <TeamRegistrationRequestsCard
          tournamentId={tournament.id}
          tournamentSlug={tournament.slug}
          settings={tournament.settings}
        />

        <TeamManagementClient
          tournamentId={tournament.id}
          tournamentSlug={tournament.slug}
          initialTeams={initialTeams}
        />
      </div>
    </div>
  );
}
