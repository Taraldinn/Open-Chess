import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { getEmailParticipantsAction } from '@/lib/actions/participantEmail';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { EmailParticipantsClient } from './EmailParticipantsClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageEmailPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) {
    notFound();
  }

  const audience = await getEmailParticipantsAction(tournament.id);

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
      <EmailParticipantsClient
        tournament={{ id: tournament.id, name: tournament.name }}
        initial={audience}
      />
    </div>
  );
}
