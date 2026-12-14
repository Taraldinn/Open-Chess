'use client';

import { useState } from 'react';
import { ChevronDownIcon, SearchIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PublicPairings, type PublicRoundItem } from './PublicPairings';
import { groupTeamMatches, matchScore } from './TeamMatchCard';
import type { PendingResultReport } from '@/types/database';
import { cn } from '@/lib/utils';

export interface PublicTeam {
  id: string;
  name: string;
  flag: string | null;
  institute: string | null;
  club: string | null;
}

export function affiliationLabel(team?: { institute: string | null; club: string | null }) {
  return [team?.institute, team?.club].filter(Boolean).join(' › ');
}

const points = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n));

function TeamName({ team, alignRight }: { team?: PublicTeam; alignRight?: boolean }) {
  return (
    <span className={cn('min-w-0', alignRight && 'text-right')}>
      <span className="block break-words text-sm font-semibold leading-tight sm:truncate sm:text-base">
        {team?.flag ? `${team.flag} ` : ''}
        {team?.name ?? 'Unknown team'}
      </span>
      <span className="block break-words text-xs text-muted-foreground sm:truncate">{affiliationLabel(team)}</span>
    </span>
  );
}

interface Props {
  rounds: PublicRoundItem[];
  currentRound: number;
  teams: PublicTeam[];
  teamByPlayer: Record<string, string>;
  tournamentId?: string;
  pendingReports?: Record<string, PendingResultReport>;
}

/** Team vs team, with each side's institute and club; open a match to see its boards. */
export function PublicTeamMatches({ rounds, currentRound, teams, teamByPlayer, tournamentId, pendingReports }: Props) {
  const latest = rounds[rounds.length - 1]?.number ?? 1;
  const [selected, setSelected] = useState(
    String(rounds.some((r) => r.number === currentRound) ? currentRound : latest)
  );
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const round = rounds.find((r) => r.number === Number(selected));
  if (!round) {
    return (
      <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
        No pairings published yet.
      </p>
    );
  }

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const gameById = new Map(round.games.map((g) => [g.id, g]));
  const matches = groupTeamMatches(
    round.games.map((g) => ({
      id: g.id,
      board: g.board,
      whiteId: g.whiteId,
      blackId: g.blackId,
      result: g.result,
      whitePlayer: { name: g.whiteName },
      blackPlayer: g.blackName ? { name: g.blackName } : undefined,
    })) as any,
    (id) => teamByPlayer[id]
  );

  const q = query.trim().toLowerCase();
  const shown = matches.filter((m) => {
    if (!q) return true;
    const sides = [m.teamA, m.teamB].map((id) => (id ? teamById.get(id) : undefined));
    const words = [
      ...sides.flatMap((t) => [t?.name, t?.club, t?.institute]),
      ...m.boards.flatMap((b) => [b.leftName, b.rightName]),
    ];
    return words.some((w) => w?.toLowerCase().includes(q));
  });
  const boards = round.games.filter((g) => g.blackId);
  const finished = boards.filter((g) => g.result !== 'unplayed').length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {rounds.length > 1 && (
          <Tabs className="max-w-full overflow-x-auto" value={selected} onValueChange={(v) => v && setSelected(String(v))}>
            <TabsList>
              {rounds.map((r) => (
                <TabsTrigger key={r.number} value={String(r.number)} className="px-3 tabular-nums">
                  Round {r.number}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find team, club, institute or player"
            aria-label="Filter matches"
            className="h-9 pl-8 text-sm"
          />
        </div>
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        {matches.filter((m) => m.teamB).length} matches · {finished}/{boards.length} boards finished
      </p>

      {shown.map((m) => {
        const { left, right, decided } = matchScore(m);
        const isOpen = open[`${round.number}|${m.key}`] ?? false;
        return (
          <Card key={m.key} className="gap-0 overflow-hidden p-0">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => ({ ...o, [`${round.number}|${m.key}`]: !isOpen }))}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_1rem] items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4 text-left hover:bg-muted/40"
            >
              <TeamName team={teamById.get(m.teamA)} alignRight />
              <span className="min-w-14 rounded-md bg-muted px-2 py-1 text-center text-sm font-bold tabular-nums">
                {!m.teamB ? 'Bye' : decided === 0 ? 'vs' : `${points(left)} – ${points(right)}`}
              </span>
              {m.teamB ? <TeamName team={teamById.get(m.teamB)} /> : <span />}
              <ChevronDownIcon className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <div className="border-t p-2">
                <PublicPairings
                  rounds={[{ ...round, games: m.boards.map((b) => gameById.get(b.game.id)!) }]}
                  currentRound={round.number}
                  hideRoundTabs
                  flipped={new Set(m.boards.filter((b) => (b.walkover ? b.walkover === 'right' : !b.leftIsWhite)).map((b) => b.game.id))}
                  tournamentId={tournamentId}
                  pendingReports={pendingReports}
                />
              </div>
            )}
          </Card>
        );
      })}
      {shown.length === 0 && (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">No match found.</p>
      )}
    </div>
  );
}
