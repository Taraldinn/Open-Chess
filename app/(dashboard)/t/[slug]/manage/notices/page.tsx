import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import {
  getNoticeAudienceInfoAction,
  getTournamentNoticesAction,
  getTournamentSubscriberCountAction,
} from '@/lib/actions/notifications';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { NoticesManagementClient } from './NoticesManagementClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManageNoticesPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) {
    notFound();
  }

  const [notices, subscriberCount, audience] = await Promise.all([
    getTournamentNoticesAction(tournament.id),
    getTournamentSubscriberCountAction(tournament.id),
    getNoticeAudienceInfoAction(tournament.id),
  ]);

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

      <NoticesManagementClient
        tournament={{
          id: tournament.id,
          slug: tournament.slug,
          name: tournament.name,
        }}
        initialNotices={notices}
        initialSubscriberCount={subscriberCount}
        audience={audience}
        players={(tournament.players ?? []).map((p: { id: string; name: string }) => ({
          id: p.id,
          name: p.name,
        }))}
      />
    </div>
  );
}
