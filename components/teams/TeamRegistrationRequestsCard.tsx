'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckIcon, CopyIcon, ExternalLinkIcon, GlobeIcon, Loader2Icon, XIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  acceptTeamRegistrationAction,
  getTeamRegistrationsAction,
  rejectTeamRegistrationAction,
  updateRegistrationSettingsAction,
  type PendingTeamRegistration,
} from '@/lib/actions/registrations';
import { notify } from '@/lib/notify';

interface Props {
  tournamentId: string;
  tournamentSlug: string;
  settings: any;
  onTeamAccepted?: () => void;
}

export function TeamRegistrationRequestsCard({
  tournamentId,
  tournamentSlug,
  settings: initialSettings,
  onTeamAccepted,
}: Props) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings || {});
  const [registrations, setRegistrations] = useState<PendingTeamRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getTeamRegistrationsAction(tournamentId)
      .then((data) => {
        if (active) setRegistrations(data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tournamentId]);

  const token = settings.registrationToken || '';
  const registerUrl = `${origin}/t/${tournamentSlug}/register${token ? `?token=${token}` : ''}`;
  const isRegistrationOpen = settings.registrationOpen !== false;
  const pending = registrations.filter((r) => r.status === 'pending');

  const handleCopy = () => {
    navigator.clipboard.writeText(registerUrl);
    setCopied(true);
    notify({ title: 'Team registration link copied', color: 'green' });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleOpen = async (checked: boolean) => {
    try {
      const res = await updateRegistrationSettingsAction(tournamentId, {
        registrationOpen: checked,
      });
      setSettings(res.settings);
      notify({
        title: checked ? 'Team registration opened' : 'Team registration closed',
        color: checked ? 'green' : 'orange',
      });
    } catch (err: any) {
      notify({ title: 'Error', message: err.message, color: 'red' });
    }
  };

  const handleAccept = async (reg: PendingTeamRegistration) => {
    setBusyId(reg.id);
    try {
      const res = await acceptTeamRegistrationAction(tournamentId, reg.id);
      if (!res?.success) {
        throw new Error(res?.error || 'Could not approve team.');
      }
      setRegistrations((prev) =>
        prev.map((r) => (r.id === reg.id ? { ...r, status: 'approved' } : r))
      );
      notify({
        title: 'Team approved',
        message: `${reg.flag ? `${reg.flag} ` : ''}${reg.team_name} added with ${reg.players.length} players.`,
        color: 'green',
      });
      onTeamAccepted?.();
      router.refresh();
    } catch (err: any) {
      notify({ title: 'Approval failed', message: err.message, color: 'red' });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (reg: PendingTeamRegistration) => {
    setBusyId(reg.id);
    try {
      const res = await rejectTeamRegistrationAction(tournamentId, reg.id);
      if (!res?.success) {
        throw new Error(res?.error || 'Could not reject team.');
      }
      setRegistrations((prev) =>
        prev.map((r) => (r.id === reg.id ? { ...r, status: 'rejected' } : r))
      );
      notify({ title: 'Team registration rejected', color: 'gray' });
    } catch (err: any) {
      notify({ title: 'Error', message: err.message, color: 'red' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <GlobeIcon className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight">Team Registration Link &amp; Applications</h2>
              {pending.length > 0 && (
                <Badge className="tabular-nums">{pending.length} pending</Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Share this link so teams can pick their flag and submit their 4-board + substitute roster.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium">Registration:</span>
          <Switch checked={isRegistrationOpen} onCheckedChange={handleToggleOpen} />
          <Badge variant={isRegistrationOpen ? 'default' : 'secondary'}>
            {isRegistrationOpen ? 'Open' : 'Closed'}
          </Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Team registration link"
          readOnly
          value={registerUrl}
          className="min-w-[220px] flex-1 font-mono text-xs"
        />
        <Button variant="outline" size="sm" onClick={handleCopy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        <a
          href={`/t/${tournamentSlug}/register`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          Open form
          <ExternalLinkIcon />
        </a>
      </div>

      {loading ? (
        <p className="text-xs text-muted-foreground">Checking team applications...</p>
      ) : pending.length === 0 ? null : (
        <div className="divide-y rounded-lg border">
          {pending.map((reg) => (
            <div
              key={reg.id}
              className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {reg.flag ? `${reg.flag} ` : ''}
                    {reg.team_name}
                  </span>
                  <Badge variant="outline" className="tabular-nums text-[11px]">
                    {reg.players.filter((p) => p.role === 'regular').length} regular ·{' '}
                    {reg.players.filter((p) => p.role === 'substitute').length} sub
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {reg.players.map((p) => `${p.name}${p.rating ? ` (${p.rating})` : ''}`).join(', ')}
                </p>
                {(reg.captain_email || reg.captain_phone) && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {[reg.captain_email, reg.captain_phone].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => handleAccept(reg)}
                  disabled={busyId === reg.id}
                >
                  {busyId === reg.id ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleReject(reg)}
                  disabled={busyId === reg.id}
                >
                  <XIcon />
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
