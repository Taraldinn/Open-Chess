'use client';

import { Fragment, useState } from 'react';
import { ChevronDownIcon, TrophyIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import type { TeamRoundResult } from '@/lib/teamRoundResults';
import { cn } from '@/lib/utils';
import { formatTieBreak, TIEBREAK_META } from '@/lib/tiebreaks/labels';
import type { TieBreakType } from '@/types/database';
import { affiliationLabel, type PublicTeam } from './PublicTeamMatches';
import { ResultChip, type Outcome } from './ResultChip';

export type TeamRoundCell = TeamRoundResult;

interface Props {
  standings: TeamStandingRow[];
  teams: PublicTeam[];
  rounds: number[];
  /** round number -> team id -> that team's match */
  results: Record<number, Record<string, TeamRoundCell>>;
}

function outcomeOf(m: TeamRoundCell): Outcome {
  if (!m.opponentId) return 'bye';
  if (!m.decided || m.pending > 0) return 'live';
  if (m.own === m.other) return 'draw';
  return m.own > m.other ? 'won' : 'lost';
}

type SortKey = 'rank' | 'team' | 'matchWins' | 'matchPoints' | 'gamePoints' | 'teamBuchholz';

const points = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n));
const score = (m: TeamRoundCell) => (m.decided ? `${points(m.own)} – ${points(m.other)}` : 'vs');

