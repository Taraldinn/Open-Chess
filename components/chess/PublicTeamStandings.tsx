'use client';

import { Fragment, useState } from 'react';
import { ChevronDownIcon, TrophyIcon } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import type { TeamRoundResult } from '@/lib/teamRoundResults';
import { cn } from '@/lib/utils';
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

const points = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n));
const score = (m: TeamRoundCell) => (m.decided ? `${points(m.own)} – ${points(m.other)}` : 'vs');

export function PublicTeamStandings({ standings, teams, rounds, results }: Props) {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const played = rounds.filter((r) => Object.keys(results[r] ?? {}).length > 0);
  const [open, setOpen] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const shownRound = round ?? played[played.length - 1];

  if (standings.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">No standings yet.</p>;
  }

  const name = (id: string) => {
    const t = teamById.get(id);
    return t ? `${t.flag ? `${t.flag} ` : ''}${t.name}` : 'Unknown team';
  };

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
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              {['#', 'Team', played.length ? `Round 1 → ${played[played.length - 1]}` : 'Rounds', 'Won', 'Drawn', 'Lost', 'Match pts', 'Board pts', 'Buchholz'].map((h) => (
                <th
                  key={h}
                  className={cn(
                    'whitespace-nowrap px-2 py-2 font-medium sm:px-3',
                    ['Won', 'Drawn', 'Lost', 'Board pts', 'Buchholz'].includes(h) && 'hidden sm:table-cell'
                  )}
                >
                  {h === 'Match pts' ? (
                    <>
                      <span className="sm:hidden">Pts</span>
                      <span className="hidden sm:inline">{h}</span>
                    </>
                  ) : (
                    h
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {standings.map((row) => {
              const team = teamById.get(row.teamId);
              const isOpen = open === row.teamId;
              return (
                <Fragment key={row.teamId}>
                  <tr className={cn('hover:bg-muted/30', row.rank === 1 && 'bg-primary/[0.05]')}>
                    <td className="px-2 py-2 font-semibold sm:px-3">{row.rank}</td>
                    <td className="px-2 py-2 sm:px-3">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : row.teamId)}
                        className="flex items-center gap-1.5 text-left font-semibold hover:underline"
                      >
                        <span>
                          {name(row.teamId)}
                          <span className="block text-xs font-normal text-muted-foreground">{affiliationLabel(team)}</span>
                        </span>
                        <ChevronDownIcon className={cn('size-3.5 shrink-0 text-muted-foreground', isOpen && 'rotate-180')} />
                      </button>
                    </td>
                    <td className="px-2 py-2 sm:px-3">
                      <span className="flex gap-0.5 sm:gap-1">
                        {played.map((r) => {
                          const m = results[r][row.teamId];
                          if (!m) return <span key={r} className="inline-block size-6 text-center">–</span>;
                          const detail = m.opponentId ? ` ${score(m)} vs ${teamById.get(m.opponentId)?.name}` : '';
                          return <ResultChip key={r} outcome={outcomeOf(m)} title={`Round ${r}: ${outcomeOf(m)}${detail}`} />;
                        })}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell font-semibold text-emerald-700 dark:text-emerald-400">{row.matchWins}</td>
                    <td className="hidden px-3 py-2 sm:table-cell">{row.matchDraws}</td>
                    <td className="hidden px-3 py-2 sm:table-cell font-semibold text-rose-700 dark:text-rose-400">{row.matchLosses}</td>
                    <td className="px-2 py-2 text-base font-bold sm:px-3">{points(row.matchPoints)}</td>
                    <td className="hidden px-3 py-2 sm:table-cell">{points(row.gamePoints)}</td>
                    <td className="hidden px-3 py-2 sm:table-cell">{points(row.teamBuchholz)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-muted/20">
                      <td />
                      <td colSpan={8} className="px-3 py-2">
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
