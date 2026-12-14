'use client';

import { useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlertTriangleIcon,
  BarChart3Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  InfoIcon,
  MapPinIcon,
  PresentationIcon,
  Share2Icon,
  SwordsIcon,
  TrendingUpIcon,
  TrophyIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PublicPairings, PublicRoundItem } from '@/components/chess/PublicPairings';
import { PublicTeamMatches, affiliationLabel, type PublicTeam } from '@/components/chess/PublicTeamMatches';
import { PublicTeamStandings, type TeamRoundCell } from '@/components/chess/PublicTeamStandings';
import { Leaders, type Leader } from '@/components/chess/PublicHome';
import { LandingContent } from '@/components/chess/LandingContent';
import { StandingsTable } from '@/components/chess/StandingsTable';
import { Crosstable } from '@/components/chess/Crosstable';
import { BrandMark } from '@/components/icons/brand-mark';
import { RealtimeListener } from '@/components/chess/RealtimeListener';
import { ExportShareModal } from '@/components/chess/ExportShareModal';
import { cn } from '@/lib/utils';
import type { PastGame, PlayerInfo, StandingRow } from '@/lib/formats';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import type { PublicHomepageConfig } from '@/types/database';

interface Props {
  tournament: any;
  players: PlayerInfo[];
  allGames: PastGame[];
  publicRounds: PublicRoundItem[];
  /** Individual standings; empty until that tab is released. */
  standings: StandingRow[];
  /** What the organizer has released (all true for admins). */
  visible: {
    draws: boolean;
    results: boolean;
    standings: boolean;
    participants: boolean;
    playerStandings: boolean;
  };
  /** Team tournaments only. */
  team: {
    teams: PublicTeam[];
    teamByPlayer: Record<string, string>;
    standings: TeamStandingRow[];
    results: Record<number, Record<string, TeamRoundCell>>;
  } | null;
  initialTab?: string;
  initialRound?: number | null;
  isAdmin?: boolean;
  homepageEnabled?: boolean;
}

interface MenuItem {
  tab: string;
  label: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold">{children}</dd>
    </div>
  );
}

