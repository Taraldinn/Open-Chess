import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient, mockAssertTournamentAdmin, mockSend, mockConfigured, mockFrom } =
  vi.hoisted(() => ({
    mockCreateClient: vi.fn(),
    mockAssertTournamentAdmin: vi.fn(),
    mockSend: vi.fn(),
    mockConfigured: vi.fn(),
    mockFrom: vi.fn(),
  }));

vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: mockAssertTournamentAdmin }));
vi.mock('@/lib/email/smtp', () => ({
  isSmtpConfigured: mockConfigured,
  sendSmtpEmail: mockSend,
  getSmtpFromAddress: mockFrom,
}));

import {
  getEmailParticipantsAction,
  sendParticipantEmailAction,
  sendTestEmailAction,
} from '@/lib/actions/participantEmail';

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
        { id: P1, tournament_id: TID, name: 'Ada', rating: 1800 },
        { id: P2, tournament_id: TID, name: 'Bo', rating: 1500 },
        { id: P3, tournament_id: TID, name: 'Cy', rating: null },
        { id: FOREIGN, tournament_id: OTHER, name: 'Zed', rating: 1000 },
      ],
      participant_contacts: [
        { id: 'c1', tournament_id: TID, player_id: P1, email: 'ada@x.com' },
        { id: 'c2', tournament_id: TID, player_id: P2, email: 'bo@x.com' },
        { id: 'c3', tournament_id: OTHER, player_id: FOREIGN, email: 'zed@x.com' },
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

const base = { subject: 'Hello all', body: 'Message **body**', playerIds: [P1, P2], extraEmails: [] };

describe('getEmailParticipantsAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockFrom.mockReturnValue('Bengal <hi@x.com>');
  });

  it('lists this tournament players with their email or null', async () => {
    setup();
    const res = await getEmailParticipantsAction(TID);
    expect(res.smtpConfigured).toBe(true);
    expect(res.players.map((p) => [p.name, p.email])).toEqual([
      ['Ada', 'ada@x.com'],
      ['Bo', 'bo@x.com'],
      ['Cy', null],
    ]);
  });
});

describe('getEmailParticipantsAction without contacts table', () => {
  it('still lists players and reports the lookup problem', async () => {
    mockConfigured.mockReturnValue(true);
    setup([{ table: 'participant_contacts', op: 'select', message: 'table missing' }]);
    const res = await getEmailParticipantsAction(TID);
    expect(res.players).toHaveLength(3);
    expect(res.players.every((p) => p.email === null)).toBe(true);
    expect(res.contactsError).toBe('table missing');
  });
});

describe('sendParticipantEmailAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockFrom.mockReturnValue('Bengal <hi@x.com>');
    mockSend.mockResolvedValue({ sent: true });
  });

  it('sends one email per selected participant with the reply-to', async () => {
    setup();
    const res = await sendParticipantEmailAction(TID, { ...base, replyTo: 'org@x.com' });
    expect(res).toMatchObject({ sent: 2, skippedNoEmail: 0, smtpConfigured: true });
    expect(mockSend).toHaveBeenCalledTimes(2);
    const first = mockSend.mock.calls[0][0];
    expect(first.replyTo).toBe('org@x.com');
    expect(first.subject).toContain('Hello all');
    expect(first.html).toContain('<strong>body</strong>');
    expect(mockSend.mock.calls.map((c) => c[0].to).sort()).toEqual(['ada@x.com', 'bo@x.com']);
  });

  it('skips players without an email and counts them', async () => {
    setup();
    const res = await sendParticipantEmailAction(TID, { ...base, playerIds: [P1, P3] });
    expect(res.sent).toBe(1);
    expect(res.skippedNoEmail).toBe(1);
  });

  it('rejects players from another tournament', async () => {
    setup();
    await expect(
      sendParticipantEmailAction(TID, { ...base, playerIds: [P1, FOREIGN] })
    ).rejects.toThrow(/not in this tournament/i);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('adds extra addresses, deduplicating against participants', async () => {
    setup();
    const res = await sendParticipantEmailAction(TID, {
      ...base,
      playerIds: [P1],
      extraEmails: ['ADA@x.com', 'guest@x.com'],
    });
    expect(res.sent).toBe(2);
    expect(mockSend.mock.calls.map((c) => c[0].to).sort()).toEqual(['ada@x.com', 'guest@x.com']);
  });

  it('requires at least one recipient', async () => {
    setup();
    await expect(
      sendParticipantEmailAction(TID, { ...base, playerIds: [] })
    ).rejects.toThrow(/recipient/i);
  });

  it('rejects an invalid reply-to', async () => {
    setup();
    await expect(
      sendParticipantEmailAction(TID, { ...base, replyTo: 'not-an-email' })
    ).rejects.toThrow();
  });

  it('reports smtp not configured without sending', async () => {
    setup();
    mockConfigured.mockReturnValue(false);
    const res = await sendParticipantEmailAction(TID, base);
    expect(res).toMatchObject({ sent: 0, smtpConfigured: false });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('collects failures per address', async () => {
    setup();
    mockSend.mockImplementation(async (m: any) =>
      m.to === 'bo@x.com' ? { sent: false, error: 'bounced' } : { sent: true }
    );
    const res = await sendParticipantEmailAction(TID, base);
    expect(res.sent).toBe(1);
    expect(res.failed).toEqual([{ to: 'bo@x.com', error: 'bounced' }]);
  });
});

describe('sendTestEmailAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigured.mockReturnValue(true);
    mockFrom.mockReturnValue('Bengal <hi@x.com>');
    mockSend.mockResolvedValue({ sent: true });
  });

  it('sends one test email and reports the from address', async () => {
    setup();
    const res = await sendTestEmailAction(TID, 'me@x.com');
    expect(res).toMatchObject({ sent: true, from: 'Bengal <hi@x.com>' });
    expect(mockSend.mock.calls[0][0].to).toBe('me@x.com');
  });

  it('rejects an invalid address', async () => {
    setup();
    await expect(sendTestEmailAction(TID, 'nope')).rejects.toThrow();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('returns the provider error instead of throwing', async () => {
    setup();
    mockSend.mockResolvedValue({ sent: false, error: 'auth failed' });
    const res = await sendTestEmailAction(TID, 'me@x.com');
    expect(res).toMatchObject({ sent: false, error: 'auth failed' });
  });

  it('reports smtp not configured', async () => {
    setup();
    mockConfigured.mockReturnValue(false);
    const res = await sendTestEmailAction(TID, 'me@x.com');
    expect(res).toMatchObject({ sent: false, smtpConfigured: false });
  });
});
