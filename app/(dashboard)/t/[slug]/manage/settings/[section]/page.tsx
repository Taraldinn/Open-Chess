import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ChevronLeftIcon } from 'lucide-react';
import { getTournamentBySlugAction } from '@/lib/actions/tournaments';
import { verifyUserIsTournamentAdmin } from '@/lib/actions/authGuards';
import { createClient } from '@/lib/supabase/server';
import { publicFeatures } from '@/lib/publicFeatures';
import { TournamentManageHeader } from '@/components/tournament/TournamentManageHeader';
import { buttonVariants } from '@/components/ui/button';
import { SettingsManagementClient } from '../SettingsManagementClient';
import { DeleteTournamentCard } from '../DeleteTournamentCard';
import { FlagsForm } from '../FlagsForm';
import { LandingForm } from '../LandingForm';
import { SECTIONS } from '../sections';

interface Props {
  params: Promise<{ slug: string; section: string }>;
}

export default async function ConfigurationSectionPage({ params }: Props) {
  const { slug, section } = await params;
  const meta = SECTIONS.find((s) => s.id === section);
  if (!meta) notFound();
  if (!(await verifyUserIsTournamentAdmin(slug))) redirect(`/t/${slug}?error=unauthorized`);
  const tournament = await getTournamentBySlugAction(slug);
  if (!tournament) notFound();

  const settings = (tournament.settings ?? {}) as any;
  const shown = publicFeatures(settings);
  let body: React.ReactNode;

  if (meta.id === 'public') {
    body = (
      <FlagsForm
        tournamentId={tournament.id}
        options={[
          { key: 'publicDraws', label: 'Release the draw', help: 'Visitors see the pairings of published rounds.', value: shown.draws },
          { key: 'publicResults', label: 'Release results', help: 'Visitors see the result of each board and a results page per round.', value: shown.results },
          { key: 'publicStandings', label: tournament.format === 'team_swiss' ? 'Release the team tab' : 'Release standings', help: 'Visitors see the standings.', value: shown.standings },
          ...(tournament.format === 'team_swiss'
            ? [{ key: 'publicPlayerStandings' as const, label: 'Release the player tab', help: 'Individual player standings and cross table. Keep off until you announce them.', value: shown.playerStandings }]
            : []),
          { key: 'publicParticipants', label: 'Release the participants list', help: 'Visitors see the teams, players and player pages.', value: shown.participants },
        ]}
      />
    );
  } else if (meta.id === 'landing') {
    body = <LandingForm tournamentId={tournament.id} slug={slug} initial={settings.landing ?? null} />;
  } else if (meta.id === 'notifications') {
    body = (
      <FlagsForm
        tournamentId={tournament.id}
        options={[
          {
            key: 'autoRoundEmails',
            label: 'Email players automatically',
            help: 'Off by default: send from the round page with Email draw or Email results. When on, the draw goes out on publish and results when a round completes.',
            value: settings.autoRoundEmails === true,
          },
        ]}
      />
    );
  } else if (meta.id === 'danger') {
    const supabase = (await createClient()) as any;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    body =
      user && tournament.owner_id === user.id ? (
        <DeleteTournamentCard tournamentId={tournament.id} tournamentName={tournament.name} />
      ) : (
        <p className="text-sm text-muted-foreground">Only the tournament owner can delete it.</p>
      );
  } else {
    body = (
      <SettingsManagementClient
        section={meta.id}
        tournament={{
          id: tournament.id,
          slug: tournament.slug,
          name: tournament.name,
          description: tournament.description ?? null,
          format: tournament.format,
          visibility: tournament.visibility,
          total_rounds: tournament.total_rounds,
          current_round: tournament.current_round,
          time_control: tournament.time_control ?? null,
          venue: tournament.venue ?? null,
          start_date: tournament.start_date ?? null,
          settings,
        }}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6">
      <TournamentManageHeader
        name={tournament.name}
        slug={tournament.slug}
        format={tournament.format}
        status={tournament.status}
        currentRound={tournament.current_round}
        totalRounds={tournament.total_rounds}
      />
      <Link href={`/t/${slug}/manage/settings`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        <ChevronLeftIcon className="size-4" /> Back to configuration
      </Link>
      <h2 className="my-4 text-xl font-bold tracking-tight">{meta.title}</h2>
      {body}
    </div>
  );
}
