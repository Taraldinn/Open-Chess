import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { ScheduleClient } from './ScheduleClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function SchedulePage({ params }: Props) {
  const { slug } = await params;
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />
      <ScheduleClient tournamentId={tournament.id} initial={(tournament.settings as any)?.events ?? []} />
    </div>
  );
}
