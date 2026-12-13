import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { ManageSidebar } from '@/components/tournament/ManageSidebar';

interface Props {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

/** Admin shell: a sidebar with Setup and one group per round, beside the page. */
export default async function ManageLayout({ children, params }: Props) {
  const { slug } = await params;
  // Each page does its own auth redirect; only draw the menu for organisers.
  const isAdmin = await verifyUserIsTournamentAdmin(slug);
  const tournament = isAdmin ? await getTournamentBySlugAction(slug) : null;
  if (!tournament) return <>{children}</>;

  const rounds = ((tournament.rounds ?? []) as Array<{ number: number; status: string }>).map((r) => ({
    number: r.number,
    status: r.status,
  }));

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row">
      <ManageSidebar
        slug={slug}
        name={tournament.name}
        isTeam={tournament.format === 'team_swiss'}
        rounds={rounds}
        currentRound={tournament.current_round ?? 0}
        totalRounds={tournament.total_rounds ?? 0}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
