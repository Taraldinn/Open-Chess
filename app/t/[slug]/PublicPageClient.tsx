'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangleIcon,
  BarChart3Icon,
  ClockIcon,
  FlameIcon,
  HomeIcon,
  InfoIcon,
  MapPinIcon,
  PresentationIcon,
  Share2Icon,
  TrophyIcon,
  UsersIcon,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { MagicHoverLink } from '@/components/ui/magic-link-button';
import { NumberTicker } from '@/components/ui/number-ticker';
import { Progress } from '@/components/ui/progress';
import { ShineBorder } from '@/components/ui/shine-border';
import { ShinyButton } from '@/components/ui/shiny-button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { StandingsDownloads } from '@/components/chess/StandingsDownloads';
import { playerSheet, teamSheet } from '@/lib/exports/standingsSheet';
import { LandingContent } from '@/components/chess/LandingContent';
import { StandingsTable } from '@/components/chess/StandingsTable';
import { Crosstable } from '@/components/chess/Crosstable';
import { RealtimeListener } from '@/components/chess/RealtimeListener';
import { ExportShareModal } from '@/components/chess/ExportShareModal';
import { cn } from '@/lib/utils';
import type { PastGame, PlayerInfo, StandingRow } from '@/lib/formats';
import type { TeamStandingRow } from '@/lib/formats/teamSwiss';
import { parseStaff } from '@/lib/staff';
import type { PublicHomepageConfig } from '@/types/database';

const VALID_TABS = new Set(['overview', 'pairings', 'standings', 'crosstable', 'players', 'info']);

