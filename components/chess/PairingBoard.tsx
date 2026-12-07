'use client';

import { ArrowLeftRightIcon, CheckIcon, XIcon } from 'lucide-react';
import type { GameResult, PendingResultReport } from '@/types/database';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { ResultButtons } from './ResultButtons';
import { ColorChip } from './ColorChip';

export interface BoardGameItem {
  id: string;
  board: number;
  whiteId: string | null;
  blackId: string | null;
  result: GameResult;
  whitePlayer?: { name: string; rating: number | null; club: string | null } | null;
  blackPlayer?: { name: string; rating: number | null; club: string | null } | null;
}

interface PairingBoardProps {
  game: BoardGameItem;
  disabled?: boolean;
  onSetResult: (gameId: string, result: GameResult) => void;
  onFlipColors?: (gameId: string) => void;
  pendingReport?: PendingResultReport;
  onResolveReport?: (gameId: string, decision: 'approve' | 'dismiss') => void;
}

function PlayerRow({
  color,
  name,
  rating,
}: {
  color: 'white' | 'black';
  name: string;
  rating?: number | null;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-[70px] shrink-0">
        <ColorChip color={color} />
      </div>
      <p className="min-w-0 break-words text-sm font-semibold">
        {name}
        {rating ? (
          <span className="ml-1.5 text-xs font-normal tabular-nums text-muted-foreground">
            ({rating})
          </span>
        ) : null}
      </p>
    </div>
  );
}

export function PairingBoard({
  game,
  disabled,
  onSetResult,
  onFlipColors,
  pendingReport,
  onResolveReport,
}: PairingBoardProps) {
  const isBye =
    game.result === 'bye' ||
    game.result === 'half_point_bye' ||
    game.result === 'zero_point_bye' ||
    game.blackId === null;
  const isFinished = game.result !== 'unplayed';
  const reportLabel =
    pendingReport?.result === 'white_win'
      ? '1 - 0'
      : pendingReport?.result === 'black_win'
        ? '0 - 1'
        : pendingReport?.result === 'draw'
          ? '½ - ½'
          : null;

  return (
    <Card className={cn('flex-row flex-wrap items-center justify-between gap-4 p-3.5 sm:px-4', isFinished && 'bg-muted/40')}>
      <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isFinished ? 'secondary' : 'default'} className="tabular-nums">
            Board {game.board}
          </Badge>
          {!isBye && onFlipColors && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onFlipColors(game.id)}
              title="Flip White / Black colors"
              aria-label={`Flip colors on Board ${game.board}`}
              className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeftRightIcon className="mr-1 size-3" />
              Flip
            </Button>
          )}
          {!isFinished && pendingReport && reportLabel && onResolveReport && (
            <div className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs">
              <span className="font-medium text-amber-700 dark:text-amber-300">
                Reported: {reportLabel}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-5 text-emerald-600 hover:text-emerald-700"
                onClick={() => onResolveReport(game.id, 'approve')}
                title="Approve reported result"
                aria-label={`Approve reported result ${reportLabel} on Board ${game.board}`}
              >
                <CheckIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-5 text-rose-600 hover:text-rose-700"
                onClick={() => onResolveReport(game.id, 'dismiss')}
                title="Dismiss reported result"
                aria-label={`Dismiss reported result on Board ${game.board}`}
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          )}
        </div>
        <PlayerRow color="white" name={game.whitePlayer?.name || 'Unknown'} rating={game.whitePlayer?.rating} />
        {isBye ? (
          <Badge variant="outline">BYE</Badge>
        ) : (
          <PlayerRow color="black" name={game.blackPlayer?.name || 'Unknown'} rating={game.blackPlayer?.rating} />
        )}
      </div>
      <ResultButtons
        currentResult={game.result}
        isBye={isBye}
        disabled={disabled}
        onSetResult={(res) => onSetResult(game.id, res)}
      />
    </Card>
  );
}
