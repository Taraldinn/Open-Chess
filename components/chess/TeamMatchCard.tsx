'use client';

import { useState } from 'react';
import { ArrowLeftRightIcon, ChevronDownIcon, MoreVerticalIcon, RotateCcwIcon } from 'lucide-react';
import type { GameResult } from '@/types/database';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { BoardGameItem } from './PairingBoard';

/** A board as seen from the match: the left player is always from team A. */
interface MatchBoard {
  game: BoardGameItem;
  leftName: string | null;
  rightName: string | null;
  leftIsWhite: boolean;
  /** Set when the other team had nobody for this board: the side that scores. */
  walkover?: 'left' | 'right';
}

export interface TeamMatch {
  key: string;
  teamA: string;
  teamB: string | null; // null: team A has a bye
  boards: MatchBoard[];
}

type Side = 'left' | 'right' | 'draw' | 'none';

/** Points the white player scores, or null when the board is not decided. */
function whitePoints(result: GameResult): number | null {
  switch (result) {
    case 'white_win':
    case 'black_forfeit_win': // Black forfeited: White scores
      return 1;
    case 'black_win':
    case 'white_forfeit_win': // White forfeited: Black scores
    case 'double_forfeit':
      return 0;
    case 'draw':
      return 0.5;
    default:
      return null;
  }
}

function byePoints(result: GameResult): number | null {
  if (result === 'bye') return 1;
  if (result === 'half_point_bye') return 0.5;
  if (result === 'zero_point_bye') return 0;
  return null;
}

function fmt(n: number): string {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}

/** Groups a round's boards into team matches, using each player's team. */
export function groupTeamMatches(games: BoardGameItem[], teamOf: (playerId: string) => string | undefined): TeamMatch[] {
  const byKey = new Map<string, TeamMatch>();
  const sorted = [...games].sort((a, b) => a.board - b.board);

  // Pair the teams first, so a board with no opponent can join its team's match.
  const unopposed: BoardGameItem[] = [];

  for (const game of sorted) {
    const whiteTeam = game.whiteId ? teamOf(game.whiteId) : undefined;
    const blackTeam = game.blackId ? teamOf(game.blackId) : undefined;
    const whiteName = game.whitePlayer?.name || 'Unknown';
    const blackName = game.blackPlayer?.name || 'Unknown';

    if (!game.blackId || !blackTeam) {
      unopposed.push(game);
      continue;
    }
    if (!whiteTeam) continue;

    const key = [whiteTeam, blackTeam].sort().join('|');
    // Team A is the team holding White on the lowest board.
    const match = byKey.get(key) ?? { key, teamA: whiteTeam, teamB: blackTeam, boards: [] };
    const leftIsWhite = whiteTeam === match.teamA;
    match.boards.push({
      game,
      leftName: leftIsWhite ? whiteName : blackName,
      rightName: leftIsWhite ? blackName : whiteName,
      leftIsWhite,
    });
    byKey.set(key, match);
  }

  for (const game of unopposed) {
    const team = (game.whiteId ? teamOf(game.whiteId) : undefined) ?? 'unknown';
    const name = game.whitePlayer?.name || 'Unknown';
    const paired = Array.from(byKey.values()).find((m) => m.teamB && (m.teamA === team || m.teamB === team));
    if (paired) {
      const isLeft = paired.teamA === team;
      paired.boards.push({
        game,
        leftName: isLeft ? name : null,
        rightName: isLeft ? null : name,
        leftIsWhite: isLeft,
        walkover: isLeft ? 'left' : 'right',
      });
      continue;
    }
    // The whole team sits out this round.
    const key = `bye:${team}`;
    const match = byKey.get(key) ?? { key, teamA: team, teamB: null, boards: [] };
    match.boards.push({ game, leftName: name, rightName: null, leftIsWhite: true });
    byKey.set(key, match);
  }

  return Array.from(byKey.values());
}

function boardSide(board: MatchBoard): Side {
  if (board.walkover) return board.walkover;
  const w = whitePoints(board.game.result);
  if (w === null) return 'none';
  if (w === 0.5) return 'draw';
  if (board.game.result === 'double_forfeit') return 'none';
  const whiteWon = w === 1;
  return whiteWon === board.leftIsWhite ? 'left' : 'right';
}

