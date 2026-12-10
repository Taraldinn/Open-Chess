'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckIcon,
  CopyIcon,
  CrownIcon,
  LinkIcon,
  Loader2Icon,
  MoreVerticalIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
  UsersIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  addTeamPlayerAction,
  createCaptainInviteAction,
  createTeamAction,
  deleteTeamAction,
  removeTeamPlayerAction,
  revokeCaptainInviteAction,
  setTeamCaptainAction,
  setTeamFlagAction,
  setTeamPlayerRoleAction,
} from '@/lib/actions/teams';
import { TeamFlagPicker } from '@/components/teams/TeamFlagPicker';
import { BulkTeamImportDialog } from '@/components/teams/BulkTeamImportDialog';
import { ROSTER_LIMITS, summarizeRoster, validateRosterForPlay } from '@/lib/teams/roster';
import { notify } from '@/lib/notify';
import { getCanonicalSiteUrl } from '@/lib/utils/url';
import type { TeamRole } from '@/types/database';

export interface TeamPlayerItem {
  id: string;
  name: string;
  rating: number | null;
  role: TeamRole | null;
}

export interface TeamItem {
  id: string;
  name: string;
  flag: string | null;
  seed: number | null;
  status: 'active' | 'withdrawn';
  captainPlayerId: string | null;
  inviteToken: string | null;
  players: TeamPlayerItem[];
}

interface Props {
  tournamentId: string;
  tournamentSlug: string;
  initialTeams: TeamItem[];
}

function errorMessage(err: unknown) {
  return err instanceof Error
    ? err.message
    : 'Could not save the team change. Check your connection and try again.';
}

