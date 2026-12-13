'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CopyIcon, Loader2Icon, MailIcon, PrinterIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ExportCsvButton } from '@/components/tournament/ExportCsvButton';
import { emailPlayerPortalLinksAction, ensurePlayerPortalTokenAction } from '@/lib/actions/notifications';
import { notify } from '@/lib/notify';

interface Props {
  tournamentId: string;
  slug: string;
  players: { id: string; name: string; team: string; token: string | null }[];
}

export function LinksClient({ tournamentId, slug, players }: Props) {
  const router = useRouter();
  const [origin, setOrigin] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);

  const url = (token: string) => `${origin}/t/${slug}/my/${token}`;
  const missing = players.filter((p) => !p.token);
  const shown = players.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ title: 'Copied', message: 'Private link copied.', color: 'green' });
    } catch {
      notify({ title: 'Could not copy', message: 'Select the link and copy it yourself.', color: 'red' });
    }
  };

  const generate = async () => {
    setBusy(true);
    try {
      for (const p of missing) await ensurePlayerPortalTokenAction(tournamentId, p.id);
      router.refresh();
    } catch (err: any) {
      notify({ title: 'Could not create links', message: err.message, color: 'red' });
    } finally {
      setBusy(false);
    }
  };

  const emailAll = async () => {
    if (!window.confirm('Email every player who has an address their own private URL?')) return;
    setBusy(true);
    try {
      const res = await emailPlayerPortalLinksAction(tournamentId, players.map((p) => p.id));
      notify({
        title: res.smtpConfigured ? 'Emails' : 'Email is not set up',
        message: `${res.sent} sent, ${res.failed.length} failed, ${res.skippedNoEmail} without an email`,
        color: res.smtpConfigured && res.failed.length === 0 ? 'green' : 'red',
      });
    } catch (err: any) {
      notify({ title: 'Could not send', message: err.message, color: 'red' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Private URLs</h2>
          <p className="text-sm text-muted-foreground">
            Each link opens one player&apos;s own page. Share it with that player only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {missing.length > 0 && (
            <Button size="sm" onClick={generate} disabled={busy}>
              {busy && <Loader2Icon className="animate-spin" />}
              Create {missing.length} missing
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={emailAll} disabled={busy || players.length === 0}>
            <MailIcon className="size-4" /> Email URLs
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <PrinterIcon className="size-4" /> Print
          </Button>
          <ExportCsvButton
            filename={`${slug}-private-links.csv`}
            rows={[['Player', 'Team', 'URL'], ...players.map((p) => [p.name, p.team, p.token ? url(p.token) : ''])]}
          />
        </div>
      </div>

      <Input
        placeholder="Find a player"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="max-w-xs print:hidden"
      />

      <ul className="divide-y rounded-lg border">
        {shown.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
            <span className="w-52 shrink-0 truncate">
              <span className="font-medium">{p.name}</span>
              {p.team && <span className="block truncate text-xs text-muted-foreground">{p.team}</span>}
            </span>
            <span className="min-w-0 flex-1 break-all text-muted-foreground">
              {p.token ? url(p.token) : 'No link yet'}
            </span>
            {p.token && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="print:hidden"
                onClick={() => copy(url(p.token!))}
                aria-label={`Copy link for ${p.name}`}
              >
                <CopyIcon />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
