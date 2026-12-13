'use client';

import { useState } from 'react';
import { SearchIcon } from 'lucide-react';
import type { GameResult, PendingResultReport } from '@/types/database';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { submitPlayerResultReportAction } from '@/lib/actions/rounds';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { ColorChip } from './ColorChip';

export interface PublicBoardItem {
  id: string;
  board: number;
  whiteId: string | null;
  blackId: string | null;
  result: GameResult;
  whiteName: string;
  whiteRating?: number | null;
  whiteClub?: string | null;
  blackClub?: string | null;
  blackName?: string | null;
  blackRating?: number | null;
}

export interface PublicRoundItem {
  number: number;
  status: string;
  games: PublicBoardItem[];
}

interface PublicPairingsProps {
  rounds: PublicRoundItem[];
  currentRound: number;
  limit?: number;
  hideRoundTabs?: boolean;
  tournamentId?: string;
  pendingReports?: Record<string, PendingResultReport>;
  /** Games shown with Black on the left, so a team keeps its side of the match. */
  flipped?: Set<string>;
}

const MIRRORED: Partial<Record<GameResult, GameResult>> = {
  white_win: 'black_win',
  black_win: 'white_win',
  white_forfeit_win: 'black_forfeit_win',
  black_forfeit_win: 'white_forfeit_win',
};

export function formatResultBadge(result: GameResult, isBye: boolean) {
  if (isBye) return <Badge variant="secondary" className="tabular-nums">1 - 0 (BYE)</Badge>;
  switch (result) {
    case 'white_win':
    case 'black_forfeit_win':
      return <Badge className="tabular-nums">1 - 0</Badge>;
    case 'black_win':
    case 'white_forfeit_win':
      return <Badge className="tabular-nums">0 - 1</Badge>;
    case 'draw':
      return <Badge variant="secondary" className="tabular-nums">½ - ½</Badge>;
    case 'double_forfeit':
      return <Badge variant="destructive" className="tabular-nums">0F - 0F</Badge>;
    default:
      return <Badge variant="outline">Pending</Badge>;
  }
}

