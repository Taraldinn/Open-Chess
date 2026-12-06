import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { getTournamentArbitersAction } from '@/lib/actions/arbiters';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { ArbitersManagementClient } from './ArbitersManagementClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageArbitersPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) {
    notFound();
  }

  const arbitersData = await getTournamentArbitersAction(slug);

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

      <ArbitersManagementClient
        tournament={{
          id: tournament.id,
          slug: tournament.slug,
          name: tournament.name,
          owner_id: tournament.owner_id,
        }}
        initialChiefArbiter={arbitersData.chiefArbiter}
        initialCoArbiters={arbitersData.coArbiters}
        initialInviteToken={arbitersData.arbiterInviteToken}
        isOwner={arbitersData.isOwner}
        currentUserId={arbitersData.currentUserId}
      />
    </div>
  );
}
