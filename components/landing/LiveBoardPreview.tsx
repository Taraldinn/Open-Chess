'use client';

import { useEffect, useMemo, useState } from 'react';
import { BorderBeam } from '@/components/ui/border-beam';
import { NumberTicker } from '@/components/ui/number-ticker';
import { ColorChip } from '@/components/chess/ColorChip';
import { cn } from '@/lib/utils';

type SampleResult = '1-0' | 'draw' | '0-1';

interface SampleBoard {
  board: number;
  white: { name: string; rating: number; basePts: number };
  black: { name: string; rating: number; basePts: number };
  defaultResult: SampleResult;
}

const SAMPLE_BOARDS: SampleBoard[] = [
  {
    board: 1,
    white: { name: 'A. Lindqvist', rating: 2248, basePts: 3.0 },
    black: { name: 'K. Okafor', rating: 2195, basePts: 3.0 },
    defaultResult: '1-0',
  },
  {
    board: 2,
    white: { name: 'M. Kovacs', rating: 2140, basePts: 2.5 },
    black: { name: 'S. Takahashi', rating: 2162, basePts: 2.5 },
    defaultResult: 'draw',
  },
  {
    board: 3,
    white: { name: 'R. Alvarez', rating: 2085, basePts: 2.0 },
    black: { name: 'D. Petrov', rating: 2040, basePts: 2.0 },
    defaultResult: '0-1',
  },
];

const RESULT_OPTIONS: { value: SampleResult; label: string }[] = [
  { value: '1-0', label: '1 - 0' },
  { value: 'draw', label: '½ - ½' },
  { value: '0-1', label: '0 - 1' },
];

export function LiveBoardPreview() {
  const [view, setView] = useState<'pairings' | 'standings'>('pairings');
  const [results, setResults] = useState<Record<number, SampleResult>>({
    1: '1-0',
    2: 'draw',
    3: '0-1',
  });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const standings = useMemo(() => {
    const rows = SAMPLE_BOARDS.flatMap((b) => {
      const res = results[b.board] ?? b.defaultResult;
      const wGain = res === '1-0' ? 1 : res === 'draw' ? 0.5 : 0;
      const bGain = res === '0-1' ? 1 : res === 'draw' ? 0.5 : 0;
      return [
        { name: b.white.name, rating: b.white.rating, score: b.white.basePts + wGain, lastColor: 'white' as const },
        { name: b.black.name, rating: b.black.rating, score: b.black.basePts + bGain, lastColor: 'black' as const },
      ];
    });
    return rows.sort((a, b) => b.score - a.score || b.rating - a.rating);
  }, [results]);

  return (
    <div className="relative overflow-hidden rounded-xl border bg-card shadow-sm">
      {mounted && (
        <BorderBeam
          size={120}
          duration={8}
          borderWidth={1.5}
          colorFrom="#10b981"
          colorTo="#0ea5e9"
        />
      )}

      {/* Sheet Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-primary">Sample tournament</span>
            <span className="text-xs text-muted-foreground">· Swiss Dutch</span>
          </div>
          <p className="truncate text-sm font-semibold">Autumn Club Open — Round 4 of 5</p>
        </div>

        <div className="inline-flex rounded-lg border bg-background p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setView('pairings')}
            className={cn(
              'rounded-md px-2.5 py-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              view === 'pairings'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Pairings
          </button>
          <button
            type="button"
            onClick={() => setView('standings')}
            className={cn(
              'rounded-md px-2.5 py-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              view === 'standings'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Standings
          </button>
        </div>
      </div>

      {/* Compact Metrics Bar */}
      <div className="grid grid-cols-3 divide-x border-b bg-card text-left">
        <div className="px-4 py-2.5">
          <div className="text-base font-bold tabular-nums">
            <NumberTicker value={24} startValue={18} />
          </div>
          <div className="text-[11px] text-muted-foreground">Players active</div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-base font-bold tabular-nums">
            <NumberTicker value={12} startValue={9} /> / 12
          </div>
          <div className="text-[11px] text-muted-foreground">Boards scored</div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-base font-bold tabular-nums">
            {standings[0].score.toFixed(1)}
          </div>
          <div className="text-[11px] text-muted-foreground">Leading score</div>
        </div>
      </div>

      {/* Interactive Sheet Body */}
      {view === 'pairings' ? (
        <div className="divide-y">
          {SAMPLE_BOARDS.map((b) => {
            const current = results[b.board] ?? b.defaultResult;
            return (
              <div
                key={b.board}
                className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="inline-flex h-5 min-w-7 items-center justify-center rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-foreground">
                      B{b.board}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {b.white.basePts.toFixed(1)} vs {b.black.basePts.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="flex items-center gap-2">
                      <ColorChip color="white" showLabel={false} />
                      <span className="truncate font-medium">{b.white.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{b.white.rating}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ColorChip color="black" showLabel={false} />
                      <span className="truncate font-medium">{b.black.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{b.black.rating}</span>
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 self-start sm:self-center"
                  role="group"
                  aria-label={`Board ${b.board} sample result`}
                >
                  {RESULT_OPTIONS.map((opt) => {
                    const active = current === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setResults((prev) => ({ ...prev, [b.board]: opt.value }))}
                        aria-pressed={active}
                        className={cn(
                          'h-7 rounded-md border px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/30 text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-2 py-2 font-medium">Player</th>
                <th className="px-2 py-2 text-right font-medium">Rating</th>
                <th className="px-4 py-2 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {standings.map((row, idx) => (
                <tr key={row.name} className={idx === 0 ? 'bg-primary/5' : undefined}>
                  <td className="px-4 py-2 font-semibold tabular-nums">{idx + 1}</td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <ColorChip color={row.lastColor} showLabel={false} />
                      <span className="font-medium">{row.name}</span>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right text-xs text-muted-foreground tabular-nums">
                    {row.rating}
                  </td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{row.score.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t bg-muted/25 px-4 py-2 text-xs text-muted-foreground">
        Interactive sample sheet — click any result to see standings recalculate.
      </div>
    </div>
  );
}
