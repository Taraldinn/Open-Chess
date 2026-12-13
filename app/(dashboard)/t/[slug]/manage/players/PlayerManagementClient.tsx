'use client';

import { useRouter } from 'next/navigation';
import { PlayerList, PlayerItem } from '@/components/players/PlayerList';
import { RegistrationRequestsCard } from '@/components/players/RegistrationRequestsCard';

interface Props {
  tournament: any;
  initialPlayers: PlayerItem[];
}

export function PlayerManagementClient({ tournament, initialPlayers }: Props) {
  const router = useRouter();

  // Draws are made from the round pages, not from setup.
  const goToRounds = () => router.push(`/t/${tournament.slug}/manage/rounds`);

  return (
    <div className="flex flex-col gap-6">
      <RegistrationRequestsCard
        tournamentId={tournament.id}
        tournamentSlug={tournament.slug}
        settings={tournament.settings}
        onPlayerAccepted={() => router.refresh()}
      />

      <PlayerList
        tournamentId={tournament.id}
        tournamentSlug={tournament.slug}
        tournamentStatus={tournament.status}
        currentRound={tournament.current_round}
        initialPlayers={initialPlayers}
        onGoToRounds={goToRounds}
      />
    </div>
  );
}
