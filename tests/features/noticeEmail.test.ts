import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';
import { sendNoticeSchema } from '@/lib/validations/notifications';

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
  getNoticeAudienceInfoAction,
  sendTournamentNoticeAction,
} from '@/lib/actions/notifications';

const TID = '11111111-1111-4111-8111-111111111111';
const P1 = '21111111-1111-4111-8111-111111111111';
const P2 = '22222222-1111-4111-8111-111111111111';
const P3 = '23333333-1111-4111-8111-111111111111';

function setup(failures: { table: string; op: 'select'; message: string }[] = []) {
  const fake = createFakeSupabase({
    failures,
    tables: {
      tournaments: [{ id: TID, slug: 'open', name: 'Open' }],
      players: [
        { id: P1, tournament_id: TID, name: 'Ada' },
        { id: P2, tournament_id: TID, name: 'Bo' },
        { id: P3, tournament_id: TID, name: 'Cy' },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, player_id: P1, registration_id: null, email: 'ada@x.com' },
        { id: 'c2', tournament_id: TID, player_id: P2, registration_id: null, email: 'bo@x.com' },
      ],
      push_subscriptions: [
        { id: 's1', tournament_id: TID, player_id: P1, endpoint: 'https://push.test/1', p256dh: 'k', auth: 'a' },
      ],
    },
  });
  mockCreateClient.mockResolvedValue(fake.client);
  mockAssertTournamentAdmin.mockResolvedValue({
    user: { id: 'admin-1' },
    tournament: { id: TID, slug: 'open', name: 'Open' },
  });
  return fake;
}

const sentTo = () => mockSend.mock.calls.map((c) => c[0].to).sort();

describe('sendNoticeSchema email fields', () => {
  const base = { title: 'Hello', body: 'Body text' };

  it('rejects more than 50 extra emails', () => {
    const extra = Array.from({ length: 51 }, (_, i) => `u${i}@x.com`);
    expect(sendNoticeSchema.safeParse({ ...base, extraEmails: extra }).success).toBe(false);
  });

  it('rejects an invalid extra address', () => {
    expect(sendNoticeSchema.safeParse({ ...base, extraEmails: ['nope'] }).success).toBe(false);
  });

  it('defaults emailRule to fallback and accepts a 10000 char body', () => {
    const r = sendNoticeSchema.parse({ ...base, body: 'a'.repeat(10000) });
    expect(r.emailRule).toBe('fallback');
    expect(sendNoticeSchema.safeParse({ ...base, body: 'a'.repeat(10001) }).success).toBe(false);
  });
});

describe('sendTournamentNoticeAction email delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockSend.mockResolvedValue({ sent: true });
  });

  it('fallback sends email only to players without a push subscription', async () => {
    const fake = setup();
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello **all**', emailRule: 'fallback' });
    expect(sentTo()).toEqual(['bo@x.com']);
    expect(res.emailSent).toBe(1);
    // Cy has neither a push subscription nor an address, so nobody can reach them.
    expect(res.emailSkippedNoAddress).toBe(1);
    // Portal link with a freshly created token for Bo.
    const token = fake.tables.player_portal_tokens.find((t) => t.player_id === P2)!.token;
    expect(mockSend.mock.calls[0][0].html).toContain(`https://site.test/t/open/my/${token}`);
  });

  it('all sends to every audience player with an email and counts those without', async () => {
    setup();
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello', emailRule: 'all' });
    expect(sentTo()).toEqual(['ada@x.com', 'bo@x.com']);
    expect(res.emailSkippedNoAddress).toBe(1);
  });

  it('off sends only to extra emails, without a portal link', async () => {
    setup();
    await sendTournamentNoticeAction(TID, {
      title: 'Hi',
      body: 'Hello',
      emailRule: 'off',
      extraEmails: ['guest@x.com'],
    });
    expect(sentTo()).toEqual(['guest@x.com']);
    expect(mockSend.mock.calls[0][0].html).not.toContain('/my/');
  });

  it('selected audience emails only the selected players', async () => {
    setup();
    await sendTournamentNoticeAction(TID, {
      title: 'Hi',
      body: 'Hello',
      emailRule: 'all',
      recipientMode: 'selected',
      playerIds: [P2],
    });
    expect(sentTo()).toEqual(['bo@x.com']);
  });

  it('without SMTP the notice is saved and nothing is sent', async () => {
    const fake = setup();
    mockConfigured.mockReturnValue(false);
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello', emailRule: 'all' });
    expect(res.emailConfigured).toBe(false);
    expect(res.emailSent).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
    expect(fake.tables.tournament_notices).toHaveLength(1);
  });

  it('one failing recipient does not stop the others; email_sent_count equals successes', async () => {
    const fake = setup();
    mockSend.mockImplementation(async ({ to }: { to: string }) =>
      to === 'bo@x.com' ? { sent: false, error: 'mailbox full' } : { sent: true }
    );
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello', emailRule: 'all' });
    expect(res.emailSent).toBe(1);
    expect(res.emailFailed).toEqual([{ to: 'bo@x.com', error: 'mailbox full' }]);
    expect(fake.tables.tournament_notices[0].email_sent_count).toBe(1);
    expect(fake.tables.tournament_notices[0].email_rule).toBe('all');
  });
});

describe('sendTournamentNoticeAction email failure reporting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockSend.mockResolvedValue({ sent: true });
  });

  it('reports emailError and does not claim players have no address when the contacts lookup fails', async () => {
    const fake = setup([{ table: 'participant_contacts', op: 'select', message: 'relation does not exist' }]);
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello', emailRule: 'all' });
    expect(res.emailError).toMatch(/relation does not exist/);
    expect(res.emailSent).toBe(0);
    expect(res.emailSkippedNoAddress).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
    expect(fake.tables.tournament_notices).toHaveLength(1);
  });

  it('has no emailError on a clean send', async () => {
    setup();
    const res = await sendTournamentNoticeAction(TID, { title: 'Hi', body: 'Hello', emailRule: 'all' });
    expect(res.emailError).toBeNull();
  });
});

describe('getNoticeAudienceInfoAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
  });

  it('reports hasEmail and hasPush per player', async () => {
    setup();
    const info = await getNoticeAudienceInfoAction(TID);
    expect(info.smtpConfigured).toBe(true);
    expect(info.players.find((p) => p.id === P1)).toEqual({ id: P1, hasEmail: true, hasPush: true });
    expect(info.players.find((p) => p.id === P3)).toEqual({ id: P3, hasEmail: false, hasPush: false });
  });

  it('rejects non-admin', async () => {
    setup();
    mockAssertTournamentAdmin.mockRejectedValue(new Error('Unauthorized'));
    await expect(getNoticeAudienceInfoAction(TID)).rejects.toThrow('Unauthorized');
  });
});
