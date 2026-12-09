'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftIcon,
  CalendarIcon,
  MapPinIcon,
  MegaphoneIcon,
  SwordsIcon,
  TrophyIcon,
} from 'lucide-react';
import { ColorChip } from '@/components/chess/ColorChip';
import { RealtimeListener } from '@/components/chess/RealtimeListener';
import { PushNotificationCard } from '@/components/notifications/PushNotificationCard';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MarkdownContent } from '@/components/notices/MarkdownContent';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { createClient } from '@/lib/supabase/client';
import type {
  GameResult,
  PlayerStatus,
  RoundStatus,
  TournamentNoticeRow,
  TournamentStatus,
} from '@/types/database';

export interface PortalGameItem {
  id: string;
  roundNumber: number;
  roundStatus: RoundStatus;
  board: number;
  color: 'white' | 'black' | 'bye';
  opponentId: string | null;
  opponentName: string | null;
  opponentRating: number | null;
  result: GameResult;
  outcomeText: string;
  outcomeTone: 'win' | 'loss' | 'draw' | 'bye' | 'unplayed';
  points: number | null;
}

export interface PlayerPortalClientProps {
  tournament: {
    id: string;
    slug: string;
    name: string;
    status: TournamentStatus;
    currentRound: number;
    totalRounds: number;
    timeControl: string | null;
    venue: string | null;
  };
  player: {
    id: string;
    name: string;
    rating: number | null;
    club: string | null;
    seed: number | null;
    status: PlayerStatus;
  };
  score: number;
  rank: number | null;
  totalPlayers: number;
  colorHistory: Array<'W' | 'B'>;
  currentMatchup: PortalGameItem | null;
  gameHistory: PortalGameItem[];
  notices: TournamentNoticeRow[];
  publicHomepageEnabled: boolean;
  token: string;
  vapidPublicKey: string | null;
}

function getOutcomeBadgeClass(tone: PortalGameItem['outcomeTone']): string {
  switch (tone) {
    case 'win':
      return 'bg-emerald-600 text-white hover:bg-emerald-600';
    case 'loss':
      return 'bg-destructive/10 text-destructive hover:bg-destructive/10';
    case 'draw':
    case 'bye':
      return 'bg-secondary text-secondary-foreground hover:bg-secondary';
    case 'unplayed':
    default:
      return 'bg-muted text-muted-foreground hover:bg-muted';
  }
}

function formatNoticeTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PlayerPortalClient({
  tournament,
  player,
  score,
  rank,
  totalPlayers,
  colorHistory,
  currentMatchup,
  gameHistory,
  notices,
  publicHomepageEnabled,
  token,
  vapidPublicKey,
}: PlayerPortalClientProps) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`portal-notices-${tournament.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tournament_notices',
          filter: `tournament_id=eq.${tournament.id}`,
        },
        () => router.refresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tournament.id, router]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {publicHomepageEnabled ? (
            <Link
              href={`/t/${tournament.slug}`}
              className={buttonVariants({ variant: 'ghost', size: 'sm' }) + ' -ml-2 mb-1'}
            >
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              {tournament.name}
            </Link>
          ) : (
            <p className="text-sm font-medium text-muted-foreground">
              {tournament.name}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="capitalize">
              {tournament.status}
            </Badge>
            <span>
              Round {tournament.currentRound} / {tournament.totalRounds}
            </span>
            {tournament.timeControl && (
              <span className="inline-flex items-center gap-1">
                <CalendarIcon className="size-3" aria-hidden="true" />
                {tournament.timeControl}
              </span>
            )}
            {tournament.venue && (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-3" aria-hidden="true" />
                {tournament.venue}
              </span>
            )}
          </div>
        </div>

        <RealtimeListener tournamentId={tournament.id} />
      </div>

      {/* Player Header Card */}
      <Card className="gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{player.name}</h1>
              {player.seed !== null && (
                <Badge variant="secondary">Seed #{player.seed}</Badge>
              )}
              {rank !== null && (
                <Badge>
                  <TrophyIcon className="size-3" aria-hidden="true" />
                  Rank #{rank}
                  {totalPlayers > 0 ? ` of ${totalPlayers}` : ''}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {player.club ? `${player.club} • ` : ''}
              Rating: {player.rating ?? 'Unrated'}
            </p>
          </div>

          <div className="rounded-lg border px-4 py-2 text-center">
            <p className="text-xs text-muted-foreground">Total score</p>
            <p className="text-2xl font-bold">{score}</p>
          </div>
        </div>

        {colorHistory.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Color sequence
            </span>
            {colorHistory.map((col, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
              >
                R{idx + 1}
                <ColorChip color={col === 'W' ? 'white' : 'black'} showLabel={false} />
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* Push Notification Opt-In */}
      <PushNotificationCard token={token} vapidPublicKey={vapidPublicKey} />

      {/* Current / Latest Matchup */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <SwordsIcon className="size-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">Current / Latest Matchup</h2>
        </div>

        {currentMatchup ? (
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Round {currentMatchup.roundNumber}</Badge>
                  <Badge variant="secondary">Board #{currentMatchup.board}</Badge>
                  {currentMatchup.color !== 'bye' && (
                    <ColorChip color={currentMatchup.color} />
                  )}
                </div>

                {currentMatchup.color === 'bye' ? (
                  <p className="text-lg font-semibold">Bye (No Opponent)</p>
                ) : (
                  <p className="text-lg font-semibold">
                    vs {currentMatchup.opponentName || 'Unknown'}
                    {currentMatchup.opponentRating
                      ? ` (${currentMatchup.opponentRating})`
                      : ''}
                  </p>
                )}
              </div>

              <div className="text-right">
                <p className="mb-1 text-xs text-muted-foreground">Result</p>
                <Badge className={getOutcomeBadgeClass(currentMatchup.outcomeTone)}>
                  {currentMatchup.outcomeText}
                </Badge>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            No published pairings yet. Check back once Round 1 is published.
          </Card>
        )}
      </section>

      {/* Tournament Notices */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <MegaphoneIcon className="size-5 text-primary" aria-hidden="true" />
          <h2 className="text-lg font-semibold">Tournament Notices</h2>
        </div>

        {notices.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            No organizer notices posted yet.
          </Card>
        ) : (
          <div className="space-y-3">
            {notices.map((notice) => (
              <Card key={notice.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">{notice.title}</h3>
                  <time
                    dateTime={notice.created_at}
                    suppressHydrationWarning
                    className="text-xs text-muted-foreground"
                  >
                    {formatNoticeTimestamp(notice.created_at)}
                  </time>
                </div>
                <MarkdownContent
                  markdown={notice.body}
                  className="mt-1.5 text-muted-foreground"
                />
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Full Game History */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Game History</h2>

        {gameHistory.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            No games played yet.
          </Card>
        ) : (
          <Card className="p-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Round</TableHead>
                  <TableHead>Board</TableHead>
                  <TableHead>Color</TableHead>
                  <TableHead>Opponent</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {gameHistory.map((game) => (
                  <TableRow key={game.id}>
                    <TableCell className="font-bold">R{game.roundNumber}</TableCell>
                    <TableCell>#{game.board}</TableCell>
                    <TableCell>
                      {game.color === 'bye' ? (
                        '-'
                      ) : (
                        <ColorChip color={game.color} />
                      )}
                    </TableCell>
                    <TableCell>
                      {game.color === 'bye' ? (
                        <Badge variant="secondary">BYE</Badge>
                      ) : game.opponentName ? (
                        publicHomepageEnabled && game.opponentId ? (
                          <Link
                            href={`/t/${tournament.slug}/players/${game.opponentId}`}
                            className="font-medium hover:underline"
                          >
                            {game.opponentName}
                            {game.opponentRating ? ` (${game.opponentRating})` : ''}
                          </Link>
                        ) : (
                          <span className="font-medium">
                            {game.opponentName}
                            {game.opponentRating ? ` (${game.opponentRating})` : ''}
                          </span>
                        )
                      ) : (
                        'Unknown'
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={getOutcomeBadgeClass(game.outcomeTone)}>
                        {game.outcomeText}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-bold">
                      {game.points === null ? '-' : game.points}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>
    </div>
  );
}
