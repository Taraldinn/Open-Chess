import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ChevronRightIcon } from 'lucide-react';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { SECTIONS } from './sections';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ConfigurationPage({ params }: Props) {
  const { slug } = await params;
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />
      <h2 className="mb-4 text-xl font-bold tracking-tight">Configuration</h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <Link
              href={`/t/${slug}/manage/settings/${s.id}`}
              className="flex h-full items-center gap-4 rounded-lg border bg-card p-4 hover:bg-muted/40"
            >
              <span className="text-xl" aria-hidden="true">
                {s.icon}
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{s.title}</span>
                <span className="block text-sm text-muted-foreground">{s.help}</span>
              </span>
              <ChevronRightIcon className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
