'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  Loader2Icon,
  LockIcon,
  MapPinIcon,
  SaveIcon,
  SlidersHorizontalIcon,
  TrophyIcon,
  UsersIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { updateTournamentAction } from '@/lib/actions/tournaments';
import { notify } from '@/lib/notify';
import type { UpdateTournamentInput } from '@/lib/validations/tournament';
import type {
  TieBreakType,
  TournamentFormat,
  TournamentSettings,
  TournamentVisibility,
} from '@/types/database';

interface SettingsTournamentProp {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  format: TournamentFormat;
  visibility: TournamentVisibility;
  total_rounds: number;
  current_round: number;
  time_control: string | null;
  venue: string | null;
  start_date: string | null;
  settings: Partial<TournamentSettings>;
}

const FORMAT_ITEMS: Array<{ value: TournamentFormat; label: string }> = [
  { value: 'swiss', label: 'Swiss System (Non-elimination, score-based)' },
  { value: 'round_robin', label: 'Round Robin (Everyone plays everyone)' },
  { value: 'double_round_robin', label: 'Double Round Robin (Home & Away colors)' },
  { value: 'knockout', label: 'Single Elimination (Knockout Bracket)' },
  { value: 'double_elimination', label: 'Double Elimination' },
  { value: 'arena', label: 'Arena' },
  { value: 'scheveningen', label: 'Scheveningen System' },
  { value: 'team_swiss', label: 'Team Swiss (4-board team matches)' },
];

const TIE_BREAK_ITEMS: Array<{ value: TieBreakType; label: string }> = [
  { value: 'buchholz', label: 'Buchholz (Sum of opponents scores)' },
  { value: 'buchholz_cut1', label: 'Buchholz Cut-1 (Lowest score dropped)' },
  { value: 'buchholz_cut2', label: 'Buchholz Cut-2 (Two lowest scores dropped)' },
  { value: 'median_buchholz', label: 'Median Buchholz (Highest and lowest dropped)' },
  { value: 'sonneborn_berger', label: 'Sonneborn-Berger' },
  { value: 'direct_encounter', label: 'Direct Encounter (Head-to-head)' },
  { value: 'wins', label: 'Most Total Wins' },
  { value: 'progressive', label: 'Progressive Score (Cumulative)' },
  { value: 'koya', label: 'Koya System (Score vs 50%+ opponents)' },
  { value: 'games_with_black', label: 'Games Played with Black' },
  { value: 'aroc', label: 'Average Rating of Opponents (AROC)' },
  { value: 'aroc_cut1', label: 'AROC Cut-1 (Lowest opponent rating dropped)' },
  { value: 'performance_rating', label: 'Performance Rating (TPR)' },
];

const DEFAULT_TIE_BREAKS: TieBreakType[] = ['buchholz', 'sonneborn_berger', 'wins'];

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocalValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export type SettingsSection = 'details' | 'format' | 'standings' | 'registration' | 'homepage';