export function matchScore(match: TeamMatch) {
  let left = 0;
  let right = 0;
  let decided = 0;
  for (const b of match.boards) {
    if (b.walkover || !b.rightName) {
      const p = byePoints(b.game.result);
      if (p !== null) {
        if (b.walkover === 'right') right += p;
        else left += p;
        decided += 1;
      }
      continue;
    }
    const w = whitePoints(b.game.result);
    if (w === null) continue;
    decided += 1;
    const leftPts = b.leftIsWhite ? w : b.game.result === 'double_forfeit' ? 0 : 1 - w;
    const rightPts = b.game.result === 'double_forfeit' ? 0 : 1 - leftPts;
    left += leftPts;
    right += rightPts;
  }
  return { left, right, decided };
}

/** Color marker beside a name: a white or black square. */
function ColorDot({ white }: { white: boolean }) {
  return (
    <span
      aria-label={white ? 'White' : 'Black'}
      title={white ? 'White' : 'Black'}
      className={cn(
        'inline-block size-3 shrink-0 rounded-sm border',
        white ? 'border-foreground/40 bg-white' : 'border-foreground/60 bg-neutral-900'
      )}
    />
  );
}

interface CardProps {
  match: TeamMatch;
  /** Row number in the draw table. */
  index?: number;
  teamName: (id: string) => string;
  disabled?: boolean;
  /** Draw view: show pairings and results without entry controls. */
  readOnly?: boolean;
  onSetResult: (gameId: string, result: GameResult) => void;
  onFlipColors?: (gameId: string) => void;
}

const RESULT_TEXT: Partial<Record<GameResult, string>> = {
  white_win: '1–0',
  black_win: '0–1',
  draw: '½–½',
  black_forfeit_win: '1–0 F',
  white_forfeit_win: '0–1 F',
  double_forfeit: '0–0 F',
};

