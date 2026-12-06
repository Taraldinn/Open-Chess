'use client';

import { useState } from 'react';
import type { GameResult } from '@/types/database';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
}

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
  alignRight,
}: {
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
        {rating ? (
          <p className="text-xs tabular-nums text-muted-foreground">{rating}</p>
        ) : null}
      </div>
    </div>
  );
}

export function PublicPairings({ rounds, currentRound, limit, hideRoundTabs }: PublicPairingsProps) {
  const [selectedRound, setSelectedRound] = useState<string>(
    String(currentRound || (rounds.length > 0 ? rounds[rounds.length - 1].number : 1))
  );

  const activeRound = rounds.find((r) => r.number === Number(selectedRound));
  const games = activeRound ? (limit ? activeRound.games.slice(0, limit) : activeRound.games) : [];

  return (
    <div className="flex flex-col gap-3">
      {!hideRoundTabs && rounds.length > 0 && (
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
      )}

      {!activeRound || games.length === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          No pairings published for this round yet.
        </div>
      ) : (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {games.map((game) => {
            const isBye = game.result === 'bye' || !game.blackId;
            return (
              <div
                key={game.id}
                className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[56px_1fr_auto_1fr] md:items-center md:gap-4"
              >
                <div className="flex items-center justify-between md:justify-start">
                  <span className="inline-flex h-6 min-w-8 items-center justify-center rounded bg-muted px-1.5 text-xs font-semibold tabular-nums text-foreground">
                    B{game.board}
                  </span>
                  <div className="md:hidden">{formatResultBadge(game.result, isBye)}</div>
                </div>

                <PlayerSide color="white" name={game.whiteName} rating={game.whiteRating} />

                <div className="hidden md:flex md:justify-center">
                  {formatResultBadge(game.result, isBye)}
                </div>

                {isBye ? (
                  <div className="text-xs font-medium text-muted-foreground md:text-right">
                    Full-point bye
                  </div>
                ) : (
                  <PlayerSide
                    color="black"
                    name={game.blackName || 'TBD'}
                    rating={game.blackRating}
                    alignRight
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