/** One form holds every setting; `section` picks the part on screen, so saving keeps the rest as it was. */
export function SettingsManagementClient({
  tournament,
  section,
}: {
  tournament: SettingsTournamentProp;
  section: SettingsSection;
}) {
  const router = useRouter();
  const isLocked = tournament.current_round > 0;
  const minRounds = Math.max(1, tournament.current_round);

  // Card 1: General & Visibility
  const [name, setName] = useState(tournament.name);
  const [description, setDescription] = useState(tournament.description ?? '');
  const [venue, setVenue] = useState(tournament.venue ?? '');
  const [timeControl, setTimeControl] = useState(tournament.time_control ?? '');
  const [startDate, setStartDate] = useState('');
  const [visibility, setVisibility] = useState<TournamentVisibility>(tournament.visibility);

  useEffect(() => {
    setStartDate(toDatetimeLocalValue(tournament.start_date));
  }, [tournament.start_date]);

  // Card 2: Format, Rounds & Scoring
  const [format, setFormat] = useState<TournamentFormat>(tournament.format);
  const [totalRoundsInput, setTotalRoundsInput] = useState<string>(String(tournament.total_rounds));
  const [firstRound, setFirstRound] = useState<'random' | 'seeded'>(
    tournament.settings.firstRound ?? 'random'
  );
  const [winPointsInput, setWinPointsInput] = useState<string>(
    String(tournament.settings.winPoints ?? 1)
  );
  const [drawPointsInput, setDrawPointsInput] = useState<string>(
    String(tournament.settings.drawPoints ?? 0.5)
  );
  const [byePointsInput, setByePointsInput] = useState<string>(
    String(tournament.settings.byePoints ?? 1)
  );
  const [accelerated, setAccelerated] = useState<boolean>(
    Boolean(tournament.settings.accelerated)
  );

  // Card 3: Tie-breaks & Registration
  const [tieBreaks, setTieBreaks] = useState<TieBreakType[]>(
    tournament.settings.tieBreaks ?? DEFAULT_TIE_BREAKS
  );
  const [allowLateEntry, setAllowLateEntry] = useState<boolean>(
    tournament.settings.allowLateEntry ?? true
  );
  const [registrationOpen, setRegistrationOpen] = useState<boolean>(
    tournament.settings.registrationOpen ?? true
  );
  const [requireCheckIn, setRequireCheckIn] = useState<boolean>(
    tournament.settings.requireCheckIn ?? false
  );
  const [allowSelfCheckIn, setAllowSelfCheckIn] = useState<boolean>(
    tournament.settings.allowSelfCheckIn ?? true
  );

  // Card 4: Public Homepage
  const initialHomepage = tournament.settings.publicHomepage;
  const [homepageEnabled, setHomepageEnabled] = useState<boolean>(
    initialHomepage?.enabled ?? true
  );
  const [headline, setHeadline] = useState(initialHomepage?.headline ?? '');
  const [announcement, setAnnouncement] = useState(initialHomepage?.announcement ?? '');
  const [schedule, setSchedule] = useState(initialHomepage?.schedule ?? '');
  const [prizes, setPrizes] = useState(initialHomepage?.prizes ?? '');
  const [contact, setContact] = useState(initialHomepage?.contact ?? '');
  const [staff, setStaff] = useState(initialHomepage?.staff ?? '');

  const [saving, setSaving] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const showAccelerated = format === 'swiss' || format === 'team_swiss';
  const publicPath = `/t/${tournament.slug}`;

  const getPublicUrl = () => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${publicPath}`;
    }
    return publicPath;
  };

  const handleCopyPublicUrl = async () => {
    try {
      await navigator.clipboard.writeText(getPublicUrl());
      setCopiedUrl(true);
      notify({
        title: 'Copied',
        message: 'Public homepage URL copied to clipboard.',
        color: 'green',
      });
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      notify({
        title: 'Copy failed',
        message: 'Could not copy the URL. Please copy it manually.',
        color: 'red',
      });
    }
  };

  const toggleTieBreak = (value: TieBreakType, checked: boolean) => {
    setTieBreaks((prev) =>
      checked
        ? prev.includes(value)
          ? prev
          : [...prev, value]
        : prev.filter((item) => item !== value)
    );
  };

  const moveTieBreak = (index: number, direction: -1 | 1) => {
    setTieBreaks((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (name.trim().length < 2) {
      notify({
        title: 'Invalid tournament name',
        message: 'Tournament name must be at least 2 characters.',
        color: 'red',
      });
      return;
    }

    const parsedTotalRounds = Number(totalRoundsInput);
    if (
      totalRoundsInput.trim() === '' ||
      !Number.isInteger(parsedTotalRounds) ||
      parsedTotalRounds < minRounds
    ) {
      notify({
        title: 'Invalid round count',
        message: `Total rounds must be a whole number of at least ${minRounds}.`,
        color: 'red',
      });
      return;
    }

    const parsePointInput = (raw: string): number | null => {
      if (raw.trim() === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) && num >= 0 ? num : null;
    };

    const parsedWinPoints = parsePointInput(winPointsInput);
    const parsedDrawPoints = parsePointInput(drawPointsInput);
    const parsedByePoints = parsePointInput(byePointsInput);

    if (parsedWinPoints === null || parsedDrawPoints === null || parsedByePoints === null) {
      notify({
        title: 'Invalid scoring rules',
        message: 'Win, draw, and bye points must be non-negative numbers.',
        color: 'red',
      });
      return;
    }

    setSaving(true);
    try {
      const payload: UpdateTournamentInput = {
        name: name.trim(),
        description: description.trim() || null,
        format,
        visibility,
        totalRounds: parsedTotalRounds,
        timeControl: timeControl.trim() || null,
        venue: venue.trim() || null,
        startDate: fromDatetimeLocalValue(startDate),
        settings: {
          winPoints: parsedWinPoints,
          drawPoints: parsedDrawPoints,
          byePoints: parsedByePoints,
          firstRound,
          tieBreaks,
          allowLateEntry,
          accelerated: showAccelerated ? accelerated : false,
          registrationOpen,
          requireCheckIn,
          allowSelfCheckIn,
          publicHomepage: {
            enabled: homepageEnabled,
            headline: headline.trim() || undefined,
            announcement: announcement.trim() || undefined,
            schedule: schedule.trim() || undefined,
            prizes: prizes.trim() || undefined,
            contact: contact.trim() || undefined,
            staff: staff.trim() || undefined,
          },
        },
      };

      await updateTournamentAction(tournament.id, payload);
      notify({
        title: 'Settings saved',
        message: 'Tournament settings have been updated.',
        color: 'green',
      });
      router.refresh();
    } catch (err: unknown) {
      notify({
        title: 'Failed to save settings',
        message:
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while saving settings.',
        color: 'red',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 pb-8">
      {/* Card 1: General & Visibility */}
      {section === 'details' && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SlidersHorizontalIcon className="size-4 text-primary" />
            General &amp; Visibility
          </CardTitle>
          <CardDescription>
            Core tournament details, schedule, and who can discover this event.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-name">Tournament name</Label>
            <Input
              id="settings-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              placeholder="e.g. City Open Rapid Chess Championship"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-description">Description</Label>
            <Textarea
              id="settings-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
              placeholder="Rules overview, rating eligibility, or event notes..."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-venue">Venue or platform</Label>
              <div className="relative">
                <MapPinIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="settings-venue"
                  className="pl-8"
                  value={venue}
                  onChange={(e) => setVenue(e.currentTarget.value)}
                  placeholder="Club Hall / Online"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-time-control">Time control</Label>
              <div className="relative">
                <ClockIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="settings-time-control"
                  className="pl-8"
                  value={timeControl}
                  onChange={(e) => setTimeControl(e.currentTarget.value)}
                  placeholder="10 min + 5s"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-start-date">Start date &amp; time</Label>
              <div className="relative">
                <CalendarIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="settings-start-date"
                  type="datetime-local"
                  className="pl-8"
                  value={startDate}
                  onChange={(e) => setStartDate(e.currentTarget.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Visibility</Label>
            <RadioGroup
              value={visibility}
              onValueChange={(v) => setVisibility(v as TournamentVisibility)}
            >
              {[
                ['public', 'Public (discoverable on public directory)'],
                ['unlisted', 'Unlisted (accessible to anyone with the link)'],
                ['private', 'Private (organizers and arbiters only)'],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <RadioGroupItem value={value} />
                  {label}
                </label>
              ))}
            </RadioGroup>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Card 2: Format, Rounds & Scoring */}
      {section === 'format' && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrophyIcon className="size-4 text-primary" />
            Format, Rounds &amp; Scoring
          </CardTitle>
          <CardDescription>
            Tournament structure, round count, and point values for results.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {isLocked && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
              <LockIcon className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-medium">Mid-tournament rules locked</p>
                <p className="text-xs opacity-90">
                  Round {tournament.current_round} has already started. Format, Round 1 pairing
                  method, scoring rules, and accelerated pairings cannot be changed. Total rounds
                  must stay at least {tournament.current_round}.
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label>Tournament format</Label>
              <Select
                items={FORMAT_ITEMS}
                value={format}
                disabled={isLocked}
                onValueChange={(v) => v && setFormat(v as TournamentFormat)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAT_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-total-rounds">Total rounds</Label>
              <Input
                id="settings-total-rounds"
                type="number"
                min={minRounds}
                value={totalRoundsInput}
                onChange={(e) => setTotalRoundsInput(e.currentTarget.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-win-points">Win points</Label>
              <Input
                id="settings-win-points"
                type="number"
                step={0.5}
                min={0}
                disabled={isLocked}
                value={winPointsInput}
                onChange={(e) => setWinPointsInput(e.currentTarget.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-draw-points">Draw points</Label>
              <Input
                id="settings-draw-points"
                type="number"
                step={0.5}
                min={0}
                disabled={isLocked}
                value={drawPointsInput}
                onChange={(e) => setDrawPointsInput(e.currentTarget.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-bye-points">Bye points</Label>
              <Input
                id="settings-bye-points"
                type="number"
                step={0.5}
                min={0}
                disabled={isLocked}
                value={byePointsInput}
                onChange={(e) => setByePointsInput(e.currentTarget.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Round 1 pairing method</Label>
            <RadioGroup
              value={firstRound}
              disabled={isLocked}
              onValueChange={(v) => setFirstRound(v as 'random' | 'seeded')}
            >
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="random" disabled={isLocked} />
                Random (Standard Swiss rapid/casual)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="seeded" disabled={isLocked} />
                Seeded by Rating (FIDE style: top half vs bottom half)
              </label>
            </RadioGroup>
          </div>

          {showAccelerated && (
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">Accelerated pairings</p>
                <p className="text-xs text-muted-foreground">
                  Applies FIDE accelerated pairing adjustments in early Swiss rounds.
                </p>
              </div>
              <Switch
                checked={accelerated}
                disabled={isLocked}
                onCheckedChange={setAccelerated}
              />
            </label>
          )}
        </CardContent>
      </Card>
      )}

      {/* Card 3: Tie-breaks & Registration */}
      {(section === 'standings' || section === 'registration') && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UsersIcon className="size-4 text-primary" />
            {section === 'standings' ? 'Tie-breaks' : 'Registration and check-in'}
          </CardTitle>
          <CardDescription>
            {section === 'standings'
              ? 'Choose and order the tie-break criteria.'
              : 'Sign-ups, late entry and check-in rules.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className={section === 'standings' ? 'flex flex-col gap-3' : 'hidden'}>
            <div>
              <Label>Tie-break priority order</Label>
              <p className="text-xs text-muted-foreground">
                Evaluated from top to bottom when players finish with the same score.
              </p>
            </div>

            {tieBreaks.length > 0 ? (
              <div className="flex flex-col gap-1.5 rounded-lg border p-2.5">
                {tieBreaks.map((tb, index) => {
                  const item = TIE_BREAK_ITEMS.find((t) => t.value === tb);
                  return (
                    <div
                      key={tb}
                      className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-1.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge variant="secondary" className="tabular-nums">
                          {index + 1}
                        </Badge>
                        <span className="truncate font-medium">{item?.label ?? tb}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={index === 0}
                          onClick={() => moveTieBreak(index, -1)}
                          aria-label={`Move ${item?.label ?? tb} up`}
                        >
                          <ArrowUpIcon className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={index === tieBreaks.length - 1}
                          onClick={() => moveTieBreak(index, 1)}
                          aria-label={`Move ${item?.label ?? tb} down`}
                        >
                          <ArrowDownIcon className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No tie-breaks selected. Select at least one below if needed.
              </p>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              {TIE_BREAK_ITEMS.map((item) => (
                <label key={item.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={tieBreaks.includes(item.value)}
                    onCheckedChange={(checked) => toggleTieBreak(item.value, !!checked)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </div>

          <div className={section === 'registration' ? 'grid gap-3 sm:grid-cols-2' : 'hidden'}>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">Allow late entry</p>
                <p className="text-xs text-muted-foreground">
                  Players can join after Round 1 has started.
                </p>
              </div>
              <Switch checked={allowLateEntry} onCheckedChange={setAllowLateEntry} />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">Registration open</p>
                <p className="text-xs text-muted-foreground">
                  Accept new player sign-ups via the registration link.
                </p>
              </div>
              <Switch checked={registrationOpen} onCheckedChange={setRegistrationOpen} />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">Require check-in</p>
                <p className="text-xs text-muted-foreground">
                  Only checked-in players are paired into rounds.
                </p>
              </div>
              <Switch checked={requireCheckIn} onCheckedChange={setRequireCheckIn} />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-medium">Allow self check-in</p>
                <p className="text-xs text-muted-foreground">
                  Players can check themselves in from the public page.
                </p>
              </div>
              <Switch checked={allowSelfCheckIn} onCheckedChange={setAllowSelfCheckIn} />
            </label>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Card 4: Public Homepage */}
      {section === 'homepage' && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GlobeIcon className="size-4 text-primary" />
            Public Homepage
          </CardTitle>
          <CardDescription>
            Customize the public tournament page at <code className="text-xs">{publicPath}</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
            <div>
              <p className="font-medium">Enable public homepage</p>
              <p className="text-xs text-muted-foreground">
                Show pairings, standings, and event info to visitors.
                {visibility === 'private'
                  ? ' (Private tournaments remain hidden regardless of this setting.)'
                  : ''}
              </p>
            </div>
            <Switch checked={homepageEnabled} onCheckedChange={setHomepageEnabled} />
          </label>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-3">
            <Input
              readOnly
              value={publicPath}
              aria-label="Public homepage URL"
              className="min-w-48 flex-1 font-mono text-xs"
            />
            <Button type="button" variant="outline" size="sm" onClick={handleCopyPublicUrl}>
              {copiedUrl ? <CheckIcon /> : <CopyIcon />}
              {copiedUrl ? 'Copied' : 'Copy URL'}
            </Button>
            <Link
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Open Public Homepage
              <ExternalLinkIcon />
            </Link>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-homepage-headline">Headline (optional)</Label>
            <Input
              id="settings-homepage-headline"
              value={headline}
              onChange={(e) => setHeadline(e.currentTarget.value)}
              placeholder="e.g. Annual FIDE-Rated Classical Open"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-homepage-announcement">Announcement (optional)</Label>
            <Textarea
              id="settings-homepage-announcement"
              rows={3}
              value={announcement}
              onChange={(e) => setAnnouncement(e.currentTarget.value)}
              placeholder="Important notices for players (e.g. clocks start promptly at 10:00 AM)..."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-homepage-schedule">Schedule (optional)</Label>
              <Textarea
                id="settings-homepage-schedule"
                rows={3}
                value={schedule}
                onChange={(e) => setSchedule(e.currentTarget.value)}
                placeholder="Round 1: 10:00&#10;Round 2: 12:30"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-homepage-prizes">Prizes (optional)</Label>
              <Textarea
                id="settings-homepage-prizes"
                rows={3}
                value={prizes}
                onChange={(e) => setPrizes(e.currentTarget.value)}
                placeholder="1st: $500&#10;2nd: $250&#10;Best U1800: $100"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="settings-homepage-contact">Organizer contact (optional)</Label>
            <Input
              id="settings-homepage-contact"
              value={contact}
              onChange={(e) => setContact(e.currentTarget.value)}
              placeholder="e.g. arbiter@chessclub.org or +1 555-0199"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-homepage-staff">Tournament staff (optional)</Label>
            <Textarea
              id="settings-homepage-staff"
              value={staff}
              onChange={(e) => setStaff(e.target.value)}
              placeholder={'Arbiters:\nMd. Rahim - Chief Arbiter\nOne person per line; a line ending with ":" starts a group.'}
              rows={3}
            />
          </div>
        </CardContent>
      </Card>
      )}

      <div className="flex items-center justify-end gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
          {saving ? 'Saving...' : 'Save settings'}
        </Button>
      </div>
    </form>
  );
}