export function PublicTeamStandings({ standings, teams, rounds, results }: Props) {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  // "Wins" and Buchholz already have their own columns.
  const extra = (Object.keys(standings[0]?.tiebreaks ?? {}) as TieBreakType[]).filter((k) => k !== 'wins' && k !== 'buchholz');
  const played = rounds.filter((r) => Object.keys(results[r] ?? {}).length > 0);
  const [open, setOpen] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const shownRound = round ?? played[played.length - 1];
  const [find, setFind] = useState('');
  const [sort, setSort] = useState<SortKey>('rank');

  if (standings.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">No standings yet.</p>;
  }

  const head = (label: string, key: SortKey, className?: string) => (
    <th
      aria-sort={sort === key ? (key === 'rank' || key === 'team' ? 'ascending' : 'descending') : undefined}
      className={cn('whitespace-nowrap px-2 py-2 font-medium sm:px-3', className)}
    >
      <button type="button" onClick={() => setSort(key)} className={cn(sort === key && 'text-foreground underline underline-offset-4')}>
        {label}
      </button>
    </th>
  );

  const name = (id: string) => {
    const t = teamById.get(id);
    return t ? `${t.flag ? `${t.flag} ` : ''}${t.name}` : 'Unknown team';
  };

  // Teams level on everything share a rank, shown as "2=".
  const level = (a: TeamStandingRow, b: TeamStandingRow) =>
    a.matchPoints === b.matchPoints && a.gamePoints === b.gamePoints && a.teamBuchholz === b.teamBuchholz;
  const rankLabel = (row: TeamStandingRow) => {
    const tied = standings.filter((other) => level(other, row));
    return tied.length > 1 ? `${tied[0].rank}=` : String(row.rank);
  };
  const q = find.trim().toLowerCase();
  const rows = standings
    .filter((row) => {
      const t = teamById.get(row.teamId);
      return !q || [row.teamName, t?.club, t?.institute].some((w) => w?.toLowerCase().includes(q));
    })
    .sort((a, b) =>
      sort === 'team'
        ? a.teamName.localeCompare(b.teamName)
        : sort === 'rank'
          ? a.rank - b.rank
          : b[sort] - a[sort] || a.rank - b.rank
    );

  // Each match once, the winner written first.
  const seen = new Set<string>();
  const matches = Object.entries(results[shownRound] ?? {}).flatMap(([teamId, m]): { first: string; second: string | null; m: TeamRoundCell }[] => {
    if (seen.has(teamId)) return [];
    seen.add(teamId);
    if (!m.opponentId) return [{ first: teamId, second: null, m }];
    seen.add(m.opponentId);
    const other = results[shownRound][m.opponentId];
    return other && other.own > m.own
      ? [{ first: m.opponentId, second: teamId, m: other }]
      : [{ first: teamId, second: m.opponentId, m }];
  });

  return (
    <div className="flex flex-col">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b px-4 py-2.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ResultChip outcome="won" /> won the match (2 match pts)
        </span>
        <span className="flex items-center gap-1.5">
          <ResultChip outcome="draw" /> draw (1)
        </span>
        <span className="flex items-center gap-1.5">
          <ResultChip outcome="lost" /> lost (0)
        </span>
        <span>Tap a team to see who they played.</span>
      </p>
      <div className="border-b px-4 py-2.5">
        <Input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Find in table"
          aria-label="Find a team, club or institute"
          className="h-9 sm:max-w-xs"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              {head('#', 'rank')}
              {head('Team', 'team')}
              {head('Wins', 'matchWins', 'hidden sm:table-cell')}
              {head('Match pts', 'matchPoints')}
              <th className="px-2 py-2 font-medium lg:hidden">Rounds</th>
              {played.map((r) => (
                <th key={r} className="hidden px-3 py-2 font-medium lg:table-cell">
                  R{r}
                </th>
              ))}
              {head('Board pts', 'gamePoints', 'hidden sm:table-cell')}
              {head('Buchholz', 'teamBuchholz', 'hidden sm:table-cell')}
              {extra.map((k) => (
                <th key={k} className="whitespace-nowrap px-3 py-2 font-medium">
                  {TIEBREAK_META[k].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {rows.map((row) => {
              const team = teamById.get(row.teamId);
              const isOpen = open === row.teamId;
              return (
                <Fragment key={row.teamId}>
                  <tr className={cn('hover:bg-muted/30', row.rank === 1 && 'bg-primary/[0.05]')}>
                    <td className="px-2 py-2 font-semibold sm:px-3">{rankLabel(row)}</td>
                    <td className="px-2 py-2 sm:px-3">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : row.teamId)}
                        className="flex items-center gap-1.5 text-left font-semibold hover:underline"
                      >
                        <span className="sm:whitespace-nowrap">
                          {name(row.teamId)}
                          <span className="block text-xs font-normal text-muted-foreground">{affiliationLabel(team)}</span>
                        </span>
                        <ChevronDownIcon className={cn('size-3.5 shrink-0 text-muted-foreground', isOpen && 'rotate-180')} />
                      </button>
                    </td>
                    <td className="hidden px-3 py-2 font-semibold sm:table-cell">{row.matchWins}</td>
                    <td className="px-2 py-2 text-base font-bold sm:px-3">{points(row.matchPoints)}</td>
                    <td className="px-2 py-2 lg:hidden">
                      <span className="flex gap-0.5 sm:gap-1">
                        {played.map((r) => {
                          const m = results[r][row.teamId];
                          if (!m) return <span key={r} className="inline-block size-6 text-center">–</span>;
                          return <ResultChip key={r} outcome={outcomeOf(m)} title={`Round ${r}: ${outcomeOf(m)}`} />;
                        })}
                      </span>
                    </td>
                    {played.map((r) => {
                      const m = results[r][row.teamId];
                      return (
                        <td key={r} className="hidden px-3 py-2 lg:table-cell">
                          {!m ? (
                            '–'
                          ) : (
                            <span className="flex items-center gap-2">
                              <ResultChip outcome={outcomeOf(m)} />
                              {m.opponentId && (
                                <span className="min-w-0">
                                  <span className="block max-w-32 truncate text-xs">
                                    vs {teamById.get(m.opponentId)?.name}
                                  </span>
                                  <span className="block text-xs text-muted-foreground">{score(m)}</span>
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="hidden px-3 py-2 sm:table-cell">{points(row.gamePoints)}</td>
                    <td className="hidden px-3 py-2 sm:table-cell">{points(row.teamBuchholz)}</td>
                    {extra.map((k) => (
                      <td key={k} className="px-3 py-2">
                        {formatTieBreak(k, row.tiebreaks?.[k])}
                      </td>
                    ))}
                  </tr>
                  {isOpen && (
                    <tr className="bg-muted/20">
                      <td />
                      <td colSpan={6 + played.length + extra.length} className="px-3 py-2">
                        <ul className="flex flex-col gap-1.5">
                          {played.map((r) => {
                            const m = results[r][row.teamId];
                            if (!m) return null;
                            return (
                              <li key={r} className="flex items-center gap-3">
                                <span className="w-16 text-xs text-muted-foreground">Round {r}</span>
                                <ResultChip outcome={outcomeOf(m)} word />
                                {m.opponentId && (
                                  <span>
                                    <span className="inline-block w-16 font-semibold">{score(m)}</span>
                                    against {name(m.opponentId)}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {played.length > 0 && (
        <div className="border-t p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Who beat whom</h3>
            <Tabs className="max-w-full overflow-x-auto" value={String(shownRound)} onValueChange={(v) => v && setRound(Number(v))}>
              <TabsList>
                {played.map((r) => (
                  <TabsTrigger key={r} value={String(r)} className="px-3 tabular-nums">
                    Round {r}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <ul className="divide-y text-sm">
            {matches.map(({ first, second, m }) => {
              const outcome = outcomeOf(m);
              const verb = { won: 'beat', lost: 'lost to', draw: 'drew with', live: 'is playing', bye: 'had a bye' }[outcome];
              return (
                <li key={first} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2">
                  <span className={cn('flex items-center justify-end gap-1.5 text-right', outcome === 'won' && 'font-bold')}>
                    {outcome === 'won' && <TrophyIcon className="size-3.5 shrink-0 text-amber-600" aria-hidden />}
                    {name(first)}
                  </span>
                  <span
                    className={cn(
                      'min-w-28 rounded-md px-2 py-0.5 text-center text-xs font-semibold',
                      outcome === 'won' ? 'bg-emerald-600/15 text-emerald-800 dark:text-emerald-300' : 'bg-muted'
                    )}
                  >
                    {verb} {second && m.decided ? score(m) : ''}
                  </span>
                  <span className="text-muted-foreground">{second ? name(second) : ''}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
