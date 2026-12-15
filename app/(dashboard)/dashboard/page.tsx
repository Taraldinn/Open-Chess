import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getTournamentsAction } from '@/lib/actions/tournaments';
import { getMyArbiterInvitesAction } from '@/lib/actions/arbiters';
import { PendingInvites } from './PendingInvites';

export const revalidate = 0;

function StatusLabel({ status }: { status: string }) {
  if (status === 'running') return <Badge>Live</Badge>;
  const label =
    status === 'registration' ? 'Registration' : status === 'finished' ? 'Finished' : 'Draft';
  return <span className="text-sm text-muted-foreground">{label}</span>;
}

const formatLabel = (format: string) => format.replace(/_/g, ' ');
const sectionFor = (format: string) => (format === 'team_swiss' ? 'teams' : 'players');

export default async function DashboardPage() {
  const [tournaments, invites] = await Promise.all([getTournamentsAction(), getMyArbiterInvitesAction()]);
  const liveTournaments = tournaments.filter((t) => t.status === 'running' || t.status === 'registration');
  const archiveTournaments = tournaments.filter((t) => t.status !== 'running' && t.status !== 'registration');

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Tournaments</h1>
        <Link href="/t/new" className={buttonVariants()}>
          New tournament
        </Link>
      </div>

      <PendingInvites invites={invites} />

      {tournaments.length === 0 ? (
        <div className="py-12">
          <h2 className="text-lg font-semibold">No tournaments yet</h2>
          <p className="mb-4 mt-1 max-w-md text-sm text-muted-foreground">
            Create a Swiss, Round Robin, Team Swiss or Knockout event to start pairing.
          </p>
          <Link href="/t/new" className={buttonVariants()}>
            Create tournament
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {liveTournaments.length > 0 && (
            <section aria-labelledby="active-events-heading" className="flex flex-col gap-3">
              <h2 id="active-events-heading" className="text-sm font-semibold">
                Active ({liveTournaments.length})
              </h2>
              <ul className="divide-y rounded-lg border">
                {liveTournaments.map((t) => (
                  <li
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold leading-snug">{t.name}</h3>
                        <StatusLabel status={t.status} />
                      </div>
                      <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                        <span className="capitalize">{formatLabel(t.format)}</span>
                        {' · '}Round {t.current_round} / {t.total_rounds}
                        {t.time_control ? ` · ${t.time_control}` : ''}
                        {t.userRole && t.userRole !== 'owner' ? ' · Co-arbiter' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/t/${t.slug}/manage/rounds`}
                        className={buttonVariants({ size: 'sm' })}
                      >
                        Rounds &amp; results
                      </Link>
                      <Link
                        href={`/t/${t.slug}/manage/${sectionFor(t.format)}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        {t.format === 'team_swiss' ? 'Teams' : 'Players'}
                      </Link>
                      <Link
                        href={`/t/${t.slug}`}
                        target="_blank"
                        className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                      >
                        Public page
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {archiveTournaments.length > 0 && (
            <section aria-labelledby="all-events-heading" className="flex flex-col gap-3">
              <h2 id="all-events-heading" className="text-sm font-semibold">
                {liveTournaments.length > 0 ? 'Drafts & completed' : 'All tournaments'} (
                {archiveTournaments.length})
              </h2>

              {/* Phone: stacked rows */}
              <ul className="divide-y rounded-lg border md:hidden">
                {archiveTournaments.map((t) => (
                  <li key={t.id} className="flex flex-col gap-3 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold leading-snug">{t.name}</h3>
                        <StatusLabel status={t.status} />
                      </div>
                      <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                        <span className="capitalize">{formatLabel(t.format)}</span>
                        {' · '}Round {t.current_round} / {t.total_rounds}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href={`/t/${t.slug}/manage/${sectionFor(t.format)}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' h-10 flex-1'}
                      >
                        Manage
                      </Link>
                      <Link
                        href={`/t/${t.slug}`}
                        target="_blank"
                        className={buttonVariants({ variant: 'ghost', size: 'sm' }) + ' h-10'}
                      >
                        Public page
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Desktop: table */}
              <div className="hidden overflow-hidden rounded-lg border md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tournament</TableHead>
                      <TableHead>Format</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="tabular-nums">Round</TableHead>
                      <TableHead>Time control</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {archiveTournaments.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <div className="font-semibold">{t.name}</div>
                          {t.userRole && t.userRole !== 'owner' && (
                            <span className="text-xs text-muted-foreground">Co-arbiter</span>
                          )}
                        </TableCell>
                        <TableCell className="capitalize text-muted-foreground">
                          {formatLabel(t.format)}
                        </TableCell>
                        <TableCell>
                          <StatusLabel status={t.status} />
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {t.current_round} / {t.total_rounds}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {t.time_control || 'Standard'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={`/t/${t.slug}/manage/${sectionFor(t.format)}`}
                              className={buttonVariants({ variant: 'outline', size: 'sm' })}
                            >
                              Manage
                            </Link>
                            <Link
                              href={`/t/${t.slug}`}
                              target="_blank"
                              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                              aria-label={`Open public page for ${t.name}`}
                            >
                              Public page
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
