'use client';

import Link from 'next/link';
import type { StandingRow } from '@/lib/formats/types';
import { Badge } from '@/components/ui/badge';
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
}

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

export function StandingsTable({ standings, tournamentSlug }: StandingsTableProps) {
  if (standings.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No standings data available yet.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-16">Rank</TableHead>
          <TableHead>Player</TableHead>
          <TableHead className="tabular-nums">Rating</TableHead>
          <TableHead className="tabular-nums">Score</TableHead>
          <TableHead className="tabular-nums">W-D-L</TableHead>
          <TableHead className="tabular-nums">Buchholz</TableHead>
          <TableHead className="tabular-nums">S-B</TableHead>
          <TableHead>Colors</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {standings.map((row) => (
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
            <TableCell className="tabular-nums">{row.rating || '-'}</TableCell>
            <TableCell className="font-bold tabular-nums">{row.score}</TableCell>
            <TableCell className="tabular-nums">
              {row.wins}-{row.draws}-{row.losses}
            </TableCell>
            <TableCell className="tabular-nums">{row.tiebreaks?.buchholz?.toFixed(1) ?? '-'}</TableCell>
            <TableCell className="tabular-nums">
              {row.tiebreaks?.sonneborn_berger?.toFixed(2) ?? '-'}
            </TableCell>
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
  );
}
