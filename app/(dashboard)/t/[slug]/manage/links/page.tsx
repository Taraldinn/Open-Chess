import { notFound, redirect } from 'next/navigation';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { getPlayerPortalTokensMapAction } from '@/lib/actions/notifications';
import { createClient } from '@/lib/supabase/server';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { LinksClient } from './LinksClient';

interface Props {
  params: Promise<{ slug: string }>;
}

export default async function PrivateLinksPage({ params }: Props) {
  const { slug } = await params;
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const supabase = (await createClient()) as any;
  const { data: teams } = await supabase.from('teams').select('id, name').eq('tournament_id', tournament.id);
  const teamName = new Map<string, string>((teams ?? []).map((t: any) => [t.id, t.name]));
  const tokens = await getPlayerPortalTokensMapAction(tournament.id);
  const players = ((tournament.players || []) as any[])
    .filter((p) => p.status !== 'withdrawn')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ id: p.id as string, name: p.name as string, team: teamName.get(p.team_id) ?? '', token: tokens[p.id] ?? null }));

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
      <LinksClient tournamentId={tournament.id} slug={slug} players={players} />
    </div>
  );
}
