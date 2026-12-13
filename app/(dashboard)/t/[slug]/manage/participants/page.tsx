import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { createClient } from '@/lib/supabase/server';
import { loadClubs } from '@/lib/teams/clubs';
import { loadPlayerEmails } from '@/lib/participantContacts';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { buttonVariants } from '@/components/ui/button';
import { ParticipantsClient } from './ParticipantsClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function ParticipantsPage({ params }: Props) {
  const { slug } = await params;
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const supabase = (await createClient()) as any;
  const isTeam = tournament.format === 'team_swiss';
  const [emails, clubs, { data: teams }] = await Promise.all([
    loadPlayerEmails(supabase, tournament.id),
    loadClubs(supabase, tournament.id),
    supabase.from('teams').select('*').eq('tournament_id', tournament.id),
  ]);
  const teamName = new Map<string, string>((teams ?? []).map((t: any) => [t.id, t.name]));
  const clubOfTeam = new Map<string, { institute: string | null; club: string | null } | undefined>(
    (teams ?? []).map((t: any) => [t.id, clubs.get(t.club_id)])
  );
  const players = ((tournament.players || []) as any[])
    .map((p) => ({
      id: p.id as string,
      name: p.name as string,
      team: teamName.get(p.team_id) ?? '',
      institute: clubOfTeam.get(p.team_id)?.institute ?? '',
      club: clubOfTeam.get(p.team_id)?.club ?? '',
      rating: (p.rating ?? null) as number | null,
      email: emails.get(p.id) ?? '',
      withdrawn: p.status === 'withdrawn',
    }))
    .sort((a, b) => a.team.localeCompare(b.team) || a.name.localeCompare(b.name));
  const arbiters = ((tournament.settings as any)?.coArbiters ?? []) as any[];
  const base = `/t/${slug}/manage`;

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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight">Participants</h2>
        <div className="flex flex-wrap gap-2">
          {[
            [`${base}/${isTeam ? 'teams' : 'players'}`, isTeam ? 'Edit teams and import' : 'Edit players and import'],
            [`${base}/arbiters`, 'Arbiters'],
            [`${base}/links`, 'Private URLs'],
            [`${base}/email`, 'Email participants'],
          ].map(([href, label]) => (
            <Link key={href} href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {label}
            </Link>
          ))}
        </div>
      </div>
      <ParticipantsClient
        slug={slug}
        isTeam={isTeam}
        players={players}
        arbiters={arbiters.map((a) => String(a.name || a.displayName || a.email || 'Arbiter'))}
      />
    </div>
  );
}
