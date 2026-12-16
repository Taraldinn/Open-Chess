import { notFound } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { publicFeatures } from '@/lib/publicFeatures';
import { formatTieBreak, selectedTieBreaks, TIEBREAK_META } from '@/lib/tiebreaks/labels';
import { loadPublicTournamentData } from '@/lib/publicTournamentData';
import { PublicHomepageUnavailable } from '@/components/chess/PublicHomepageUnavailable';
import { Presentation } from '@/components/chess/Presentation';

export const dynamic = 'force-dynamic';

export default async function TournamentDisplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { slug } = await params;
  const { show } = await searchParams;
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const isAdmin = await verifyUserIsTournamentAdmin(slug);
  if (!isAdmin && !isPublicHomepageEnabled(tournament)) return <PublicHomepageUnavailable />;

  const shown = isAdmin
    ? { draws: true, results: true, standings: true, participants: true, playerStandings: true }
    : publicFeatures(tournament.settings);
  const { publicRounds, standings, team } = await loadPublicTournamentData(tournament);
  const settings = (tournament.settings || {}) as any;
  // "Present" on a standings table starts with just that table, with every player on it.
  const only = show === 'teams' ? 'Team standings' : show === 'players' ? 'Top players' : undefined;
  const tieBreaks = selectedTieBreaks(settings.tieBreaks).filter((key) => key !== 'wins');

  // Only what may be shown is sent to the browser.
  return (
    <Presentation
      only={only}
      tieBreakLabels={tieBreaks.map((key) => TIEBREAK_META[key].label)}
      tournament={{
        id: tournament.id,
        slug: tournament.slug,
        name: tournament.name,
        venue: tournament.venue ?? null,
        timeControl: tournament.time_control ?? null,
        totalRounds: tournament.total_rounds,
        headline: settings.publicHomepage?.headline ?? '',
        announcement: settings.publicHomepage?.announcement ?? '',
        events: settings.events ?? [],
      }}
      rounds={
        shown.draws
          ? publicRounds.map((r) => ({
              ...r,
              games: shown.results ? r.games : r.games.map((g) => ({ ...g, result: 'unplayed' as const })),
            }))
          : []
      }
      teams={team?.teams ?? null}
      teamByPlayer={team?.teamByPlayer ?? {}}
      teamStandings={shown.standings ? (team?.standings ?? []) : []}
      playerStandings={
        (team ? shown.playerStandings : shown.standings)
          ? standings.slice(0, only === 'Top players' ? standings.length : 20).map((s) => ({
              id: s.playerId,
              rank: s.rank,
              name: s.playerName,
              score: s.score,
              wins: s.wins,
              draws: s.draws,
              losses: s.losses,
              tieBreaks: tieBreaks.map((key) => formatTieBreak(key, s.tiebreaks?.[key])),
            }))
          : []
      }
    />
  );
}
