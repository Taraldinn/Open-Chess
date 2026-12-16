import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';
import { createClient } from '@/lib/supabase/server';
import { updateTeamDetailsAction, updateTeamPlayerAction } from '@/lib/actions/teams';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: vi.fn() }));

const mockCreateClient = vi.mocked(createClient) as any;
const TEAM = '00000000-0000-4000-8000-000000000001';
let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  fake = createFakeSupabase({
    tables: {
      tournaments: [{ id: 'T', format: 'team_swiss' }],
      teams: [{ id: TEAM, tournament_id: 'T', name: 'Old', seed: 3, club_id: 'c0' }],
      players: [{ id: 'p1', tournament_id: 'T', name: 'Ann', rating: 1500 }],
      participant_contacts: [{ player_id: 'p1', tournament_id: 'T', email: 'ann@example.com' }],
      institutes: [],
      clubs: [],
    },
  });
  mockCreateClient.mockResolvedValue(fake.client);
});

describe('editing a team', () => {
  it('saves name, seed and clears the club when left blank', async () => {
    await updateTeamDetailsAction(TEAM, { name: 'New name', seed: 1, institute: '', club: '' });
    expect(fake.tables.teams[0]).toMatchObject({ name: 'New name', seed: 1, club_id: null });
  });

  it('changes nothing when an institute has no club', async () => {
    await expect(
      updateTeamDetailsAction(TEAM, { name: 'New name', seed: 1, institute: 'Uni', club: '' })
    ).rejects.toThrow('club name');
    expect(fake.tables.teams[0].name).toBe('Old');
  });

  it('edits a player and removes a blanked email', async () => {
    await updateTeamPlayerAction('p1', { name: 'Anne', rating: null, email: '' });
    expect(fake.tables.players[0]).toMatchObject({ name: 'Anne', rating: null });
    expect(fake.tables.participant_contacts).toHaveLength(0);
  });
});
