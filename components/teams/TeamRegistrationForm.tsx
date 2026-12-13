'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2Icon, ClockIcon, MapPinIcon, UsersIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ShimmerButton } from '@/components/ui/shimmer-button';
import { Textarea } from '@/components/ui/textarea';
import { TeamFlagPicker } from '@/components/teams/TeamFlagPicker';
import { submitTeamRegistrationAction } from '@/lib/actions/registrations';
import { notify } from '@/lib/notify';

interface PlayerRow {
  name: string;
  rating: string;
  email: string;
}

interface Props {
  tournament: any;
  token: string | null;
}

const EMPTY_REGULARS: PlayerRow[] = [
  { name: '', rating: '', email: '' },
  { name: '', rating: '', email: '' },
  { name: '', rating: '', email: '' },
  { name: '', rating: '', email: '' },
];

const EMPTY_SUBS: PlayerRow[] = [
  { name: '', rating: '', email: '' },
  { name: '', rating: '', email: '' },
];

export function TeamRegistrationForm({ tournament, token }: Props) {
  const [teamName, setTeamName] = useState('');
  const [flag, setFlag] = useState<string | null>(null);
  const [captainEmail, setCaptainEmail] = useState('');
  const [captainPhone, setCaptainPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [institute, setInstitute] = useState('');
  const [club, setClub] = useState('');
  const [regulars, setRegulars] = useState<PlayerRow[]>(EMPTY_REGULARS);
  const [subs, setSubs] = useState<PlayerRow[]>(EMPTY_SUBS);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const updateRegular = (idx: number, field: keyof PlayerRow, value: string) => {
    setRegulars((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const updateSub = (idx: number, field: keyof PlayerRow, value: string) => {
    setSubs((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const resetForm = () => {
    setTeamName('');
    setFlag(null);
    setCaptainEmail('');
    setCaptainPhone('');
    setNotes('');
    setInstitute('');
    setClub('');
    setRegulars(EMPTY_REGULARS);
    setSubs(EMPTY_SUBS);
    setSubmitted(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (teamName.trim().length < 2) {
      notify({ title: 'Team name required', message: 'Enter at least 2 characters.', color: 'red' });
      return;
    }

    if ([...regulars, ...subs.filter((x) => x.name.trim())].some((r) => r.name.trim() && !r.email.trim())) {
      notify({ title: 'Email required', message: 'Every player needs an email for draws and results.', color: 'red' });
      return;
    }

    if (regulars.some((r) => !r.name.trim())) {
      notify({
        title: 'All 4 regular boards required',
        message: 'Please enter player names for Boards 1 to 4.',
        color: 'red',
      });
      return;
    }

    const players = [
      ...regulars.map((r) => ({
        name: r.name.trim(),
        email: r.email.trim(),
        rating: r.rating ? Number(r.rating) : null,
        role: 'regular' as const,
      })),
      ...subs
        .filter((s) => s.name.trim().length > 0)
        .map((s) => ({
          name: s.name.trim(),
          email: s.email.trim(),
          rating: s.rating ? Number(s.rating) : null,
          role: 'substitute' as const,
        })),
    ];

    setLoading(true);
    try {
      const res = await submitTeamRegistrationAction({
        tournamentSlug: tournament.slug,
        token,
        teamName: teamName.trim(),
        flag,
        captainEmail: captainEmail.trim() || null,
        captainPhone: captainPhone.trim() || null,
        notes: notes.trim() || null,
        institute: institute.trim() || null,
        club: club.trim() || null,
        players,
      });

      if (res?.success) {
        setSubmitted(true);
        notify({
          title: 'Team registration submitted',
          message: `${flag ? `${flag} ` : ''}${teamName.trim()} is pending organizer approval.`,
          color: 'green',
        });
      } else {
        notify({
          title: 'Team registration failed',
          message: res?.error || 'Could not submit team registration.',
          color: 'red',
        });
      }
    } catch (err: any) {
      notify({
        title: 'Team registration failed',
        message: err?.message || 'Could not submit team registration.',
        color: 'red',
      });
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <Card className="border-emerald-500/30 bg-emerald-500/5 p-6 text-center shadow-lg">
        <CheckCircle2Icon className="mx-auto size-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <CardHeader className="p-0 pt-4">
          <CardTitle className="text-xl">Team Registration Received!</CardTitle>
          <CardDescription className="text-sm">
            Thank you! Team{' '}
            <strong className="text-foreground">
              {flag ? `${flag} ` : ''}
              {teamName}
            </strong>{' '}
            has been submitted for organizer approval.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 pt-4 text-xs text-muted-foreground">
          Once approved by the host, your team and full roster will appear in the tournament.
        </CardContent>
        <CardFooter className="flex flex-wrap justify-center gap-3 p-0 pt-6">
          <Link href={`/t/${tournament.slug}`} className={buttonVariants({ variant: 'default' })}>
            Go to Tournament Page
          </Link>
          <Button variant="outline" onClick={resetForm}>
            Register Another Team
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className="capitalize">
            Team Swiss
          </Badge>
          {tournament.time_control && (
            <span className="flex items-center gap-1">
              <ClockIcon className="size-3" />
              {tournament.time_control}
            </span>
          )}
        </div>
        {tournament.venue && (
          <span className="flex items-center gap-1">
            <MapPinIcon className="size-3" />
            {tournament.venue}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit}>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Team Registration</CardTitle>
          <CardDescription>
            Pick your team flag, enter your team name, and list 4 regular board players (plus up to 2 optional substitutes). Each player needs an email to receive draws and results.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 pb-5">
          {/* Team Flag & Name */}
          <div className="space-y-1.5">
            <Label htmlFor="team-name">
              Team Flag &amp; Name <span className="text-destructive">*</span>
            </Label>
            <div className="flex gap-2">
              <TeamFlagPicker value={flag} onChange={setFlag} label={flag ? undefined : 'Flag'} />
              <Input
                id="team-name"
                required
                minLength={2}
                maxLength={60}
                placeholder="e.g. CSE Department"
                value={teamName}
                onChange={(e) => setTeamName(e.currentTarget.value)}
                autoFocus
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="institute-name">Institute Name</Label>
              <Input
                id="institute-name"
                maxLength={80}
                placeholder="e.g. Premier University"
                value={institute}
                onChange={(e) => setInstitute(e.currentTarget.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="club-name">Club Name</Label>
              <Input
                id="club-name"
                maxLength={80}
                required={institute.trim().length > 0}
                placeholder="e.g. CSE Chess Club"
                value={club}
                onChange={(e) => setClub(e.currentTarget.value)}
              />
            </div>
          </div>

          {/* Captain Contact */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="captain-email">Captain Email (Optional)</Label>
              <Input
                id="captain-email"
                type="email"
                placeholder="captain@university.edu"
                value={captainEmail}
                onChange={(e) => setCaptainEmail(e.currentTarget.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="captain-phone">Captain Phone / WhatsApp</Label>
              <Input
                id="captain-phone"
                type="tel"
                placeholder="+880 1XXX-XXXXXX"
                value={captainPhone}
                onChange={(e) => setCaptainPhone(e.currentTarget.value)}
              />
            </div>
          </div>

          {/* Regular Boards 1-4 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label>
                Regular Players (Boards 1–4) <span className="text-destructive">*</span>
              </Label>
              <span className="text-xs text-muted-foreground">Board order</span>
            </div>
            <div className="grid gap-2.5">
              {regulars.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border bg-muted/20 p-2.5 sm:grid-cols-[64px_1fr_1fr_90px] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                    Board {idx + 1}
                  </span>
                  <Input
                    required
                    aria-label={`Board ${idx + 1} player name`}
                    placeholder={idx === 0 ? 'Player 1 (Captain)' : `Player ${idx + 1} name`}
                    value={row.name}
                    onChange={(e) => updateRegular(idx, 'name', e.currentTarget.value)}
                  />
                  <Input
                    type="email"
                    required
                    aria-label={`Board ${idx + 1} email`}
                    placeholder="Email"
                    value={row.email}
                    onChange={(e) => updateRegular(idx, 'email', e.currentTarget.value)}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={3500}
                    aria-label={`Board ${idx + 1} rating`}
                    placeholder="Rating"
                    value={row.rating}
                    onChange={(e) => updateRegular(idx, 'rating', e.currentTarget.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Optional Substitutes */}
          <div className="space-y-2.5">
            <Label>Substitutes (Optional, up to 2)</Label>
            <div className="grid gap-2.5">
              {subs.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border bg-muted/20 p-2.5 sm:grid-cols-[64px_1fr_1fr_90px] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    Sub {idx + 1}
                  </span>
                  <Input
                    aria-label={`Substitute ${idx + 1} player name`}
                    placeholder={`Substitute ${idx + 1} name (optional)`}
                    value={row.name}
                    onChange={(e) => updateSub(idx, 'name', e.currentTarget.value)}
                  />
                  <Input
                    type="email"
                    required={row.name.trim().length > 0}
                    aria-label={`Substitute ${idx + 1} email`}
                    placeholder="Email"
                    value={row.email}
                    onChange={(e) => updateSub(idx, 'email', e.currentTarget.value)}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={3500}
                    aria-label={`Substitute ${idx + 1} rating`}
                    placeholder="Rating"
                    value={row.rating}
                    onChange={(e) => updateSub(idx, 'rating', e.currentTarget.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="team-notes">Notes for Arbiter (Optional)</Label>
            <Textarea
              id="team-notes"
              placeholder="Department, arrival notes, or special requests"
              value={notes}
              onChange={(e) => setNotes(e.currentTarget.value)}
              rows={2}
            />
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 pt-4">
          <Link href={`/t/${tournament.slug}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Cancel
          </Link>
          <ShimmerButton
            type="submit"
            disabled={!teamName.trim() || loading}
            background="var(--primary)"
            shimmerColor="#ffffff"
            borderRadius="10px"
            className="h-9 gap-2 px-4 py-2 text-sm font-semibold shadow-sm disabled:pointer-events-none disabled:opacity-50"
          >
            <UsersIcon className="size-4" />
            {loading ? 'Submitting...' : 'Submit Team Registration'}
          </ShimmerButton>
        </CardFooter>
      </form>
    </Card>
  );
}
