'use client';

import { MoreVerticalIcon, RotateCcwIcon } from 'lucide-react';
import type { GameResult } from '@/types/database';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ResultButtonsProps {
  currentResult: GameResult;
  isBye?: boolean;
  disabled?: boolean;
  onSetResult: (result: GameResult) => void;
}

export function ResultButtons({ currentResult, isBye, disabled, onSetResult }: ResultButtonsProps) {
  if (isBye) {
    const byeLabel =
      currentResult === 'half_point_bye'
        ? '½ - 0 (HPB)'
        : currentResult === 'zero_point_bye'
          ? '0 - 0 (ZPB)'
          : '1 - 0 (BYE)';

    return (
      <div className="flex items-center gap-1.5">
        <Badge variant="secondary">{byeLabel}</Badge>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" disabled={disabled} aria-label="Bye type" />}
          >
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Bye points</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => onSetResult('bye')}>
                Full-point bye (1 - 0)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onSetResult('half_point_bye')}>
                Half-point bye (½ - 0)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onSetResult('zero_point_bye')}>
                Zero-point bye (0 - 0)
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  const isWhiteWin = currentResult === 'white_win' || currentResult === 'black_forfeit_win';
  const isDraw = currentResult === 'draw';
  const isBlackWin = currentResult === 'black_win' || currentResult === 'white_forfeit_win';
  const hasResult = currentResult !== 'unplayed';

  const handleClick = (res: GameResult) => {
    // If clicking the already selected result, toggle it back to unplayed (quick undo)
    if (currentResult === res) {
      onSetResult('unplayed');
    } else {
      onSetResult(res);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant={isWhiteWin ? 'default' : 'outline'}
        disabled={disabled}
        onClick={() => handleClick('white_win')}
        className="h-10 min-w-14 font-semibold tabular-nums sm:h-8 sm:min-w-0"
        title={isWhiteWin ? 'Click to undo (reset to unplayed)' : '1 - 0 (White win)'}
      >
        1 - 0
      </Button>
      <Button
        variant={isDraw ? 'default' : 'outline'}
        disabled={disabled}
        onClick={() => handleClick('draw')}
        className="h-10 min-w-14 font-semibold tabular-nums sm:h-8 sm:min-w-0"
        title={isDraw ? 'Click to undo (reset to unplayed)' : '½ - ½ (Draw)'}
      >
        ½ - ½
      </Button>
      <Button
        variant={isBlackWin ? 'default' : 'outline'}
        disabled={disabled}
        onClick={() => handleClick('black_win')}
        className="h-10 min-w-14 font-semibold tabular-nums sm:h-8 sm:min-w-0"
        title={isBlackWin ? 'Click to undo (reset to unplayed)' : '0 - 1 (Black win)'}
      >
        0 - 1
      </Button>

      {hasResult && (
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled}
          onClick={() => onSetResult('unplayed')}
          title="Undo result (reset to unplayed)"
          className="text-muted-foreground hover:text-foreground"
        >
          <RotateCcwIcon className="size-4" />
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon" disabled={disabled} aria-label="More results" />}
        >
          <MoreVerticalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Forfeits &amp; special</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onSetResult('black_forfeit_win')}>
              White forfeit win (1F - 0)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSetResult('white_forfeit_win')}>
              Black forfeit win (0 - 1F)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onSetResult('double_forfeit')}>
              Double forfeit (0F - 0F)
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onSetResult('unplayed')}>
            <RotateCcwIcon className="size-3.5 mr-2" />
            Reset to unplayed
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
