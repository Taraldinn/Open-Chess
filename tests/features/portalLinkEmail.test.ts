import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient, mockAssertTournamentAdmin, mockSend, mockConfigured } = vi.hoisted(
  () => ({
    mockCreateClient: vi.fn(),
    mockAssertTournamentAdmin: vi.fn(),
    mockSend: vi.fn(),
    mockConfigured: vi.fn(),
  })
);

vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: mockAssertTournamentAdmin }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/utils/origin', () => ({ getRequestOrigin: async () => 'https://site.test' }));
vi.mock('@/lib/email/smtp', () => ({
  isSmtpConfigured: mockConfigured,
  sendSmtpEmail: mockSend,
}));

import {
  emailPlayerPortalLinksAction,
  getPlayerEmailIdsAction,
} from '@/lib/actions/notifications';

const TID = '11111111-1111-4111-8111-111111111111';
const OTHER = '99999999-1111-4111-8111-111111111111';
const P1 = '21111111-1111-4111-8111-111111111111';
const P2 = '22222222-1111-4111-8111-111111111111';
const P3 = '23333333-1111-4111-8111-111111111111';
const FOREIGN = '24444444-1111-4111-8111-111111111111';

function setup(failures: { table: string; op: 'select'; message: string }[] = []) {
  const fake = createFakeSupabase({
    failures,
    tables: {
      players: [
        { id: P1, tournament_id: TID, name: 'Ada' },
        { id: P2, tournament_id: TID, name: 'Bo' },
        { id: P3, tournament_id: TID, name: 'Cy' },
        { id: FOREIGN, tournament_id: OTHER, name: 'Zed' },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, player_id: P1, email: 'ada@x.com' },
        { id: 'c2', tournament_id: TID, player_id: P2, email: 'bo@x.com' },
        { id: 'c3', tournament_id: OTHER, player_id: FOREIGN, email: 'zed@x.com' },
      ],
      player_portal_tokens: [{ player_id: P1, tournament_id: TID, token: 'pt_ada' }],
    },
  });
  mockCreateClient.mockResolvedValue(fake.client);
  mockAssertTournamentAdmin.mockResolvedValue({
    user: { id: 'admin-1' },
    tournament: { id: TID, slug: 'open', name: 'Open' },
  });
  return fake;
}

describe('emailPlayerPortalLinksAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockSend.mockResolvedValue({ sent: true });
  });

  it('sends one email per player with the correct portal URL', async () => {
    const fake = setup();
    const res = await emailPlayerPortalLinksAction(TID, [P1, P2]);
    expect(res.sent).toBe(2);
    const byTo = Object.fromEntries(mockSend.mock.calls.map((c) => [c[0].to, c[0].html]));
    expect(byTo['ada@x.com']).toContain('https://site.test/t/open/my/pt_ada');
    const boToken = fake.tables.player_portal_tokens.find((t) => t.player_id === P2)!.token;
    expect(byTo['bo@x.com']).toContain(`https://site.test/t/open/my/${boToken}`);
  });

  it('skips players with no email and counts them', async () => {
    setup();
    const res = await emailPlayerPortalLinksAction(TID, [P1, P3]);
    expect(res.sent).toBe(1);
    expect(res.skippedNoEmail).toBe(1);
  });

  it('rejects player ids from another tournament', async () => {
    setup();
    await expect(emailPlayerPortalLinksAction(TID, [P1, FOREIGN])).rejects.toThrow(
      /not in this tournament/i
    );
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('sends nothing and reports smtpConfigured false when SMTP is unset', async () => {
    setup();
    mockConfigured.mockReturnValue(false);
    const res = await emailPlayerPortalLinksAction(TID, [P1]);
    expect(res).toMatchObject({ sent: 0, smtpConfigured: false });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('reports failed sends and keeps going', async () => {
    setup();
    mockSend.mockImplementation(async ({ to }: { to: string }) =>
      to === 'ada@x.com' ? { sent: false, error: 'rejected' } : { sent: true }
    );
    const res = await emailPlayerPortalLinksAction(TID, [P1, P2]);
    expect(res.sent).toBe(1);
    expect(res.failed).toEqual([{ to: 'ada@x.com', error: 'rejected' }]);
  });

  it('rejects non-admin', async () => {
    setup();
    mockAssertTournamentAdmin.mockRejectedValue(new Error('Unauthorized'));
    await expect(emailPlayerPortalLinksAction(TID, [P1])).rejects.toThrow('Unauthorized');
    await expect(getPlayerEmailIdsAction(TID)).rejects.toThrow('Unauthorized');
  });

  it('treats a stored contact that is not a single valid address as no email', async () => {
    const fake = setup();
    fake.tables.participant_contacts.find((c) => c.player_id === P1)!.email =
      'ada@x.com, attacker@evil.test';
    const res = await emailPlayerPortalLinksAction(TID, [P1]);
    expect(res.sent).toBe(0);
    expect(res.skippedNoEmail).toBe(1);
    expect(mockSend).not.toHaveBeenCalled();
  });
});

describe('getPlayerEmailIdsAction', () => {
  it('returns ids of this tournament players that have an email', async () => {
    setup();
    mockAssertTournamentAdmin.mockResolvedValue({ user: { id: 'a' }, tournament: { id: TID } });
    const ids = await getPlayerEmailIdsAction(TID);
    expect(ids.sort()).toEqual([P1, P2].sort());
  });

  it('returns an empty list when the contacts lookup fails, so the players page still loads', async () => {
    setup([{ table: 'participant_contacts', op: 'select', message: 'relation does not exist' }]);
    mockAssertTournamentAdmin.mockResolvedValue({ user: { id: 'a' }, tournament: { id: TID } });
    await expect(getPlayerEmailIdsAction(TID)).resolves.toEqual([]);
  });
});