export function TeamMatchCard({ match, index, teamName, disabled, readOnly, onSetResult, onFlipColors }: CardProps) {
  const { left, right, decided } = matchScore(match);
  const total = match.boards.length;
  const played = decided - match.boards.filter((b) => b.walkover).length;
  const status = played === 0 && decided < total ? 'Not started' : decided < total ? 'In progress' : 'Final';
  const leftWins = status === 'Final' && left > right;
  const rightWins = status === 'Final' && right > left;
  // Finished matches start folded so the open ones stand out.
  const [open, setOpen] = useState(readOnly || status !== 'Final');

  if (!match.teamB) {
    return (
      <Card className="gap-0 p-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="font-semibold">{teamName(match.teamA)}</span>
          <Badge variant="secondary">Bye</Badge>
        </div>
      </Card>
    );
  }

  // Result buttons speak in left/right terms; translate to White/Black for storage.
  const set = (b: MatchBoard, side: 'left' | 'right' | 'draw', forfeit = false) => {
    let result: GameResult;
    if (side === 'draw') result = 'draw';
    else {
      const whiteWins = (side === 'left') === b.leftIsWhite;
      result = forfeit
        ? whiteWins
          ? 'black_forfeit_win'
          : 'white_forfeit_win'
        : whiteWins
          ? 'white_win'
          : 'black_win';
    }
    // Clicking the selected result again clears it.
    onSetResult(b.game.id, b.game.result === result ? 'unplayed' : result);
  };

  return (
    <Card className="gap-0 overflow-hidden p-0">
      {/* Draw table row: #, team A, score, team B, status. Click to show boards. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto_minmax(0,1fr)_1rem] items-center gap-2 px-3 py-3 text-left text-sm hover:bg-muted/40 sm:grid-cols-[2rem_1fr_auto_1fr_9rem_1.5rem] sm:gap-3 sm:px-4 sm:text-base"
      >
        <span className="text-xs tabular-nums text-muted-foreground">{index ?? ''}</span>
        <span className={cn('break-words text-right font-semibold leading-tight sm:truncate', leftWins && 'text-primary')}>
          {teamName(match.teamA)}
        </span>
        <span className="min-w-14 rounded-md bg-muted px-2 py-0.5 text-center font-bold tabular-nums sm:min-w-16">
          {decided === 0 ? 'vs' : `${fmt(left)} – ${fmt(right)}`}
        </span>
        <span className={cn('break-words font-semibold leading-tight sm:truncate', rightWins && 'text-primary')}>
          {teamName(match.teamB)}
        </span>
        <Badge
          variant={status === 'Final' ? 'default' : status === 'In progress' ? 'secondary' : 'outline'}
          className="hidden justify-self-end text-[11px] sm:inline-flex"
        >
          {status} · {decided}/{total}
        </Badge>
        <ChevronDownIcon
          className={cn('size-4 justify-self-end text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>

      {/* One row per board: left player, result, right player */}
      {open && (
      <ul className="divide-y border-t">
        {match.boards.map((b) => {
          const side = boardSide(b);
          const g = b.game;
          return (
            <li
              key={g.id}
              className={cn(
                'grid grid-cols-[2.5rem_1fr] items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:grid-cols-[2.5rem_1fr_auto_1fr]',
                side !== 'none' && 'bg-muted/20'
              )}
            >
              <span className="text-xs font-medium tabular-nums text-muted-foreground">B{g.board}</span>

              <span
                className={cn(
                  'flex min-w-0 items-center gap-2 sm:justify-end',
                  side === 'left' && 'font-semibold',
                  side === 'right' && 'text-muted-foreground'
                )}
              >
                {b.leftName && <ColorDot white={b.leftIsWhite} />}
                <span className="truncate sm:order-first">{b.leftName ?? 'No player'}</span>
              </span>

              {b.walkover ? (
                <span className="col-span-2 text-center text-xs text-muted-foreground sm:col-span-1 sm:w-48">
                  Bye point
                </span>
              ) : readOnly ? (
                <span className="col-span-2 text-center text-sm tabular-nums text-muted-foreground sm:col-span-1 sm:w-48">
                  {(() => {
                    const w = RESULT_TEXT[g.result];
                    if (!w) return 'vs';
                    // Show from the left player's side.
                    if (b.leftIsWhite) return w;
                    const forfeit = w.endsWith(' F');
                    const flipped = w.replace(' F', '').split('–').reverse().join('–');
                    return forfeit ? `${flipped} F` : flipped;
                  })()}
                </span>
              ) : (
              <div className="col-span-2 flex items-center justify-center gap-1 sm:col-span-1">
                <Button
                  size="sm"
                  variant={side === 'left' ? 'default' : 'outline'}
                  disabled={disabled}
                  onClick={() => set(b, 'left')}
                  className="h-8 w-11 tabular-nums"
                  title={`${b.leftName} wins`}
                >
                  1–0
                </Button>
                <Button
                  size="sm"
                  variant={side === 'draw' ? 'default' : 'outline'}
                  disabled={disabled}
                  onClick={() => set(b, 'draw')}
                  className="h-8 w-11 tabular-nums"
                  title="Draw"
                >
                  ½
                </Button>
                <Button
                  size="sm"
                  variant={side === 'right' ? 'default' : 'outline'}
                  disabled={disabled}
                  onClick={() => set(b, 'right')}
                  className="h-8 w-11 tabular-nums"
                  title={`${b.rightName} wins`}
                >
                  0–1
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={disabled}
                        aria-label={`More options for board ${g.board}`}
                      />
                    }
                  >
                    <MoreVerticalIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Board {g.board}</DropdownMenuLabel>
                      <DropdownMenuItem onClick={() => set(b, 'left', true)}>
                        {b.leftName} wins by forfeit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => set(b, 'right', true)}>
                        {b.rightName} wins by forfeit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onSetResult(g.id, 'double_forfeit')}>
                        Double forfeit
                      </DropdownMenuItem>
                      {onFlipColors && (
                        <DropdownMenuItem onClick={() => onFlipColors(g.id)}>
                          <ArrowLeftRightIcon /> Swap colors
                        </DropdownMenuItem>
                      )}
                      {g.result !== 'unplayed' && (
                        <DropdownMenuItem onClick={() => onSetResult(g.id, 'unplayed')}>
                          <RotateCcwIcon /> Clear result
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              )}

              <span
                className={cn(
                  'col-start-2 flex min-w-0 items-center gap-2 sm:col-start-auto',
                  side === 'right' && 'font-semibold',
                  side === 'left' && 'text-muted-foreground'
                )}
              >
                {b.rightName && <ColorDot white={!b.leftIsWhite} />}
                <span className="truncate">{b.rightName ?? 'No player'}</span>
              </span>
            </li>
          );
        })}
      </ul>
      )}
    </Card>
  );
}
