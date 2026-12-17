'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRightIcon, Loader2Icon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { notify } from '@/lib/notify';
import { generateNextRoundAction, setRoundAvailabilityAction, startTournamentAction } from '@/lib/actions/rounds';

const BOARDS = 4;

interface Player {
  id: string;
  name: string;
  teamId: string | null;
  substitute: boolean;
}

interface Props {
  tournamentId: string;
  slug: string;
  roundNumber: number;
  players: Player[];
  teams: { id: string; name: string }[];
  initialAway: string[];
  previousAway: string[] | null;
  roundStatus: string | null;
  canDraw: boolean;
  supported: boolean;
}

function Meter({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <Card className="gap-2 p-4">
      <div className="flex justify-between text-sm font-semibold">
        <span>{label}</span>
        <span className="tabular-nums">
          {value}/{total}
        </span>
      </div>
      <Progress value={total ? (value / total) * 100 : 0} />
    </Card>
  );
}

export function AvailabilityClient(props: Props) {
  const { tournamentId, slug, roundNumber, players, teams, previousAway, roundStatus, canDraw, supported } = props;
  const router = useRouter();
  const [away, setAway] = useState(() => new Set(props.initialAway));
  const [saving, setSaving] = useState(false);
  const locked = roundStatus === 'completed' || !supported;
  const base = `/t/${slug}/manage/rounds/${roundNumber}`;

  const save = async (next: Set<string>) => {
    const before = away;
    setAway(next);
    setSaving(true);
    try {
      await setRoundAvailabilityAction(tournamentId, roundNumber, Array.from(next));
    } catch (err: any) {
      setAway(before);
      notify({ title: 'Not saved', message: err.message, color: 'red' });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (ids: string[], available: boolean) => {
    const next = new Set(away);
    for (const id of ids) {
      if (available) next.delete(id);
      else next.add(id);
    }
    void save(next);
  };

  const generate = async () => {
    setSaving(true);
    try {
      if (roundNumber === 1) await startTournamentAction(tournamentId);
      else {
        const res = await generateNextRoundAction(tournamentId);
        if (!res.success) {
          notify({ title: 'Could not generate the draw', message: res.error, color: 'red' });
          setSaving(false);
          return;
        }
        if (res.email) {
          notify({
            title: 'Results emailed',
            message: res.email.error ?? `${res.email.sent} sent, ${res.email.failed} failed`,
            color: res.email.error || res.email.failed ? 'red' : 'green',
          });
        }
      }
      router.push(`${base}/draw`);
      router.refresh();
    } catch (err: any) {
      notify({ title: 'Could not generate the draw', message: err.message, color: 'red' });
      setSaving(false);
    }
  };

  const availableCount = players.filter((p) => !away.has(p.id)).length;
  const isTeam = teams.length > 0;
  const teamAvailable = (id: string) => players.filter((p) => p.teamId === id && !away.has(p.id)).length;

  const row = (p: Player) => (
    <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted/50">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={!away.has(p.id)}
        disabled={locked || saving}
        onChange={(e) => toggle([p.id], e.target.checked)}
      />
      <span className={away.has(p.id) ? 'text-muted-foreground line-through' : undefined}>{p.name}</span>
      {p.substitute && <span className="text-xs text-muted-foreground">sub</span>}
    </label>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Availability for Round {roundNumber}</h2>
          <p className="text-sm text-muted-foreground">Untick anyone who is away. They are left out of this round only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={locked || saving} onClick={() => save(new Set())}>
            Mark everyone available
          </Button>
          {previousAway && (
            <Button variant="outline" disabled={locked || saving} onClick={() => save(new Set(previousAway))}>
              Copy from R{roundNumber - 1}
            </Button>
          )}
          {canDraw ? (
            <Button onClick={generate} disabled={saving}>
              {saving && <Loader2Icon className="animate-spin" />}
              Generate draw
              <ChevronRightIcon className="size-4" />
            </Button>
          ) : (
            <Link href={`${base}/draw`} className={buttonVariants()}>
              View draw <ChevronRightIcon className="size-4" />
            </Link>
          )}
        </div>
      </div>

      {!supported && (
        <p className="rounded-lg border px-4 py-3 text-sm">
          This format has a fixed schedule, so round availability does not apply.
        </p>
      )}
      {supported && roundStatus && roundStatus !== 'completed' && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          This round is already drawn. Redo the draw for changes here to take effect.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Meter label="Players" value={availableCount} total={players.length} />
        {isTeam && <Meter label="Teams" value={teams.filter((t) => teamAvailable(t.id) > 0).length} total={teams.length} />}
      </div>

      {isTeam ? (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((team) => {
            const members = players.filter((p) => p.teamId === team.id);
            const count = teamAvailable(team.id);
            return (
              <Card key={team.id} className="gap-2 p-3">
                <label className="flex cursor-pointer items-center gap-2 border-b px-2 pb-2 font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={count > 0}
                    disabled={locked || saving}
                    onChange={(e) => toggle(members.map((m) => m.id), e.target.checked)}
                  />
                  <span className="min-w-0 flex-1 truncate">{team.name}</span>
                  <span className="text-xs font-normal tabular-nums text-muted-foreground">
                    {count}/{members.length}
                  </span>
                </label>
                <div>{members.map(row)}</div>
                {count > 0 && count < BOARDS && (
                  <p className="px-2 text-xs text-amber-700 dark:text-amber-300">
                    Only {count} of {BOARDS} boards covered. The opponent gets a bye point on each empty board.
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="grid gap-1 p-3 sm:grid-cols-2 lg:grid-cols-3">{players.map(row)}</Card>
      )}
    </div>
  );
}
