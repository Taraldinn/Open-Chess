import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LockIcon } from 'lucide-react';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { isPublicHomepageEnabled } from '@/lib/tournament-settings';
import { computeStandingsEngine } from '@/lib/tiebreaks/engine';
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
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-md items-center justify-center px-4 py-12">
        <div className="w-full rounded-xl border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <LockIcon className="size-5" />
          </div>
          <h1 className="mb-2 text-lg font-semibold tracking-tight">
            Public homepage unavailable
          </h1>
          <p className="mb-6 text-sm text-muted-foreground">
            The public homepage for this tournament is not enabled or the tournament is private.
          </p>
          <Link
            href="/"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  const players: PlayerInfo[] = (tournament.players || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    rating: p.rating,
    club: p.club,
    seed: p.seed,
    status: p.status,
  }));

  const playerMap = new Map<string, any>();
  players.forEach((p) => playerMap.set(p.id, p));

  const allGames: PastGame[] = [];
  const publicRounds: PublicRoundItem[] = [];

  for (const r of (tournament.rounds || []).sort((a: any, b: any) => a.number - b.number)) {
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

  return (
    <PublicPageClient
      tournament={tournament}
      players={players}
      allGames={allGames}
      publicRounds={publicRounds}
      standings={standings}
      initialTab={resolvedSearchParams.tab}
      isAdmin={isAdmin}
      homepageEnabled={homepageEnabled}
    />
  );
}