function formatFormatLabel(format: string) {
  return format
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** One tappable row of the public menu. */
function MenuRow({
  href,
  icon: Icon,
  external,
  children,
}: {
  href: string;
  icon: ComponentType<{ className?: string }>;
  external?: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        target={external ? '_blank' : undefined}
        className="flex items-center gap-3 px-4 py-3.5 text-[15px] font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex-1">{children}</span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

const MENU_CARD = 'divide-y overflow-hidden rounded-xl border bg-card';

export function PublicPageClient({
  tournament,
  players,
  allGames,
  publicRounds,
  standings,
  visible,
  team,
  initialTab,
  initialRound,
  isAdmin = false,
  homepageEnabled = true,
}: Props) {
  const [shareModalOpened, setShareModalOpened] = useState(false);
  const base = `/t/${tournament.slug}`;

  // Only released sections are listed, and only listed sections can be opened.
  const menu: MenuItem[] = [
    ...(visible.standings
      ? [{ tab: 'standings', label: team ? 'Team Tab' : 'Standings', title: team ? 'Team Tab' : 'Standings', icon: team ? UsersIcon : TrophyIcon }]
      : []),
    ...(team && visible.playerStandings
      ? [{ tab: 'player-tab', label: 'Player Tab', title: 'Player Tab', icon: UserIcon }]
      : []),
    ...(visible.draws ? [{ tab: 'pairings', label: 'Draw', title: 'Draw', icon: SwordsIcon }] : []),
    ...(visible.draws && visible.results
      ? [{ tab: 'results', label: 'Results', title: 'Results', icon: TrendingUpIcon }]
      : []),
    ...(visible.playerStandings && visible.draws
      ? [{ tab: 'crosstable', label: 'Crosstable', title: 'Crosstable', icon: BarChart3Icon }]
      : []),
    ...(visible.participants
      ? [{ tab: 'players', label: 'Participants', title: 'Participants', icon: UsersIcon }]
      : []),
    { tab: 'info', label: 'Rules & info', title: 'Rules & info', icon: InfoIcon },
  ];
  const page = menu.find((m) => m.tab === initialTab) ?? null;
  const round = page?.tab === 'results' ? (publicRounds.find((r) => r.number === initialRound) ?? null) : null;

  const hp = tournament.settings?.publicHomepage as PublicHomepageConfig | undefined;
  const headline = hp?.headline?.trim() || '';
  const announcement = hp?.announcement?.trim() || '';
  const schedule = hp?.schedule?.trim() || '';
  const prizes = hp?.prizes?.trim() || '';
  const contact = hp?.contact?.trim() || '';
  const staff = (hp?.staff ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const hasHomepageDetails = Boolean(announcement || schedule || prizes || contact);
  const landing = tournament.settings?.landing;
  const events = (tournament.settings?.events ?? []) as { id: string; date: string; time: string; title: string }[];
  const registrationOpen = tournament.settings?.registrationOpen !== false && tournament.status !== 'finished';
  // Everyone in a top-three place, so a tie never drops anyone.
  const placed: Leader[] = team
    ? team.standings.map((t) => ({
        id: t.teamId,
        name: t.teamName,
        scores: [t.matchPoints, t.gamePoints],
        place:
          1 +
          team.standings.findIndex(
            (o) => o.matchPoints === t.matchPoints && o.gamePoints === t.gamePoints && o.teamBuchholz === t.teamBuchholz
          ),
      }))
    : standings.map((p) => ({ id: p.playerId, name: p.playerName, scores: [p.score], place: p.rank }));
  const topThree = placed.filter((l) => l.place <= 3);
  const leaders = topThree.slice(0, 6);
  const finished = tournament.status === 'finished';
  const jointWinners = topThree.filter((l) => l.place === 1).length > 1;
  const hasScores = placed.some((l) => l.scores[0] > 0);
  const currentDraw =
    tournament.status === 'running' && publicRounds.some((r) => r.number === tournament.current_round);

  const statusLabel =
    tournament.status === 'draft'
      ? 'Draft'
      : tournament.status === 'running'
      ? `Live · round ${tournament.current_round} of ${tournament.total_rounds}`
      : tournament.status === 'registration'
      ? 'Registration'
      : 'Finished';

  const roundsView = (rounds: PublicRoundItem[], current: number) =>
    team ? (
      <PublicTeamMatches
        key={current}
        rounds={rounds}
        currentRound={current}
        teams={team.teams}
        teamByPlayer={team.teamByPlayer}
        tournamentId={tournament.id}
        pendingReports={tournament.settings?.pendingResultReports}
      />
    ) : (
      <PublicPairings
        key={current}
        rounds={rounds}
        currentRound={current}
        tournamentId={tournament.id}
        pendingReports={tournament.settings?.pendingResultReports}
      />
    );

  const empty = (text: string) => (
    <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{text}</p>
  );

  return (
    <div className={cn('mx-auto w-full px-4 py-6 sm:py-8', page ? 'max-w-6xl' : 'max-w-2xl')}>
      {!homepageEnabled && isAdmin && (
        <Alert className="mb-6 border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100">
          <AlertTriangleIcon className="size-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle>Admin preview</AlertTitle>
          <AlertDescription className="text-amber-900/90 dark:text-amber-100/90">
            Public homepage is currently disabled (or tournament is private). Only tournament
            admins can see this page.{' '}
            <Link href={`${base}/manage/settings/homepage`} className="font-medium underline underline-offset-4">
              Manage settings
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {page ? (
        <header className="mb-5 flex flex-col gap-2">
          <Link
            href={round ? `${base}?tab=results` : base}
            className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeftIcon className="size-4" />
            {round ? 'All results' : tournament.name}
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {round ? `Results for Round ${round.number}` : page.title}
            </h1>
            <RealtimeListener tournamentId={tournament.id} quiet={tournament.status !== 'running'} />
          </div>
        </header>
      ) : (
        <header className="mb-5 flex flex-col gap-3">
          {/* With large text the name drops below the mark instead of breaking mid-word. */}
          <div className="flex flex-wrap items-start gap-3">
            <BrandMark className="mt-0.5 size-10" />
            <div className="min-w-[min(100%,12rem)] flex-1">
              <h1 className="text-2xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{tournament.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {[statusLabel, tournament.time_control, tournament.venue].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          {tournament.description && (
            <p className="line-clamp-3 text-sm text-muted-foreground">{tournament.description}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {currentDraw && (
              <Link href={`${base}?tab=pairings`} className={buttonVariants({ size: 'sm' })}>
                Round {tournament.current_round} draw
              </Link>
            )}
            <Button variant="outline" size="sm" onClick={() => setShareModalOpened(true)}>
              <Share2Icon />
              Share
            </Button>
            {isAdmin && (
              <Link href={`${base}/manage`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                Manage tournament
              </Link>
            )}
            <RealtimeListener tournamentId={tournament.id} quiet={tournament.status !== 'running'} />
          </div>
        </header>
      )}

      {!page && (
        <div className="flex flex-col gap-4">
          {landing?.enabled && <LandingContent landing={landing} />}
          {!(landing?.enabled && landing.onlyContent) && (
            <>
              {hasScores && (
                <Leaders
                  title={finished ? (jointWinners ? 'Joint champions' : 'Champions') : 'Leading now'}
                  columns={team ? ['Match', 'Board'] : ['Points']}
                  leaders={leaders}
                  more={topThree.length - leaders.length}
                  href={`${base}?tab=standings`}
                />
              )}
              {(headline || announcement) && (
                <section className="rounded-xl border bg-card p-4">
                  {headline && <h2 className="font-semibold">{headline}</h2>}
                  {announcement && (
                    <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{announcement}</p>
                  )}
                </section>
              )}
            </>
          )}

          <ul className={MENU_CARD}>
            {menu.map((m) => (
              <MenuRow key={m.tab} href={`${base}?tab=${m.tab}`} icon={m.icon}>
                {m.label}
              </MenuRow>
            ))}
            {(visible.draws || visible.standings) && (
              <MenuRow href={`${base}/display`} icon={PresentationIcon} external>
                Presentation
              </MenuRow>
            )}
          </ul>

          {registrationOpen && (
            <ul className={MENU_CARD}>
              <MenuRow href={`${base}/register`} icon={UserPlusIcon}>
                {team ? 'Register a team' : 'Register'}
              </MenuRow>
            </ul>
          )}

          {events.length > 0 && (
            <section className="overflow-hidden rounded-xl border bg-card">
              <h2 className="border-b bg-muted/50 px-4 py-2.5 text-sm font-semibold">Schedule</h2>
              <ul className="divide-y text-sm">
                {events.map((e) => (
                  <li key={e.id} className="flex flex-wrap gap-x-4 px-4 py-2">
                    <span className="w-32 tabular-nums text-muted-foreground">
                      {e.date} {e.time}
                    </span>
                    <span>{e.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {staff.length > 0 && (
            <section className="overflow-hidden rounded-xl border bg-card">
              <h2 className="border-b bg-muted/50 px-4 py-2.5 text-sm font-semibold">
                Tournament staff
              </h2>
              <ul className="flex flex-col gap-1 px-4 py-3 text-sm italic">
                {staff.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {page?.tab === 'standings' &&
        (team ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <PublicTeamStandings
              standings={team.standings}
              teams={team.teams}
              rounds={publicRounds.map((r) => r.number)}
              results={team.results}
            />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <StandingsTable
              standings={standings}
              tournamentSlug={tournament.slug}
              tieBreaks={tournament.settings?.tieBreaks}
              games={visible.results ? allGames : []}
            />
          </div>
        ))}

      {page?.tab === 'player-tab' && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <StandingsTable
            standings={standings}
            tournamentSlug={tournament.slug}
            tieBreaks={tournament.settings?.tieBreaks}
            games={visible.results ? allGames : []}
          />
        </div>
      )}

      {page?.tab === 'pairings' &&
        (publicRounds.length === 0
          ? empty('No draw has been released yet.')
          : roundsView(publicRounds, tournament.current_round))}

      {page?.tab === 'results' &&
        (round ? (
          roundsView([round], round.number)
        ) : publicRounds.length === 0 ? (
          empty('No results have been released yet.')
        ) : (
          <ul className={cn(MENU_CARD, 'max-w-2xl')}>
            {publicRounds.map((r) => (
              <MenuRow key={r.number} href={`${base}?tab=results&round=${r.number}`} icon={TrendingUpIcon}>
                Results for Round {r.number}
              </MenuRow>
            ))}
          </ul>
        ))}

      {page?.tab === 'crosstable' && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Crosstable standings={standings} games={allGames} totalRounds={tournament.total_rounds} />
        </div>
      )}

      {page?.tab === 'players' &&
        (team ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.teams.map((t) => (
              <section key={t.id} className="overflow-hidden rounded-xl border bg-card">
                <div className="border-b bg-muted/50 px-4 py-2.5">
                  <h2 className="font-semibold">
                    {t.flag ? `${t.flag} ` : ''}
                    {t.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">{affiliationLabel(t)}</p>
                </div>
                <ul className="divide-y text-sm">
                  {players
                    .filter((p) => team.teamByPlayer[p.id] === t.id)
                    .map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2">
                        <Link href={`${base}/players/${p.id}`} className="min-w-0 break-words hover:underline">
                          {p.name}
                        </Link>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {p.teamRole === 'substitute' ? 'sub' : p.rating || ''}
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Seed</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="tabular-nums">Rating</TableHead>
                  <TableHead>Club / Federation</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {players.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-semibold tabular-nums">#{p.seed}</TableCell>
                    <TableCell>
                      <Link href={`${base}/players/${p.id}`} className="font-semibold hover:underline">
                        {p.name}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums">{p.rating || '-'}</TableCell>
                    <TableCell>{p.club || '-'}</TableCell>
                    <TableCell>
                      <Badge variant={p.status === 'active' ? 'secondary' : 'destructive'}>{p.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}

      {page?.tab === 'info' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Tournament details</h2>
              <dl className="grid gap-3">
                <Detail label="Format">{formatFormatLabel(tournament.format)}</Detail>
                <Detail label="Total rounds">
                  <span className="tabular-nums">{tournament.total_rounds} rounds</span>
                </Detail>
                <Detail label="Time control">{tournament.time_control || 'Unspecified'}</Detail>
                <Detail label="Venue">{tournament.venue || 'Online'}</Detail>
              </dl>
            </section>

            <section className="rounded-xl border bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Scoring &amp; tie-breaks</h2>
              <dl className="grid gap-4">
                <Detail label="Points system">
                  <span className="tabular-nums">
                    Win: {tournament.settings?.winPoints ?? 1} pt · Draw:{' '}
                    {tournament.settings?.drawPoints ?? 0.5} pt · Bye:{' '}
                    {tournament.settings?.byePoints ?? 1} pt
                  </span>
                </Detail>
                <div className="flex flex-col gap-1.5">
                  <dt className="text-xs font-medium text-muted-foreground">Tie-break order</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {(tournament.settings?.tieBreaks || ['buchholz', 'sonneborn_berger', 'wins']).map(
                      (tb: string, idx: number) => (
                        <Badge key={tb} variant="outline" className="tabular-nums">
                          {idx + 1}. {tb.replace(/_/g, ' ')}
                        </Badge>
                      )
                    )}
                  </dd>
                </div>
              </dl>
            </section>
            {(headline || hasHomepageDetails) && (
              <section className="rounded-xl border bg-card p-5 md:col-span-2">
                <h2 className="mb-4 text-sm font-semibold">Event &amp; homepage info</h2>
                <dl className="grid gap-4 sm:grid-cols-2">
                  {headline && (
                    <div className="flex flex-col gap-0.5 sm:col-span-2">
                      <dt className="text-xs font-medium text-muted-foreground">Headline</dt>
                      <dd className="text-sm font-semibold">{headline}</dd>
                    </div>
                  )}
                  {announcement && (
                    <div className="flex flex-col gap-0.5 sm:col-span-2">
                      <dt className="text-xs font-medium text-muted-foreground">Announcement</dt>
                      <dd className="whitespace-pre-line text-sm text-foreground">
                        {announcement}
                      </dd>
                    </div>
                  )}
                  {schedule && (
                    <Detail label="Schedule">
                      <span className="whitespace-pre-line font-normal">{schedule}</span>
                    </Detail>
                  )}
                  {prizes && (
                    <Detail label="Prizes">
                      <span className="whitespace-pre-line font-normal">{prizes}</span>
                    </Detail>
                  )}
                  {contact && (
                    <Detail label="Contact">
                      <span className="whitespace-pre-line font-normal">{contact}</span>
                    </Detail>
                  )}
                </dl>
              </section>
            )}
          </div>
      )}

      <ExportShareModal
        opened={shareModalOpened}
        onClose={() => setShareModalOpened(false)}
        tournamentSlug={tournament.slug}
        tournamentName={tournament.name}
      />
    </div>
  );
}
