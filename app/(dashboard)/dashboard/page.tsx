import Link from 'next/link';
import { CalendarIcon, ExternalLinkIcon, PlusIcon, RadioIcon, ShieldCheckIcon, TimerIcon, TrophyIcon } from 'lucide-react';
import { AnimatedCircularProgressBar } from '@/components/ui/animated-circular-progress-bar';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { BlurFade } from '@/components/ui/blur-fade';
import { Card } from '@/components/ui/card';
import { MagicCard } from '@/components/ui/magic-card';
import { MagicHoverLink, MagicShimmerLink } from '@/components/ui/magic-link-button';
import { ShineBorder } from '@/components/ui/shine-border';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getTournamentsAction } from '@/lib/actions/tournaments';

export const revalidate = 0;

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'running':
      return (
        <Badge className="gap-1 bg-emerald-600 text-white">
          <RadioIcon className="size-3" aria-hidden="true" />
          Live
        </Badge>
      );
    case 'registration':
      return <Badge variant="secondary">Registration</Badge>;
    case 'finished':
      return <Badge variant="outline">Finished</Badge>;
    default:
      return <Badge variant="secondary">Draft</Badge>;
  }
}

export default async function DashboardPage() {
  const tournaments = await getTournamentsAction();
  const liveTournaments = tournaments.filter((t) => t.status === 'running' || t.status === 'registration');
  const archiveTournaments = tournaments.filter((t) => t.status !== 'running' && t.status !== 'registration');

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Arbiter dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Active events at top, drafts and completed tournaments below.
          </p>
        </div>
        <MagicShimmerLink href="/t/new" className="w-full sm:w-auto">
          <PlusIcon className="size-4" />
          New tournament
        </MagicShimmerLink>
      </div>

      {tournaments.length === 0 ? (
        <Card className="my-10 items-center px-6 py-12 text-center">
          <TrophyIcon className="size-10 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-2 text-lg font-semibold">No tournaments yet</h2>
          <p className="mb-4 max-w-md text-sm text-muted-foreground">
            Create your first Swiss, Round Robin, Team Swiss, or Knockout event to start pairing.
          </p>
          <MagicShimmerLink href="/t/new" size="lg">
            <PlusIcon className="size-4" />
            Create tournament
          </MagicShimmerLink>
        </Card>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Active / Live Events — prominent operational rows */}
          {liveTournaments.length > 0 && (
            <section aria-labelledby="active-events-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 id="active-events-heading" className="text-sm font-semibold">
                  Active &amp; live ({liveTournaments.length})
                </h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {liveTournaments.map((t, idx) => {
                  const pct = t.total_rounds > 0 ? Math.round((t.current_round / t.total_rounds) * 100) : 0;
                  return (
                  <BlurFade key={t.id} delay={0.04 * idx}>
                  <MagicCard className="relative overflow-hidden rounded-xl border bg-card p-5">
                    {t.status === 'running' && (
                      <ShineBorder
                        borderWidth={1.5}
                        duration={12}
                        shineColor={['#10b981', '#0ea5e9', '#f59e0b']}
                      />
                    )}
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={t.status} />
                        <Badge variant="outline" className="capitalize">
                          {t.format.replace(/_/g, ' ')}
                        </Badge>
                        {t.userRole && t.userRole !== 'owner' && (
                          <Badge variant="secondary" className="gap-1 text-[11px]">
                            <ShieldCheckIcon className="size-3" />
                            Co-Arbiter
                          </Badge>
                        )}
                      </div>
                      <AnimatedCircularProgressBar
                        max={100}
                        min={0}
                        value={pct}
                        gaugePrimaryColor="var(--color-primary)"
                        gaugeSecondaryColor="var(--color-muted)"
                        className="size-11 text-[11px]"
                      />
                    </div>

                    <h3 className="text-lg font-bold tracking-tight">{t.name}</h3>
                    {t.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{t.description}</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <CalendarIcon className="size-3.5" />
                        Round {t.current_round} / {t.total_rounds}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <TimerIcon className="size-3.5" />
                        {t.time_control || 'Standard time control'}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 border-t pt-3.5 sm:flex sm:flex-wrap sm:items-center">
                      <MagicShimmerLink
                        href={`/t/${t.slug}/manage/rounds`}
                        size="sm"
                        className="col-span-2 sm:col-span-1"
                      >
                        Rounds &amp; results
                      </MagicShimmerLink>
                      <MagicHoverLink
                        href={`/t/${t.slug}/manage/${t.format === 'team_swiss' ? 'teams' : 'players'}`}
                        size="sm"
                      >
                        {t.format === 'team_swiss' ? 'Teams' : 'Players'}
                      </MagicHoverLink>
                      <Link
                        href={`/t/${t.slug}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' h-10 sm:h-8 sm:ml-auto'}
                      >
                        Live page
                        <ExternalLinkIcon />
                      </Link>
                    </div>
                  </MagicCard>
                  </BlurFade>
                  );
                })}
              </div>
            </section>
          )}

          {/* Drafts & Finished — compact scannable table instead of uniform cards */}
          {archiveTournaments.length > 0 && (
            <section aria-labelledby="all-events-heading" className="flex flex-col gap-3">
              <h2 id="all-events-heading" className="text-sm font-semibold">
                {liveTournaments.length > 0 ? 'Drafts & completed' : 'Tournaments'} ({archiveTournaments.length})
              </h2>
              {/* Mobile tap-friendly list */}
              <div className="divide-y overflow-hidden rounded-xl border bg-card md:hidden">
                {archiveTournaments.map((t) => (
                  <div key={t.id} className="flex flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold">{t.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="capitalize">{t.format.replace(/_/g, ' ')}</span>
                          <span className="tabular-nums">
                            · Round {t.current_round}/{t.total_rounds}
                          </span>
                        </div>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <MagicHoverLink
                        href={`/t/${t.slug}/manage/${t.format === 'team_swiss' ? 'teams' : 'players'}`}
                        size="sm"
                        className="w-full"
                      >
                        Manage
                      </MagicHoverLink>
                      <Link
                        href={`/t/${t.slug}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' h-10 w-full sm:h-8'}
                      >
                        Live page
                        <ExternalLinkIcon />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tournament</TableHead>
                      <TableHead>Format</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="tabular-nums">Round</TableHead>
                      <TableHead>Time control</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {archiveTournaments.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <div className="font-semibold">{t.name}</div>
                          {t.userRole && t.userRole !== 'owner' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-primary">
                              <ShieldCheckIcon className="size-3" />
                              Co-Arbiter
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="capitalize text-muted-foreground">
                          {t.format.replace(/_/g, ' ')}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={t.status} />
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {t.current_round} / {t.total_rounds}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {t.time_control || 'Standard'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <MagicHoverLink
                              href={`/t/${t.slug}/manage/${t.format === 'team_swiss' ? 'teams' : 'players'}`}
                              size="sm"
                            >
                              Manage
                            </MagicHoverLink>
                            <Link
                              href={`/t/${t.slug}`}
                              className={buttonVariants({ variant: 'outline', size: 'icon' })}
                              aria-label={`Open public page for ${t.name}`}
                            >
                              <ExternalLinkIcon />
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
