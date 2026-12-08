import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient, mockAssertTournamentAdmin } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockAssertTournamentAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({
  assertTournamentAdmin: mockAssertTournamentAdmin,
}));

import {
  acceptAllRegistrationsAction,
  acceptRegistrationAction,
  getTournamentRegistrationsAction,
  submitRegistrationAction,
} from '@/lib/actions/registrations';

const TID = '11111111-1111-4111-8111-111111111111';

function setup(extra: Record<string, any[]> = {}, reverseInsertReturn: string[] = []) {
  const fake = createFakeSupabase({
    reverseInsertReturn,
    tables: {
      tournaments: [{ id: TID, name: 'Open', slug: 'open', status: 'draft', settings: {} }],
      ...extra,
    },
  });
  mockCreateClient.mockResolvedValue(fake.client);
  mockAssertTournamentAdmin.mockResolvedValue({ user: { id: 'admin-1' }, tournament: { id: TID, slug: 'open' } });
  return fake;
}

describe('registration email capture', () => {
  beforeEach(() => vi.clearAllMocks());

  it('submit stores email in participant_contacts and not in registration row or settings fallback', async () => {
    const fake = setup();
    const res = await submitRegistrationAction({
      tournamentSlug: 'open',
      name: 'Ada',
      email: 'ada@example.com',
    });
    expect(res.success).toBe(true);
    const reg = fake.tables.tournament_registrations[0];
    expect(reg.email).toBeNull();
    expect(fake.tables.participant_contacts).toHaveLength(1);
    expect(fake.tables.participant_contacts[0]).toMatchObject({
      tournament_id: TID,
      registration_id: reg.id,
      email: 'ada@example.com',
    });
    const pending = fake.tables.tournaments[0].settings.pendingRegistrations;
    expect(JSON.stringify(pending)).not.toContain('ada@example.com');
  });

  it('submit without email creates no contact row', async () => {
    const fake = setup();
    await submitRegistrationAction({ tournamentSlug: 'open', name: 'Bo', email: '' });
    expect(fake.tables.participant_contacts ?? []).toHaveLength(0);
  });

  it('accept links contact to new player id', async () => {
    const fake = setup({
      tournament_registrations: [
        { id: 'reg-1', tournament_id: TID, name: 'Ada', rating: 1500, club: null, status: 'pending', email: null },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, registration_id: 'reg-1', player_id: null, email: 'ada@example.com' },
      ],
    });
    await acceptRegistrationAction(TID, 'reg-1');
    const player = fake.tables.players[0];
    expect(fake.tables.participant_contacts[0].player_id).toBe(player.id);
  });

  it('acceptAll links each contact to its own player', async () => {
    const fake = setup({
      tournament_registrations: [
        { id: 'reg-1', tournament_id: TID, name: 'Ada', status: 'pending', created_at: '2026-01-01' },
        { id: 'reg-2', tournament_id: TID, name: 'Bo', status: 'pending', created_at: '2026-01-02' },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, registration_id: 'reg-1', player_id: null, email: 'ada@example.com' },
        { id: 'c2', tournament_id: TID, registration_id: 'reg-2', player_id: null, email: 'bo@example.com' },
      ],
    });
    await acceptAllRegistrationsAction(TID);
    for (const c of fake.tables.participant_contacts) {
      const reg = fake.tables.tournament_registrations.find((r) => r.id === c.registration_id)!;
      const player = fake.tables.players.find((p) => p.id === c.player_id)!;
      expect(player.name).toBe(reg.name);
    }
  });

  it('acceptAll links each contact to the right player even if inserted rows come back in a different order', async () => {
    const fake = setup(
      {
        tournament_registrations: [
          { id: 'reg-1', tournament_id: TID, name: 'Ada', status: 'pending', created_at: '2026-01-01' },
          { id: 'reg-2', tournament_id: TID, name: 'Bo', status: 'pending', created_at: '2026-01-02' },
        ],
        participant_contacts: [
          { id: 'c1', tournament_id: TID, registration_id: 'reg-1', player_id: null, email: 'ada@example.com' },
          { id: 'c2', tournament_id: TID, registration_id: 'reg-2', player_id: null, email: 'bo@example.com' },
        ],
      },
      ['players']
    );
    await acceptAllRegistrationsAction(TID);
    for (const c of fake.tables.participant_contacts) {
      const reg = fake.tables.tournament_registrations.find((r) => r.id === c.registration_id)!;
      const player = fake.tables.players.find((p) => p.id === c.player_id)!;
      expect(player.name).toBe(reg.name);
    }
  });

  it('getTournamentRegistrationsAction returns email from contacts', async () => {
    setup({
      tournament_registrations: [
        { id: 'reg-1', tournament_id: TID, name: 'Ada', status: 'pending', email: null, created_at: '2026-01-01' },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, registration_id: 'reg-1', player_id: null, email: 'ada@example.com' },
      ],
    });
    const regs = await getTournamentRegistrationsAction(TID);
    expect(regs[0].email).toBe('ada@example.com');
  });
});
