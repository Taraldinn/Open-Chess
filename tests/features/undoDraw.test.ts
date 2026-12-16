import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';
import { createClient } from '@/lib/supabase/server';
import { undoDrawAction } from '@/lib/actions/rounds';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe('undoing a draw', () => {
  it('removes the round, its games and what was stored about it', async () => {
    const fake = createFakeSupabase({
      tables: {
        tournaments: [
          {
            id: 'T',
            status: 'running',
            current_round: 1,
            settings: {
              roundPairingMethods: { '1': 'team_swiss' },
              pendingResultReports: { g1: {} },
              roundUnavailable: { '1': ['p9'] },
            },
          },
        ],
        rounds: [{ id: 'r1', tournament_id: 'T', number: 1, status: 'published' }],
        games: [{ id: 'g1', tournament_id: 'T', round_id: 'r1', result: 'unplayed' }],
      },
    });
    (vi.mocked(createClient) as any).mockResolvedValue(fake.client);

    await undoDrawAction('T');

    expect(fake.tables.games).toEqual([]);
    expect(fake.tables.rounds).toEqual([]);
    expect(fake.tables.tournaments[0]).toMatchObject({ status: 'draft', current_round: 0 });
    expect(fake.tables.tournaments[0].settings).toEqual({
      roundPairingMethods: {},
      pendingResultReports: {},
      roundUnavailable: { '1': ['p9'] },
    });
  });
});
