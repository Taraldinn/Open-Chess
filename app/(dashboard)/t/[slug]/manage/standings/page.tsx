import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { createClient } from '@/lib/supabase/server';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { ExportCsvButton } from '@/components/tournament/ExportCsvButton';
import { StandingsDownloads } from '@/components/chess/StandingsDownloads';
import { playerSheet, teamSheet } from '@/lib/exports/standingsSheet';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { computeTeamStandings } from '@/lib/formats/teamSwiss';
import { teamRoundResults } from '@/lib/teamRoundResults';
import { loadClubs } from '@/lib/teams/clubs';
import { PublicTeamStandings } from '@/components/chess/PublicTeamStandings';
import type { PublicTeam } from '@/components/chess/PublicTeamMatches';
import type { PastGame, PlayerInfo, TeamInfo } from '@/lib/formats/types';
import { buttonVariants } from '@/components/ui/button';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ view?: string }>;
}

export default async function StandingsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { view } = await searchParams;
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const isTeam = tournament.format === 'team_swiss';
  const showPlayers = !isTeam || view === 'players';
  const rounds = ((tournament.rounds || []) as any[]).sort((a, b) => a.number - b.number);
  const games: PastGame[] = rounds.flatMap((r) =>
    (r.games || []).map((g: any) => ({
      id: g.id,
      roundNumber: r.number,
      board: g.board,
      whiteId: g.white_id,
      blackId: g.black_id,
      result: g.result,
    }))
  );
  const players: PlayerInfo[] = ((tournament.players || []) as any[]).map((p) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
    teamId: p.team_id,
    teamRole: p.team_role,
  }));

  let teams: TeamInfo[] = [];
  let shownTeams: PublicTeam[] = [];
  if (isTeam) {
    const supabase = (await createClient()) as any;
    const [{ data }, clubs] = await Promise.all([
      supabase.from('teams').select('*').eq('tournament_id', tournament.id),
      loadClubs(supabase, tournament.id),
    ]);
    teams = (data as TeamInfo[]) || [];
    const flags = ((tournament.settings as any)?.teamFlags || {}) as Record<string, string>;
    shownTeams = ((data ?? []) as any[]).map((t) => ({
      id: t.id,
      name: t.name,
      flag: flags[t.id] ?? null,
      institute: clubs.get(t.club_id)?.institute ?? null,
      club: clubs.get(t.club_id)?.club ?? null,
    }));
  }
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const playerTeam = new Map(players.map((p) => [p.id, p.teamId]));
  const settings = tournament.settings as any;

  const teamStandings = showPlayers ? [] : computeTeamStandings({ players, games, settings, teams });
  const byRound = teamRoundResults(games, (id) => playerTeam.get(id) ?? undefined);
  const after = `after round ${tournament.current_round ?? 0}`;
  const sheet = showPlayers
    ? playerSheet(
        tournament.name,
        `Player standings ${after}`,
        computeStandingsEngine({ players, games, settings }),
        settings?.tieBreaks,
        isTeam ? (id) => teamName.get(playerTeam.get(id) ?? '') : undefined
      )
    : teamSheet(tournament.name, `Team standings ${after}`, teamStandings);

  const base = `/t/${slug}/manage/standings`;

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

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight">{showPlayers ? 'Player standings' : 'Team standings'}</h2>
        <div className="flex flex-wrap gap-2">
          {isTeam && (
            <>
              <Link href={base} className={buttonVariants({ variant: showPlayers ? 'outline' : 'default', size: 'sm' })}>
                Teams
              </Link>
              <Link
                href={`${base}?view=players`}
                className={buttonVariants({ variant: showPlayers ? 'default' : 'outline', size: 'sm' })}
              >
                Players
              </Link>
            </>
          )}
          <StandingsDownloads
            sheet={sheet}
            filename={`${slug}-${showPlayers ? 'player' : 'team'}-standings`}
            presentHref={`/t/${slug}/display?show=${showPlayers ? 'players' : 'teams'}`}
          />
          <ExportCsvButton
            filename={`${slug}-${showPlayers ? 'players' : 'teams'}.csv`}
            rows={[sheet.columns, ...sheet.rows]}
          />
        </div>
      </div>

      {!showPlayers ? (
        <div className="overflow-hidden rounded-lg border">
          <PublicTeamStandings
            standings={teamStandings}
            teams={shownTeams}
            rounds={rounds.map((r) => r.number)}
            results={Object.fromEntries(Array.from(byRound, ([n, m]) => [n, Object.fromEntries(m)]))}
          />
        </div>
      ) : (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              {sheet.columns.map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {sheet.rows.map((row, i) => (
              <tr key={i} className="hover:bg-muted/30">
                {row.map((value, j) => (
                  <td key={j} className="px-3 py-2 tabular-nums">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {sheet.rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No standings yet.</p>}
      </div>
      )}
    </div>
  );
}