function PlayerSide({
  color,
  name,
  rating,
  club,
  alignRight,
}: {
  club?: string | null;
  color: 'white' | 'black';
  name: string;
  rating?: number | null;
  alignRight?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2',
        alignRight && 'md:flex-row-reverse md:text-right'
      )}
    >
      <ColorChip color={color} showLabel={false} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{name}</p>
        {rating || club ? (
          <p className="truncate text-xs tabular-nums text-muted-foreground">
            {[rating, club].filter(Boolean).join(' · ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function PublicPairings({
  rounds,
  currentRound,
  limit,
  hideRoundTabs = false,
  tournamentId,
  pendingReports,
  flipped,
}: PublicPairingsProps) {
  const [selectedRound, setSelectedRound] = useState<string>(
    String(currentRound || (rounds.length > 0 ? rounds[rounds.length - 1].number : 1))
  );
  const [localReports, setLocalReports] = useState<Record<string, PendingResultReport>>(
    pendingReports || {}
  );
  const [submittingGameId, setSubmittingGameId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const handleReport = async (gameId: string, result: 'white_win' | 'draw' | 'black_win') => {
    if (!tournamentId) return;
    setSubmittingGameId(gameId);
    try {
      await submitPlayerResultReportAction(tournamentId, gameId, result);
      setLocalReports((prev) => ({
        ...prev,
        [gameId]: { gameId, result, reportedAt: new Date().toISOString() },
      }));
      notify({
        title: 'Result Reported',
        message: 'Submitted to the arbiter for verification.',
        color: 'green',
      });
    } catch (err: any) {
      notify({ title: 'Could Not Report', message: err.message, color: 'red' });
    } finally {
      setSubmittingGameId(null);
    }
  };

  const activeRound = rounds.find((r) => r.number === Number(selectedRound));
  const rawGames = activeRound ? (limit ? activeRound.games.slice(0, limit) : activeRound.games) : [];
  const q = searchQuery.trim().toLowerCase();
  const games = q
    ? rawGames.filter(
        (g) =>
          g.whiteName.toLowerCase().includes(q) ||
          (g.blackName || '').toLowerCase().includes(q) ||
          String(g.board) === q
      )
    : rawGames;

  return (
    <div className="flex flex-col gap-3">
      {!hideRoundTabs && rounds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="overflow-x-auto">
            <Tabs value={selectedRound} onValueChange={(v) => v && setSelectedRound(String(v))}>
              <TabsList>
                {rounds.map((r) => (
                  <TabsTrigger key={r.number} value={String(r.number)} className="px-3 tabular-nums">
                    Round {r.number}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <div className="relative w-full sm:w-56">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find player or board..."
              aria-label="Filter pairings by player or board"
              className="h-9 pl-8 text-sm"
            />
          </div>
        </div>
      )}

      {!hideRoundTabs && activeRound && (
        <p className="text-xs tabular-nums text-muted-foreground">
          {activeRound.games.length} boards · {activeRound.games.filter((g) => g.result !== 'unplayed').length} finished
          {' · '}White {activeRound.games.filter((g) => g.result === 'white_win' || g.result === 'black_forfeit_win').length}
          {' · '}Draws {activeRound.games.filter((g) => g.result === 'draw').length}
          {' · '}Black {activeRound.games.filter((g) => g.result === 'black_win' || g.result === 'white_forfeit_win').length}
        </p>
      )}

      {!activeRound || games.length === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          No pairings published for this round yet.
        </div>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {games.map((game) => {
            const isBye = game.result === 'bye' || !game.blackId;
            const swap = flipped?.has(game.id) ?? false;
            // The result as read from the left-hand player.
            const shownResult = swap ? (MIRRORED[game.result] ?? game.result) : game.result;
            const white = { color: 'white' as const, name: game.whiteName, rating: game.whiteRating, club: game.whiteClub };
            const black = { color: 'black' as const, name: game.blackName || 'TBD', rating: game.blackRating, club: game.blackClub };
            const bye = (
              <div className={cn('text-xs font-medium text-muted-foreground', !swap && 'md:text-right')}>
                Full-point bye
              </div>
            );
            return (
              <div
                key={game.id}
                className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[56px_1fr_auto_1fr] md:items-center md:gap-4"
              >
                <div className="flex items-center justify-between md:justify-start">
                  <span className="inline-flex h-6 min-w-8 items-center justify-center rounded bg-muted px-1.5 text-xs font-semibold tabular-nums text-foreground">
                    B{game.board}
                  </span>
                  <div className="md:hidden">{formatResultBadge(shownResult, isBye)}</div>
                </div>

                {isBye && swap ? bye : <PlayerSide {...(swap ? black : white)} />}

                <div className="hidden md:flex md:justify-center">
                  {formatResultBadge(shownResult, isBye)}
                </div>

                {isBye && !swap ? bye : <PlayerSide {...(swap ? white : black)} alignRight />}

                {tournamentId && !isBye && game.result === 'unplayed' && activeRound.status === 'published' && (
                  <div className="col-span-full flex flex-wrap items-center justify-end gap-1.5 border-t pt-2 text-xs">
                    {localReports[game.id] ? (
                      <Badge variant="outline" className="text-amber-700 dark:text-amber-300">
                        Reported (awaiting arbiter)
                      </Badge>
                    ) : (
                      <>
                        <span className="mr-1 text-muted-foreground">Report:</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={submittingGameId === game.id}
                          onClick={() => handleReport(game.id, swap ? 'black_win' : 'white_win')}
                        >
                          1 - 0
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={submittingGameId === game.id}
                          onClick={() => handleReport(game.id, 'draw')}
                        >
                          ½ - ½
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={submittingGameId === game.id}
                          onClick={() => handleReport(game.id, swap ? 'white_win' : 'black_win')}
                        >
                          0 - 1
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
