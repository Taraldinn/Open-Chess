import type { TournamentSettings } from '@/types/database';

/** What visitors may see. Everything is on unless an organizer switches it off. */
export function publicFeatures(settings?: Partial<TournamentSettings> | null) {
  return {
    draws: settings?.publicDraws !== false,
    results: settings?.publicResults !== false,
    standings: settings?.publicStandings !== false,
    participants: settings?.publicParticipants !== false,
    playerStandings: settings?.publicPlayerStandings !== false,
  };
}
