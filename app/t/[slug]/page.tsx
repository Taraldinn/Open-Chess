import { notFound } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { publicFeatures } from '@/lib/publicFeatures';
import { createClient } from '@/lib/supabase/server';
import { loadClubs } from '@/lib/teams/clubs';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';
import { teamRoundResults } from '@/lib/teamRoundResults';
import type { PublicTeam } from '@/components/chess/PublicTeamMatches';
import type { TeamRoundCell } from '@/components/chess/PublicTeamStandings';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { PublicHomepageUnavailable } from '@/components/chess/PublicHomepageUnavailable';
import type { PublicRoundItem } from '@/components/chess/PublicPairings';
import { PublicPageClient } from './PublicPageClient';
import type { PastGame, PlayerInfo } from '@/lib/formats';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ tab?: string }>;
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

  const players: PlayerInfo[] = (tournament.players || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    teamId: p.team_id,
    teamRole: p.team_role,
  }));

  const playerMap = new Map<string, any>();
  players.forEach((p) => playerMap.set(p.id, p));

  const allGames: PastGame[] = [];
  const publicRounds: PublicRoundItem[] = [];

  // Draft rounds are only visible to organizers until they are published.
  for (const r of (tournament.rounds || [])
    .filter((r: any) => r.status !== 'draft')
    .sort((a: any, b: any) => a.number - b.number)) {
    const roundGames = (r.games || []).sort((a: any, b: any) => a.board - b.board);

    for (const g of roundGames) {
      allGames.push({
        id: g.id,
        roundNumber: r.number,
        board: g.board,
        whiteId: g.white_id,
        blackId: g.black_id,
        result: g.result,
      });
    }

    publicRounds.push({
      number: r.number,
      status: r.status,
      games: roundGames.map((g: any) => ({
        id: g.id,
        board: g.board,
        whiteId: g.white_id,
        blackId: g.black_id,
        result: g.result,
        whiteName: playerMap.get(g.white_id)?.name || 'Unknown',
        whiteRating: playerMap.get(g.white_id)?.rating,
        whiteClub: playerMap.get(g.white_id)?.club,
        blackClub: g.black_id ? playerMap.get(g.black_id)?.club : null,
        blackName: g.black_id ? playerMap.get(g.black_id)?.name || 'Unknown' : null,
        blackRating: g.black_id ? playerMap.get(g.black_id)?.rating : null,
      })),
    });
  }

  const standings = computeStandingsEngine({
    players,
    games: allGames,
    settings: tournament.settings,
  });

  let team: {
    teams: PublicTeam[];
    teamByPlayer: Record<string, string>;
    standings: ReturnType<typeof computeTeamStandings>;
    results: Record<number, Record<string, TeamRoundCell>>;
  } | null = null;
  if (tournament.format === 'team_swiss') {
    const supabase = (await createClient()) as any;
    const [{ data: teamRows }, clubs] = await Promise.all([
      supabase.from('teams').select('*').eq('tournament_id', tournament.id).order('seed', { ascending: true }),
      loadClubs(supabase, tournament.id),
    ]);
    const flags = (tournament.settings?.teamFlags || {}) as Record<string, string>;
    const teamByPlayer: Record<string, string> = {};
    for (const p of players) if (p.teamId) teamByPlayer[p.id] = p.teamId;
    const results: Record<number, Record<string, TeamRoundCell>> = {};
    for (const [round, byTeam] of teamRoundResults(allGames, (id) => teamByPlayer[id])) {
      results[round] = Object.fromEntries(byTeam);
    }
    team = {
      teams: (teamRows ?? []).map((t: any) => ({
        id: t.id,
        name: t.name,
        flag: flags[t.id] ?? null,
        institute: clubs.get(t.club_id)?.institute ?? null,
        club: clubs.get(t.club_id)?.club ?? null,
      })),
      teamByPlayer,
      standings: computeTeamStandings({ players, games: allGames, settings: tournament.settings, teams: teamRows ?? [] }),
      results,
    };
  }

  // Organizers see everything; visitors see what Configuration > Public features allows.
  const shown = isAdmin
    ? { draws: true, results: true, standings: true, participants: true }
    : publicFeatures(tournament.settings);
  const hideResult = <T extends { result: any }>(g: T): T =>
    shown.results ? g : { ...g, result: 'unplayed' };

  return (
    <PublicPageClient
      // Rounds are passed separately: the raw object would ship unpublished draws to the browser.
      tournament={{ ...tournament, rounds: [] }}
      players={players}
      allGames={shown.draws ? allGames.map(hideResult) : []}
      publicRounds={shown.draws ? publicRounds.map((r) => ({ ...r, games: r.games.map(hideResult) })) : []}
      standings={shown.standings ? standings : []}
      visible={shown}
      team={
        team && {
          ...team,
          standings: shown.standings ? team.standings : [],
          // Round scores are results, and opponents are the draw.
          results: shown.results && shown.draws ? team.results : {},
        }
      }
      initialTab={resolvedSearchParams.tab}
      isAdmin={isAdmin}
      homepageEnabled={homepageEnabled}
    />
  );
}
