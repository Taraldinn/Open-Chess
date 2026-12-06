import { notFound } from 'next/navigation';
import { CrownIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { CaptainFlagBar } from '@/components/teams/CaptainFlagBar';
import { createClient } from '@/lib/supabase/server';
import { summarizeRoster } from '@/lib/teams/roster';

interface Props {
  params: Promise<{ slug: string; token: string }>;
}

export default async function CaptainPage({ params }: Props) {
  const { slug, token } = await params;
  const supabase = (await createClient()) as any;

  const { data: resolved } = await supabase.rpc('resolve_captain_token', { p_token: token });
  const match = Array.isArray(resolved) ? resolved[0] : resolved;
  if (!match) notFound();

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, name, slug, settings')
    .eq('id', match.tournament_id)
    .single();
  if (!tournament || tournament.slug !== slug) notFound();

  const { data: team } = await supabase.from('teams').select('*').eq('id', match.team_id).single();
  if (!team) notFound();

  const teamFlag = (tournament.settings as any)?.teamFlags?.[team.id] ?? null;

  const { data: players } = await supabase
    .from('players')
    .select('id, name, rating, team_role')
    .eq('team_id', team.id)
    .order('created_at', { ascending: true });

  const roster = (players ?? []) as { id: string; name: string; rating: number | null; team_role: 'regular' | 'substitute' }[];
  const summary = summarizeRoster(roster);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <p className="text-sm text-muted-foreground">{tournament.name}</p>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">
          {teamFlag ? `${teamFlag} ` : ''}
          {team.name}
        </h1>
        <CaptainFlagBar token={token} initialFlag={teamFlag} />
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Captain view. Lineup submission opens when the organizer starts a round.
      </p>

      <Card className="gap-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Roster</h2>
          <Badge variant="secondary">
            {summary.regular}/4 regular · {summary.substitutes}/2 substitutes
          </Badge>
        </div>
        <ul className="flex flex-col divide-y rounded-lg border">
          {roster.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                {p.name}
                {team.captain_player_id === p.id && <CrownIcon className="size-3.5 text-muted-foreground" />}
                {p.rating ? <span className="text-xs font-normal text-muted-foreground">({p.rating})</span> : null}
              </span>
              <Badge variant={p.team_role === 'regular' ? 'default' : 'outline'}>
                {p.team_role === 'regular' ? 'Regular' : 'Substitute'}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
