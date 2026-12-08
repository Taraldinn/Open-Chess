import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { createClient } from '@/lib/supabase/server';
import { SettingsManagementClient } from './SettingsManagementClient';
import { DeleteTournamentCard } from './DeleteTournamentCard';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageSettingsPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) {
    notFound();
  }

  const supabase = (await createClient()) as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isOwner = Boolean(user && tournament.owner_id === user.id);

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

      <SettingsManagementClient
        tournament={{
          id: tournament.id,
          slug: tournament.slug,
          name: tournament.name,
          description: tournament.description ?? null,
          format: tournament.format,
          visibility: tournament.visibility,
          total_rounds: tournament.total_rounds,
          current_round: tournament.current_round,
          time_control: tournament.time_control ?? null,
          venue: tournament.venue ?? null,
          start_date: tournament.start_date ?? null,
          settings: tournament.settings ?? {},
        }}
      />

      {isOwner && (
        <div className="pb-8">
          <DeleteTournamentCard tournamentId={tournament.id} tournamentName={tournament.name} />
        </div>
      )}
    </div>
  );
}
