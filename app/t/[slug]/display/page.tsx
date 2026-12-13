import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeftIcon, MonitorIcon } from 'lucide-react';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { publicFeatures } from '@/lib/publicFeatures';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
import { PublicHomepageUnavailable } from '@/components/chess/PublicHomepageUnavailable';
import { RealtimeListener } from '@/components/chess/RealtimeListener';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import type { GameResult, PastGame, PlayerInfo } from '@/lib/formats/types';

export const dynamic = 'force-dynamic';

function formatResultBadge(result: GameResult): string {
  switch (result) {
    case 'white_win':
      return '1 - 0';
    case 'black_win':
      return '0 - 1';
    case 'draw':
      return '½ - ½';
    case 'black_forfeit_win':
      return '1F - 0';
    case 'white_forfeit_win':
      return '0 - 1F';
    case 'double_forfeit':
      return '0F - 0F';
    case 'bye':
      return 'BYE (1)';
    case 'half_point_bye':
      return 'BYE (½)';
    case 'zero_point_bye':
      return 'BYE (0)';
    default:
      return 'Live';
  }
}

export default async function TournamentDisplayPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const isAdmin = await verifyUserIsTournamentAdmin(slug);
  const shown = publicFeatures(tournament.settings);
  if (!isAdmin && (!isPublicHomepageEnabled(tournament) || !shown.draws || !shown.results || !shown.standings)) {
    return <PublicHomepageUnavailable />;
  }

  const players: PlayerInfo[] = (tournament.players || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
  }));

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const allGames: PastGame[] = [];
  const rounds = (tournament.rounds || []).filter((r: any) => r.status !== 'draft');

  for (const r of rounds) {
    for (const g of r.games || []) {
      allGames.push({
        id: g.id,
        roundNumber: r.number,
        board: g.board,
        whiteId: g.white_id,
        blackId: g.black_id,
        result: g.result,
      });
    }
  }

  const standings = computeStandingsEngine({
    players,
    games: allGames,
    settings: tournament.settings,
  });

  const latestRound = rounds[rounds.length - 1] ?? null;
  const latestGames = (latestRound?.games || []).sort((a: any, b: any) => a.board - b.board);

  return (
    <div className="min-h-screen bg-background px-6 py-5">
      <RealtimeListener tournamentId={tournament.id} />

      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3">
          <MonitorIcon className="size-5 text-primary" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{tournament.name}</h1>
            <p className="text-sm text-muted-foreground">
              {tournament.venue ? `${tournament.venue} · ` : ''}
              Round {latestRound?.number ?? tournament.current_round ?? 0} of {tournament.total_rounds}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="uppercase tracking-wider">
            Live Wall Display
          </Badge>
          <Link href={`/t/${slug}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            <ArrowLeftIcon />
            Public page
          </Link>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card">
          <div className="border-b px-5 py-3">
            <h2 className="text-base font-semibold">
              {latestRound ? `Round ${latestRound.number} Pairings` : 'Pairings'}
            </h2>
          </div>
          {latestGames.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No published pairings yet.</p>
          ) : (
            <div className="divide-y">
              {latestGames.map((g: any) => {
                const white = g.white_id ? playerMap.get(g.white_id) : null;
                const black = g.black_id ? playerMap.get(g.black_id) : null;
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 text-base"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="w-8 shrink-0 font-mono text-sm font-semibold tabular-nums text-muted-foreground">
                        #{g.board}
                      </span>
                      <div className="min-w-0 flex-1 truncate">
                        <span className="font-semibold">{white?.name ?? 'Unknown'}</span>
                        {black ? (
                          <>
                            <span className="mx-2 text-muted-foreground">vs</span>
                            <span className="font-semibold">{black.name}</span>
                          </>
                        ) : (
                          <span className="ml-2 text-sm text-muted-foreground">(Bye)</span>
                        )}
                      </div>
                    </div>
                    <Badge
                      variant={g.result === 'unplayed' ? 'outline' : 'secondary'}
                      className="shrink-0 font-mono tabular-nums"
                    >
                      {formatResultBadge(g.result)}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border bg-card">
          <div className="border-b px-5 py-3">
            <h2 className="text-base font-semibold">Top Standings</h2>
          </div>
          {standings.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No standings available yet.</p>
          ) : (
            <div className="divide-y">
              {standings.slice(0, 16).map((row) => (
                <div
                  key={row.playerId}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-base"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-8 shrink-0 font-bold tabular-nums text-muted-foreground">
                      #{row.rank}
                    </span>
                    <div className="min-w-0 truncate">
                      <span className="font-semibold">{row.playerName}</span>
                      {row.rating ? (
                        <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                          ({row.rating}
                          {row.ratingDelta
                            ? ` ${row.ratingDelta > 0 ? `+${row.ratingDelta.toFixed(1)}` : row.ratingDelta.toFixed(1)}`
                            : ''}
                          )
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 tabular-nums">
                    <span className="text-xs text-muted-foreground">
                      BH {row.tiebreaks?.buchholz?.toFixed(1) ?? '0.0'}
                    </span>
                    <span className="min-w-10 text-right text-lg font-bold">{row.score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
