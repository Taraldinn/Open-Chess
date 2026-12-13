'use client';

import { useMemo, useState } from 'react';
import { AlertCircleIcon, FileSpreadsheetIcon, Loader2Icon, UploadIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { bulkImportTeamsAction } from '@/lib/actions/teams';
import { parseTeamImport, planTeamImport, type ExistingTeamForImport } from '@/lib/teams/import';
import { notify } from '@/lib/notify';

const BLOCK_EXAMPLE = `Red Knights
Institute: Premier University
Club: CSE Chess Club
Alice Rahman, alice@example.com, 1900
Bob Karim, bob@example.com, 1820
Cara Hossain, cara@example.com, 1750
Dan Islam, dan@example.com, 1700
Eve Akter, eve@example.com, 1650, sub

Blue Rooks
Farid Ahmed, farid@example.com, 1880
Gita Das, gita@example.com
Hasan Ali, hasan@example.com, 1710
Imran Khan, imran@example.com, 1690`;

const CSV_EXAMPLE = `Institute,Club,Team,Player,Email,Rating,Role
Premier University,CSE Chess Club,Red Knights,Alice Rahman,alice@example.com,1900,
Premier University,CSE Chess Club,Red Knights,Eve Akter,eve@example.com,1650,sub
Premier University,EEE Chess Club,Blue Rooks,Farid Ahmed,farid@example.com,1880,`;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tournamentId: string;
  existingTeams: ExistingTeamForImport[];
  onImported: () => void;
}

export function BulkTeamImportDialog({ open, onOpenChange, tournamentId, existingTeams, onImported }: Props) {
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);

  const plan = useMemo(
    () => (text.trim() ? planTeamImport(parseTeamImport(text), existingTeams) : null),
    [text, existingTeams]
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setText(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!plan?.canImport) return;
    setImporting(true);
    try {
      const res = await bulkImportTeamsAction(tournamentId, text);
      const parts = [
        res.teamsCreated ? `${res.teamsCreated} new team${res.teamsCreated === 1 ? '' : 's'}` : null,
        res.teamsUpdated ? `${res.teamsUpdated} existing team${res.teamsUpdated === 1 ? '' : 's'} updated` : null,
        `${res.playersAdded} player${res.playersAdded === 1 ? '' : 's'} added`,
        res.emailsAdded ? `${res.emailsAdded} email${res.emailsAdded === 1 ? '' : 's'} added` : null,
      ].filter(Boolean);
      notify({ title: 'Teams imported', message: parts.join(', '), color: 'green' });
      setText('');
      onOpenChange(false);
      onImported();
    } catch (err) {
      notify({
        title: 'Import failed',
        message: err instanceof Error ? err.message : 'Something went wrong',
        color: 'red',
      });
    } finally {
      setImporting(false);
    }
  };

  const allErrors = plan ? [...plan.errors, ...plan.teams.flatMap((t) => t.errors)] : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import teams and players</DialogTitle>
          <DialogDescription>
            Put each team name on its own line with its players underneath (
            <code>Name, email, rating, sub</code>), and leave a blank line between teams. A CSV with{' '}
            <code>Team, Player, Email, Rating, Role</code> columns also works. The first 4 players become regulars
            and the next 2 substitutes, unless you mark them <code>sub</code> or <code>regular</code>. Names
            that match an existing team are added to it. Add <code>Institute:</code> and <code>Club:</code> lines (or columns) to say where a team belongs. Every new player needs an email; listing an existing player with one fills in a missing email.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <FileSpreadsheetIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="file"
                accept=".csv,.txt,.tsv"
                className="pl-8"
                aria-label="Upload a CSV or text file"
                onChange={handleFile}
              />
            </div>
            <Button variant="ghost" size="sm" onClick={() => setText(BLOCK_EXAMPLE)}>
              Team blocks example
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setText(CSV_EXAMPLE)}>
              CSV example
            </Button>
          </div>

          <Textarea
            aria-label="Teams and players"
            placeholder={BLOCK_EXAMPLE}
            rows={10}
            className="font-mono text-xs"
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
          />

          {plan && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">Preview</span>
                <Badge variant="secondary">
                  {plan.teams.length} team{plan.teams.length === 1 ? '' : 's'}
                </Badge>
                <Badge variant="secondary">
                  {plan.playerCount} player{plan.playerCount === 1 ? '' : 's'}
                </Badge>
              </div>

              {allErrors.length > 0 && (
                <div className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
                  <ul className="flex flex-col gap-1">
                    {allErrors.slice(0, 8).map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                    {allErrors.length > 8 && <li>…and {allErrors.length - 8} more</li>}
                  </ul>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {plan.teams.map((team) => (
                  <div key={team.name} className="rounded-lg border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{team.name}</span>
                      <Badge variant={team.existingTeamId ? 'outline' : 'secondary'}>
                        {team.existingTeamId ? 'Adds to existing' : 'New team'}
                      </Badge>
                    </div>
                    {team.club && (
                      <p className="mb-2 text-xs text-muted-foreground">
                        {[team.institute, team.club].filter(Boolean).join(' › ')}
                      </p>
                    )}
                    {team.players.length > 0 ? (
                      <ul className="flex flex-col gap-1">
                        {team.players.map((p) => (
                          <li key={p.name} className="flex items-center justify-between gap-2 text-sm">
                            <span className="truncate" title={p.email}>
                              {p.name}
                              {p.rating ? <span className="ml-1 text-xs text-muted-foreground">({p.rating})</span> : null}
                            </span>
                            <Badge variant={p.role === 'regular' ? 'default' : 'outline'}>
                              {p.role === 'regular' ? 'Regular' : 'Substitute'}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">No new players.</p>
                    )}
                    {team.emailUpdates.length > 0 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Adds an email for {team.emailUpdates.map((u) => u.name).join(', ')}.
                      </p>
                    )}
                    {team.warnings.map((w) => (
                      <p key={w} className="mt-2 text-xs text-muted-foreground">
                        {w}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleImport} disabled={!plan?.canImport || importing}>
            {importing ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
            {plan?.canImport
              ? `Import ${plan.teams.length} team${plan.teams.length === 1 ? '' : 's'}`
              : 'Import'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
