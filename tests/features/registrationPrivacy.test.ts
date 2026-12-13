import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: vi.fn() }));

import { submitRegistrationAction, submitTeamRegistrationAction } from '@/lib/actions/registrations';

const TID = '11111111-1111-4111-8111-111111111111';
let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  fake = createFakeSupabase({
    tables: { tournaments: [{ id: TID, slug: 'open', format: 'team_swiss', settings: {} }] },
  });
  mockCreateClient.mockResolvedValue({ ...fake.client, rpc: async () => ({ data: false, error: null }) });
});

describe('public registration', () => {
  it('writes nothing about an applicant into the publicly readable settings', async () => {
    const res = await submitRegistrationAction({ tournamentSlug: 'open', name: 'Ada', phone: '01700' });
    expect(res.success).toBe(true);
    expect(fake.tables.tournaments[0].settings).toEqual({});
  });

  it('keeps team captain contacts out of settings', async () => {
    const res = await submitTeamRegistrationAction({
      tournamentSlug: 'open',
      teamName: 'Rooks',
      captainEmail: 'c@x.com',
      captainPhone: '01700',
      players: [1, 2, 3, 4].map((n) => ({ name: `P${n}`, email: `p${n}@x.com`, role: 'regular' as const })),
    });
    expect(res.success).toBe(true);
    expect(fake.tables.tournaments[0].settings).toEqual({});
    expect(fake.tables.tournament_registrations).toHaveLength(1);
  });
});
