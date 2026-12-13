import { createClient } from '@/lib/supabase/server';
import { loadClubs } from '@/lib/teams/clubs';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { teamRoundResults } from '@/lib/teamRoundResults';
import type { PublicTeam } from '@/components/chess/PublicTeamMatches';
import type { TeamRoundCell } from '@/components/chess/PublicTeamStandings';
import type { PublicRoundItem } from '@/components/chess/PublicPairings';
import type { PastGame, PlayerInfo } from '@/lib/formats';

/**
 * Players, published rounds and standings for the public pages. Draft rounds are
 * left out; callers still apply the organizer's public feature switches.
 */
export async function loadPublicTournamentData(tournament: any) {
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

  return { players, allGames, publicRounds, standings, team };
}