interface Props {
  tournament: any;
  players: PlayerInfo[];
  allGames: PastGame[];
  publicRounds: PublicRoundItem[];
  standings: StandingRow[];
  visible: { draws: boolean; results: boolean; standings: boolean; participants: boolean; playerStandings: boolean };
  /** Team tournaments only. */
  team: {
    teams: PublicTeam[];
    teamByPlayer: Record<string, string>;
    standings: TeamStandingRow[];
    results: Record<number, Record<string, TeamRoundCell>>;
  } | null;
  initialTab?: string;
  isAdmin?: boolean;
  homepageEnabled?: boolean;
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

export function PublicPageClient({
  tournament,
  players,
  allGames,
  publicRounds,
  standings,
  visible,
  team,
  initialTab,
  isAdmin = false,
  homepageEnabled = true,
}: Props) {
  const [activeTab, setActiveTab] = useState<string>(
    initialTab && VALID_TABS.has(initialTab) ? initialTab : 'overview'
  );
  const [shareModalOpened, setShareModalOpened] = useState(false);

  const handleTabChange = (nextTab: string | null) => {
    if (!nextTab || !VALID_TABS.has(nextTab)) return;
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextTab === 'overview') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', nextTab);
      }
      window.history.replaceState(null, '', url.toString());
    }
  };

  const gamesPlayed = allGames.filter((g) => g.result !== 'unplayed').length;
  const gamesTotal = allGames.length;
  const activePlayers = players.filter((p) => p.status === 'active').length;
  const roundPct = tournament.total_rounds
    ? Math.min(100, Math.round((tournament.current_round / tournament.total_rounds) * 100))
    : 0;
  const leaders = standings.slice(0, 3);
  const isFinished = tournament.status === 'finished';
  const statusLabel =
    tournament.status === 'draft'
      ? 'Draft'
      : tournament.status === 'running'
      ? 'Live'
      : tournament.status === 'registration'
      ? 'Registration'
      : 'Finished';

  const hp = tournament.settings?.publicHomepage as PublicHomepageConfig | undefined;
  const headline = hp?.headline?.trim() || '';
  const announcement = hp?.announcement?.trim() || '';
  const schedule = hp?.schedule?.trim() || '';
  const prizes = hp?.prizes?.trim() || '';
  const contact = hp?.contact?.trim() || '';
  const hasHomepageDetails = Boolean(announcement || schedule || prizes || contact);
  const staff = parseStaff(hp?.staff);
  // Teams level on every tie-break share a place, so a tie never drops anyone.
  const topTeams = (team?.standings ?? [])
    .map((row, _, all) => {
      const level = all.filter(
        (o) => o.matchPoints === row.matchPoints && o.gamePoints === row.gamePoints && o.teamBuchholz === row.teamBuchholz
      );
      return { ...row, place: level[0].rank, shared: level.length > 1 };
    })
    .filter((row) => row.place <= 3)
    .slice(0, 6);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
      {!homepageEnabled && isAdmin && (
        <Alert className="mb-6 border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100">
          <AlertTriangleIcon className="size-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle>Admin preview</AlertTitle>
          <AlertDescription className="text-amber-900/90 dark:text-amber-100/90">
            Public homepage is currently disabled (or tournament is private). Only tournament
            admins can see this page.{' '}
            <Link
              href={`/t/${tournament.slug}/manage/settings/homepage`}
              className="font-medium underline underline-offset-4"
            >
              Manage settings
            </Link>
          </AlertDescription>
        </Alert>
      )}
      {/* Tournament Masthead */}
      <section className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="outline">{formatFormatLabel(tournament.format)}</Badge>
              <Badge variant={tournament.status === 'running' ? 'default' : 'secondary'}>
                {statusLabel}
              </Badge>
              <RealtimeListener tournamentId={tournament.id} />
            </div>
            <h1 className="mb-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{tournament.name}</h1>
            {tournament.description && (
              <p className="mb-2 max-w-2xl line-clamp-3 text-sm text-muted-foreground">
                {tournament.description}
              </p>
            )}
            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
              {tournament.time_control && (
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon className="size-3.5" />
                  {tournament.time_control}
                </span>
              )}
              {tournament.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon className="size-3.5" />
                  {tournament.venue}
                </span>
              )}
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <ShinyButton onClick={() => setShareModalOpened(true)} className="h-10 flex-1 px-4 sm:h-9 sm:flex-none sm:px-3.5">
              <Share2Icon className="size-4" />
              Share
            </ShinyButton>
            {(visible.draws || visible.standings) && (
              <Link
                href={`/t/${tournament.slug}/display`}
                target="_blank"
                className={cn(buttonVariants({ variant: 'outline' }), 'h-10 flex-1 sm:h-9 sm:flex-none')}
              >
                <PresentationIcon />
                Presentation
              </Link>
            )}
            {isAdmin && (
              <MagicHoverLink href={`/t/${tournament.slug}/manage/rounds`} className="flex-1 sm:flex-none">
                Arbiter desk
              </MagicHoverLink>
            )}
          </div>
        </div>

        {/* Unified Scoreboard Strip */}
        <div className="relative overflow-hidden rounded-xl border bg-card">
          {tournament.status === 'running' && (
            <ShineBorder
              borderWidth={1.5}
              duration={12}
              shineColor={['#10b981', '#0ea5e9', '#f59e0b']}
            />
          )}
          <div className="grid grid-cols-2 divide-y sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-xl font-bold tabular-nums leading-tight">
                <NumberTicker value={activePlayers} />
              </div>
              <div className="text-xs text-muted-foreground">Active players</div>
            </div>
            <div className="px-4 py-3 max-sm:border-l">
              <div className="text-xl font-bold tabular-nums leading-tight">
                {tournament.current_round}
                <span className="text-sm font-normal text-muted-foreground">
                  {' '}
                  / {tournament.total_rounds}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">Current round</div>
            </div>
            <div className="px-4 py-3">
              <div className="text-xl font-bold tabular-nums leading-tight">
                <NumberTicker value={gamesPlayed} />
                <span className="text-sm font-normal text-muted-foreground"> / {gamesTotal}</span>
              </div>
              <div className="text-xs text-muted-foreground">Games scored</div>
            </div>
            <div className="px-4 py-3 max-sm:border-l">
              <div className="text-xl font-bold tabular-nums leading-tight">
                {leaders[0] ? leaders[0].score : '-'}
              </div>
              <div className="text-xs text-muted-foreground">Leading score</div>
            </div>
          </div>
          <Progress value={roundPct} className="gap-0" aria-label="Tournament round progress" />
        </div>
      </section>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="mb-5 max-w-full overflow-x-auto border-b">
          <TabsList variant="line" className="w-max">
            <TabsTrigger value="overview" className="px-3 pb-2">
              <HomeIcon />
              Overview
            </TabsTrigger>
            {visible.draws && (
            <TabsTrigger value="pairings" className="px-3 pb-2">
              <FlameIcon />
              Pairings
            </TabsTrigger>
            )}
            {(visible.standings || visible.playerStandings) && (
            <TabsTrigger value="standings" className="px-3 pb-2">
              <TrophyIcon />
              Standings
            </TabsTrigger>
            )}
            {visible.playerStandings && visible.draws && (
            <TabsTrigger value="crosstable" className="px-3 pb-2">
              <BarChart3Icon />
              Crosstable
            </TabsTrigger>
            )}
            {visible.participants && (
            <TabsTrigger value="players" className="px-3 pb-2">
              <UsersIcon />
              Players ({players.length})
            </TabsTrigger>
            )}
            <TabsTrigger value="info" className="px-3 pb-2">
              <InfoIcon />
              Rules &amp; info
            </TabsTrigger>
          </TabsList>
        </div>

        {(tournament.settings?.events?.length ?? 0) > 0 && (
          <Card className="my-4 p-4">
            <h2 className="mb-2 font-semibold">Schedule</h2>
            <ul className="flex flex-col divide-y text-sm">
              {tournament.settings.events.map((e: { id: string; date: string; time: string; title: string }) => (
                <li key={e.id} className="flex flex-wrap gap-x-4 py-1.5">
                  <span className="w-32 tabular-nums text-muted-foreground">
                    {e.date} {e.time}
                  </span>
                  <span>{e.title}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <TabsContent value="overview">
          {tournament.settings?.landing?.enabled && <LandingContent landing={tournament.settings.landing} />}
          {!(tournament.settings?.landing?.enabled && tournament.settings.landing.onlyContent) && (
          <>
          {team && team.standings.length > 0 && (
            <section className="mb-5 overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="text-sm font-semibold">Leading teams</h2>
                <Button variant="ghost" size="sm" onClick={() => handleTabChange('standings')}>
                  Team standings
                </Button>
              </div>
              <ul className="divide-y">
                {topTeams.map((row) => (
                  <li key={row.teamId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="font-semibold">
                        {row.place}{row.shared ? '=' : '.'} {row.teamName}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {affiliationLabel(team.teams.find((t) => t.id === row.teamId))}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {row.matchPoints} match pts · {row.gamePoints} board pts
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(headline || hasHomepageDetails) && (
            <section className="mb-5 rounded-xl border bg-card p-5">
              {headline && (
                <h2 className="text-lg font-semibold tracking-tight">{headline}</h2>
              )}
              {announcement && (
                <p
                  className={cn(
                    'whitespace-pre-line text-sm text-muted-foreground',
                    headline && 'mt-2'
                  )}
                >
                  {announcement}
                </p>
              )}
              {(schedule || prizes || contact) && (
                <dl
                  className={cn(
                    'grid gap-4 sm:grid-cols-2 lg:grid-cols-3',
                    (headline || announcement) && 'mt-4 border-t pt-4'
                  )}
                >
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
              )}
            </section>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            {visible.playerStandings && (
            <section className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="text-sm font-semibold">{isFinished ? 'Final podium' : 'Leaders'}</h2>
                <Button variant="ghost" size="sm" onClick={() => handleTabChange('standings')}>
                  Full standings
                </Button>
              </div>
              {leaders.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  Standings appear once round results are entered.
                </p>
              ) : (
                <div className="divide-y">
                  {leaders.map((row) => (
                    <div
                      key={row.playerId}
                      className={cn(
                        'flex items-center justify-between gap-3 px-4 py-3',
                        row.rank === 1 && 'bg-primary/[0.04]'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-bold tabular-nums',
                            row.rank === 1
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-foreground'
                          )}
                        >
                          {row.rank}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={`/t/${tournament.slug}/players/${row.playerId}`}
                            className="break-words text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {row.playerName}
                          </Link>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {row.wins}W · {row.draws}D · {row.losses}L
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums">{row.score} pts</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}

            <section className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h2 className="text-sm font-semibold">
                  Round {tournament.current_round || 1} boards
                </h2>
                <Button variant="ghost" size="sm" onClick={() => handleTabChange('pairings')}>
                  All pairings
                </Button>
              </div>
              <div className="p-3">
                <PublicPairings
                  rounds={publicRounds}
                  currentRound={tournament.current_round}
                  limit={4}
                  hideRoundTabs
                />
              </div>
            </section>
          </div>
          </>
          )}
          {staff.length > 0 && (
            <section className="mt-5 rounded-xl border bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Tournament staff</h2>
              <div className="flex flex-col gap-4">
                {staff.map((group) => (
                  <div key={group.title}>
                    {group.title && <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group.title}</h3>}
                    <dl className="grid gap-3 sm:grid-cols-3">
                      {group.people.map((person) => (
                        <div key={person.name + person.role}>
                          <dt className="break-words text-sm font-semibold">{person.name}</dt>
                          {person.role && <dd className="text-xs text-muted-foreground">{person.role}</dd>}
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            </section>
          )}
        </TabsContent>

        <TabsContent value="pairings">
          {team ? (
            <PublicTeamMatches
              rounds={publicRounds}
              currentRound={tournament.current_round}
              teams={team.teams}
              teamByPlayer={team.teamByPlayer}
              tournamentId={tournament.id}
              pendingReports={tournament.settings?.pendingResultReports}
            />
          ) : (
            <PublicPairings
              rounds={publicRounds}
              currentRound={tournament.current_round}
              tournamentId={tournament.id}
              pendingReports={tournament.settings?.pendingResultReports}
            />
          )}
        </TabsContent>

        <TabsContent value="standings">
          {(() => {
            const after = `after round ${publicRounds[publicRounds.length - 1]?.number ?? 0}`;
            const present = `/t/${tournament.slug}/display?show=`;
            const teamTable = team && visible.standings && (
              <div className="flex flex-col gap-2">
              <StandingsDownloads
                sheet={teamSheet(tournament.name, `Team standings ${after}`, team.standings)}
                filename={`${tournament.slug}-team-standings`}
                presentHref={`${present}teams`}
              />
              <div className="overflow-x-auto rounded-xl border bg-card">
                <PublicTeamStandings
                  standings={team.standings}
                  teams={team.teams}
                  rounds={publicRounds.map((r) => r.number)}
                  results={team.results}
                />
              </div>
              </div>
            );
            const playerTable = visible.playerStandings && (
              <div className="flex flex-col gap-2">
              <StandingsDownloads
                sheet={playerSheet(
                  tournament.name,
                  `Player standings ${after}`,
                  standings,
                  tournament.settings?.tieBreaks,
                  team ? (id) => team.teams.find((t) => t.id === team.teamByPlayer[id])?.name : undefined
                )}
                filename={`${tournament.slug}-player-standings`}
                presentHref={`${present}players`}
              />
              <div className="overflow-x-auto rounded-xl border bg-card">
                <StandingsTable
                  standings={standings}
                  tournamentSlug={tournament.slug}
                  tieBreaks={tournament.settings?.tieBreaks}
                  games={visible.results ? allGames : []}
                />
              </div>
              </div>
            );
            // Tabs only when there is something to switch between.
            if (!teamTable || !playerTable) return teamTable || playerTable;
            return (
              <Tabs defaultValue="team">
                <TabsList aria-label="Standings" className="mb-2">
                  <TabsTrigger value="team" className="px-4">
                    Team
                  </TabsTrigger>
                  <TabsTrigger value="player" className="px-4">
                    Player
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="team">{teamTable}</TabsContent>
                <TabsContent value="player">{playerTable}</TabsContent>
              </Tabs>
            );
          })()}
        </TabsContent>

        <TabsContent value="crosstable">
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Crosstable standings={standings} games={allGames} totalRounds={tournament.total_rounds} />
          </div>
        </TabsContent>

        <TabsContent value="players">
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Seed</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="tabular-nums">Rating</TableHead>
                  {team ? (
                    <>
                      <TableHead>Team</TableHead>
                      <TableHead>Institute › Club</TableHead>
                    </>
                  ) : (
                    <TableHead>Club / Federation</TableHead>
                  )}
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {players.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-semibold tabular-nums">#{p.seed}</TableCell>
                    <TableCell>
                      <Link
                        href={`/t/${tournament.slug}/players/${p.id}`}
                        className="font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        {p.name}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums">{p.rating || '-'}</TableCell>
                    {team ? (
                      (() => {
                        const mine = team.teams.find((t) => t.id === team.teamByPlayer[p.id]);
                        return (
                          <>
                            <TableCell>{mine?.name ?? '-'}</TableCell>
                            <TableCell>{affiliationLabel(mine) || '-'}</TableCell>
                          </>
                        );
                      })()
                    ) : (
                      <TableCell>{p.club || '-'}</TableCell>
                    )}
                    <TableCell>
                      <Badge variant={p.status === 'active' ? 'secondary' : 'destructive'}>
                        {p.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="info">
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
        </TabsContent>
      </Tabs>

      <ExportShareModal
        opened={shareModalOpened}
        onClose={() => setShareModalOpened(false)}
        tournamentSlug={tournament.slug}
        tournamentName={tournament.name}
      />
    </div>
  );
}
