import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import {
  getPlayerEmailIdsAction,
  getPlayerPortalTokensMapAction,
} from '@/lib/actions/notifications';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { PlayerManagementClient } from './PlayerManagementClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ManagePlayersPage({ params }: Props) {
  const { slug } = await params;
  const isAuthorized = await verifyUserIsTournamentAdmin(slug);
  if (!isAuthorized) {
    redirect(`/t/${slug}?error=unauthorized`);
  }

  const tournament = await getTournamentBySlugAction(slug);

  if (!tournament) {
    notFound();
  }

  if (tournament.format === 'team_swiss') {
    redirect(`/t/${slug}/manage/teams`);
  }

  const [tokenMap, emailIds] = await Promise.all([
    getPlayerPortalTokensMapAction(tournament.id),
    getPlayerEmailIdsAction(tournament.id),
  ]);
  const withEmail = new Set<string>(emailIds);
  const checkedInIds = new Set<string>(tournament.settings?.checkedInPlayerIds || []);
  const initialPlayers = (tournament.players || []).map((p: any) => ({
    ...p,
    checked_in: Boolean(p.checked_in || checkedInIds.has(p.id)),
    portal_token: tokenMap[p.id] ?? null,
    has_email: withEmail.has(p.id),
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

      <PlayerManagementClient
        tournament={tournament}
        initialPlayers={initialPlayers}
      />
    </div>
  );
}