function TeamCard({
  team,
  tournamentSlug,
  onChanged,
}: {
  team: TeamItem;
  tournamentSlug: string;
  onChanged: () => void;
}) {
  const [playerName, setPlayerName] = useState('');
  const [playerRating, setPlayerRating] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const summary = summarizeRoster(team.players.map((p) => ({ team_role: p.role })));
  const problems = validateRosterForPlay(team.players.map((p) => ({ team_role: p.role })));
  const rosterFull = summary.total >= ROSTER_LIMITS.regular + ROSTER_LIMITS.substitute;
  const inviteUrl = team.inviteToken
    ? `${getCanonicalSiteUrl()}/t/${tournamentSlug}/captain/${team.inviteToken}`
    : null;

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await fn();
      if (success) notify({ title: success, color: 'green' });
      onChanged();
    } catch (err) {
      notify({ title: 'Error', message: errorMessage(err), color: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const addPlayer = async () => {
    const name = playerName.trim();
    if (!name) return;
    await run(async () => {
      await addTeamPlayerAction({
        teamId: team.id,
        name,
        rating: playerRating ? Number(playerRating) : null,
      });
      setPlayerName('');
      setPlayerRating('');
    });
  };

  const copyInvite = () => {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    notify({ title: 'Captain link copied', color: 'green' });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card className="gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <TeamFlagPicker
              value={team.flag}
              disabled={busy}
              onChange={(nextFlag) =>
                run(
                  () => setTeamFlagAction(team.id, nextFlag),
                  nextFlag ? `Team flag set to ${nextFlag}` : 'Team flag cleared'
                )
              }
            />
            <h3 className="text-lg font-semibold tracking-tight">
              {team.flag ? `${team.flag} ` : ''}
              {team.name}
            </h3>
            {team.seed != null && <Badge variant="outline">Seed {team.seed}</Badge>}
            {team.status === 'withdrawn' && <Badge variant="destructive">Withdrawn</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {summary.regular}/{ROSTER_LIMITS.regular} regular · {summary.substitutes}/{ROSTER_LIMITS.substitute}{' '}
            substitutes
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Team actions" />}>
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem
              onClick={() => run(async () => createCaptainInviteAction(team.id), 'Captain link created')}
            >
              <LinkIcon />
              {team.inviteToken ? 'Regenerate captain link' : 'Create captain link'}
            </DropdownMenuItem>
            {team.inviteToken && (
              <DropdownMenuItem onClick={() => run(() => revokeCaptainInviteAction(team.id), 'Link revoked')}>
                Revoke captain link
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => run(() => deleteTeamAction(team.id))}>
              <Trash2Icon />
              Delete team
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {problems.length > 0 && (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{problems.join(' ')}</p>
      )}

      {inviteUrl && (
        <div className="flex items-center gap-2">
          <Input readOnly value={inviteUrl} className="text-xs" aria-label="Captain link" />
          <Button variant="outline" size="icon" onClick={copyInvite} aria-label="Copy captain link">
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </div>
      )}

      {team.players.length === 0 ? (
        <p className="text-sm text-muted-foreground">No players yet. Add four regular players to start.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {team.players.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-medium">{p.name}</span>
                {team.captainPlayerId === p.id && (
                  <Badge variant="secondary" className="gap-1">
                    <CrownIcon />
                    Captain
                  </Badge>
                )}
                {p.rating ? <span className="text-xs text-muted-foreground">({p.rating})</span> : null}
              </div>
              <div className="flex items-center gap-1">
                <Badge variant={p.role === 'regular' ? 'default' : 'outline'}>
                  {p.role === 'regular' ? 'Regular' : 'Substitute'}
                </Badge>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.name}`} />}
                  >
                    <MoreVerticalIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem
                      onClick={() =>
                        run(() => setTeamCaptainAction(team.id, team.captainPlayerId === p.id ? null : p.id))
                      }
                    >
                      <CrownIcon />
                      {team.captainPlayerId === p.id ? 'Remove as captain' : 'Make captain'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        run(() => setTeamPlayerRoleAction(p.id, p.role === 'regular' ? 'substitute' : 'regular'))
                      }
                    >
                      Make {p.role === 'regular' ? 'substitute' : 'regular'}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => run(() => removeTeamPlayerAction(p.id))}>
                      <Trash2Icon />
                      Remove player
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
        <Input
          aria-label="Player name"
          placeholder={rosterFull ? 'Roster full' : 'Player name'}
          value={playerName}
          disabled={rosterFull}
          onChange={(e) => setPlayerName(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
        />
        <Input
          aria-label="Player rating"
          type="number"
          min={0}
          max={3500}
          placeholder="Rating"
          value={playerRating}
          disabled={rosterFull}
          onChange={(e) => setPlayerRating(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
        />
        <Button onClick={addPlayer} disabled={busy || rosterFull || !playerName.trim()}>
          {busy ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
          Add
        </Button>
      </div>
    </Card>
  );
}

export function TeamManagementClient({ tournamentId, tournamentSlug, initialTeams }: Props) {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamItem[]>(initialTeams);
  const [newName, setNewName] = useState('');
  const [newFlag, setNewFlag] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setTeams(initialTeams);
  }, [initialTeams]);

  const refresh = () => startTransition(() => router.refresh());

  const addTeam = async () => {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    try {
      await createTeamAction({ tournamentId, name, flag: newFlag });
      setNewName('');
      setNewFlag(null);
      notify({ title: 'Team added', message: newFlag ? `${newFlag} ${name}` : name, color: 'green' });
      refresh();
    } catch (err) {
      notify({ title: 'Could not add team', message: errorMessage(err), color: 'red' });
    } finally {
      setAdding(false);
    }
  };

  const importTargets = useMemo(
    () =>
      teams.map((t) => ({
        id: t.id,
        name: t.name,
        players: t.players.map((p) => ({ name: p.name, team_role: p.role })),
      })),
    [teams]
  );

  const completeTeams = teams.filter((t) => summarizeRoster(t.players.map((p) => ({ team_role: p.role }))).isComplete);

  return (
    <div className="flex flex-col gap-5">
      <Card className="gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">Teams</h2>
              <Badge variant="secondary">
                {teams.length} registered ({completeTeams.length} ready)
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Each team fields 4 regular players and may register up to 2 substitutes.
            </p>
          </div>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <UploadIcon />
            Import teams
          </Button>
        </div>
        <div className="flex gap-2">
          <TeamFlagPicker value={newFlag} onChange={setNewFlag} label={newFlag ? undefined : 'Flag'} />
          <Input
            aria-label="Team name"
            placeholder="Team name"
            value={newName}
            onChange={(e) => setNewName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && addTeam()}
          />
          <Button onClick={addTeam} disabled={adding || !newName.trim()}>
            {adding ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
            Add team
          </Button>
        </div>
      </Card>

      {teams.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
          <UsersIcon className="size-10 text-muted-foreground" />
          <p className="font-semibold">No teams yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Add your first team above, or import all teams and players at once.
          </p>
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <UploadIcon />
            Import teams
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {teams.map((team) => (
            <TeamCard key={team.id} team={team} tournamentSlug={tournamentSlug} onChanged={refresh} />
          ))}
        </div>
      )}

      <BulkTeamImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        tournamentId={tournamentId}
        existingTeams={importTargets}
        onImported={refresh}
      />
    </div>
  );
}
