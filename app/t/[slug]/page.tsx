import { notFound } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { publicFeatures } from '@/lib/publicFeatures';
import { loadPublicTournamentData } from '@/lib/publicTournamentData';
import { PublicHomepageUnavailable } from '@/components/chess/PublicHomepageUnavailable';
import { PublicPageClient } from './PublicPageClient';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ tab?: string; round?: string }>;
}

export default async function PublicTournamentPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const tournament = await getTournamentBySlugAction(slug);

  if (!tournament) {
    notFound();
  }

  const homepageEnabled = isPublicHomepageEnabled(tournament);
  const isAdmin = await verifyUserIsTournamentAdmin(slug);

  if (!homepageEnabled && !isAdmin) {
    return <PublicHomepageUnavailable />;
  }

  const { players, allGames, publicRounds, standings, team } = await loadPublicTournamentData(tournament);

  // Organizers see everything; visitors see what Configuration > Public features allows.
  const shown = isAdmin
    ? { draws: true, results: true, standings: true, participants: true, playerStandings: true }
    : publicFeatures(tournament.settings);
  // Individual events have one tab; team events release the player tab on its own.
  const playerTab = team ? shown.playerStandings : shown.standings;
  const hideResult = <T extends { result: any }>(g: T): T =>
    shown.results ? g : { ...g, result: 'unplayed' };

  return (
    <PublicPageClient
      // Rounds are passed separately: the raw object would ship unpublished draws to the browser.
      tournament={{ ...tournament, rounds: [] }}
      players={players}
      allGames={shown.draws ? allGames.map(hideResult) : []}
      publicRounds={shown.draws ? publicRounds.map((r) => ({ ...r, games: r.games.map(hideResult) })) : []}
      standings={playerTab ? standings : []}
      visible={{ ...shown, playerStandings: playerTab }}
      team={
        team && {
          ...team,
          standings: shown.standings ? team.standings : [],
          // Round scores are results, and opponents are the draw.
          results: shown.results && shown.draws ? team.results : {},
        }
      }
      initialTab={resolvedSearchParams.tab}
      initialRound={Number(resolvedSearchParams.round) || null}
      isAdmin={isAdmin}
      homepageEnabled={homepageEnabled}
    />
  );
}
