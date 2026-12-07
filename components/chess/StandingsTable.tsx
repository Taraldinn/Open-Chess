'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SearchIcon } from 'lucide-react';
import type { StandingRow } from '@/lib/formats/types';
import type { TieBreakType } from '@/types/database';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ColorChip } from './ColorChip';

interface StandingsTableProps {
  standings: StandingRow[];
  tournamentSlug: string;
  tieBreaks?: TieBreakType[];
}

const TIEBREAK_META: Record<TieBreakType, { label: string; decimals: number }> = {
  buchholz: { label: 'Buchholz', decimals: 1 },
  buchholz_cut1: { label: 'BH-C1', decimals: 1 },
  buchholz_cut2: { label: 'BH-C2', decimals: 1 },
  median_buchholz: { label: 'BH-M', decimals: 1 },
  sonneborn_berger: { label: 'S-B', decimals: 2 },
  wins: { label: 'Wins', decimals: 0 },
  direct_encounter: { label: 'DE', decimals: 1 },
  progressive: { label: 'Prog', decimals: 1 },
  koya: { label: 'Koya', decimals: 1 },
  games_with_black: { label: 'Black', decimals: 0 },
  aroc: { label: 'AROC', decimals: 0 },
  aroc_cut1: { label: 'AROC-1', decimals: 0 },
  performance_rating: { label: 'TPR', decimals: 0 },
};

function RankCell({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex size-6 items-center justify-center rounded bg-primary text-xs font-bold tabular-nums text-primary-foreground">
        1
      </span>
    );
  }
  return <span className="font-semibold tabular-nums text-muted-foreground">#{rank}</span>;
}

export function StandingsTable({ standings, tournamentSlug, tieBreaks }: StandingsTableProps) {
  const [searchQuery, setSearchQuery] = useState('');

  if (standings.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No standings data available yet.</p>;
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredStandings = q
    ? standings.filter(
        (row) =>
          row.playerName.toLowerCase().includes(q) ||
          (row.club || '').toLowerCase().includes(q)
      )
    : standings;

  const activeTieBreaks: TieBreakType[] =
    tieBreaks && tieBreaks.length > 0 ? tieBreaks : ['buchholz', 'sonneborn_berger'];

  return (
    <div className="flex flex-col">
      {standings.length > 6 && (
        <div className="flex justify-end border-b px-4 py-2.5">
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find player or club..."
              aria-label="Filter standings by player or club"
              className="h-8 pl-8 text-sm"
            />
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Rank</TableHead>
              <TableHead>Player</TableHead>
              <TableHead className="tabular-nums">Rating</TableHead>
              <TableHead className="tabular-nums">Score</TableHead>
              <TableHead className="tabular-nums">W-D-L</TableHead>
              {activeTieBreaks.map((tb) => (
                <TableHead key={tb} className="tabular-nums">
                  {TIEBREAK_META[tb]?.label ?? tb}
                </TableHead>
              ))}
              <TableHead>Colors</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredStandings.map((row) => (
            <TableRow key={row.playerId}>
              <TableCell>
                <RankCell rank={row.rank} />
              </TableCell>
              <TableCell>
                <Link
                  href={`/t/${tournamentSlug}/players/${row.playerId}`}
                  className="font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {row.playerName}
                </Link>
                {row.club && <p className="text-xs text-muted-foreground">{row.club}</p>}
              </TableCell>
              <TableCell className="tabular-nums">
                <span>{row.rating || '-'}</span>
                {row.ratingDelta !== null && row.ratingDelta !== undefined && row.ratingDelta !== 0 && (
                  <span
                    className={`ml-1.5 text-xs font-medium ${
                      row.ratingDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {row.ratingDelta > 0 ? `+${row.ratingDelta.toFixed(1)}` : row.ratingDelta.toFixed(1)}
                  </span>
                )}
              </TableCell>
              <TableCell className="font-bold tabular-nums">{row.score}</TableCell>
              <TableCell className="tabular-nums">
                {row.wins}-{row.draws}-{row.losses}
              </TableCell>
              {activeTieBreaks.map((tb) => {
                const val = row.tiebreaks?.[tb];
                const decimals = TIEBREAK_META[tb]?.decimals ?? 1;
                return (
                  <TableCell key={tb} className="tabular-nums">
                    {val !== undefined ? val.toFixed(decimals) : '-'}
                  </TableCell>
                );
              })}
              <TableCell>
                <div className="flex gap-1">
                  {row.colorHistory.map((col, idx) => (
                    <ColorChip key={idx} color={col === 'W' ? 'white' : 'black'} showLabel={false} />
                  ))}
                </div>
              </TableCell>
            </TableRow>
          ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
