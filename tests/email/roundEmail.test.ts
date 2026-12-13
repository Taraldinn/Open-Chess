import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const sent: { to: string; subject: string; text: string }[] = [];

vi.mock('@/lib/email/smtp', () => ({
  isSmtpConfigured: () => true,
  sendSmtpEmail: vi.fn(async (m: any) => {
    sent.push(m);
    return { sent: true };
  }),
}));
vi.mock('@/lib/utils/origin', () => ({ getRequestOrigin: async () => 'https://example.test' }));
vi.mock('@/lib/notifications/dispatch', () => ({ generatePortalToken: () => 'tok' }));

import { sendRoundEmails } from '@/lib/notifications/roundEmail';

const fake = () =>
  createFakeSupabase({
    tables: {
      tournaments: [{ id: 'T', name: 'Cup', slug: 'cup', format: 'swiss', settings: {} }],
      players: [
        { id: 'a', tournament_id: 'T', name: 'Alice', status: 'active' },
        { id: 'b', tournament_id: 'T', name: 'Bob <b>', status: 'active' },
        { id: 'c', tournament_id: 'T', name: 'Cara', status: 'active' },
      ],
      rounds: [
        { id: 'r1', tournament_id: 'T', number: 1 },
        { id: 'r2', tournament_id: 'T', number: 2 },
      ],
      games: [
        // black_forfeit_win is stored for a White win by forfeit.
        { tournament_id: 'T', round_id: 'r1', board: 1, white_id: 'a', black_id: 'b', result: 'black_forfeit_win' },
        { tournament_id: 'T', round_id: 'r2', board: 1, white_id: 'b', black_id: 'a', result: 'unplayed' },
      ],
      teams: [],
      participant_contacts: [
        { tournament_id: 'T', player_id: 'a', email: 'a@example.com' },
        { tournament_id: 'T', player_id: 'b', email: 'b@example.com' },
      ],
      player_portal_tokens: [
        { tournament_id: 'T', player_id: 'a', token: 'ta' },
        { tournament_id: 'T', player_id: 'b', token: 'tb' },
      ],
    },
  }).client;

describe('sendRoundEmails', () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it('sends each player with an email their own draw, without later rounds', async () => {
    const summary = await sendRoundEmails(fake(), 'T', 1, 'draw');
    expect(summary).toEqual({ sent: 2, failed: 0, skippedNoEmail: 1 });
    const alice = sent.find((m) => m.to === 'a@example.com')!;
    expect(alice.subject).toBe('Cup: Round 1 draw');
    expect(alice.text).toContain('Board 1, White against Bob <b>');
    expect(alice.text).toContain('https://example.test/t/cup/my/ta');
    expect(alice.text).not.toContain('Standings');
  });

  it('sends results with standings and the forfeit the right way round', async () => {
    await sendRoundEmails(fake(), 'T', 1, 'results');
    const bob = sent.find((m) => m.to === 'b@example.com') as any;
    expect(bob.text).toContain('1-0 (forfeit)');
    expect(bob.text).toContain('Standings after Round 1');
    expect(bob.text).toContain('1 | Alice | 1');
    expect(bob.html).toContain('Bob &lt;b&gt;');
  });
});
