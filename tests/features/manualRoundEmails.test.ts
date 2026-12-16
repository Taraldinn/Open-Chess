import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';
import { createClient } from '@/lib/supabase/server';
import { sendRoundEmails } from '@/lib/notifications/roundEmail';
import { publishRoundAction } from '@/lib/actions/rounds';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/notifications/dispatch', () => ({ notifyRoundPairings: vi.fn() }));
vi.mock('@/lib/notifications/roundEmail', () => ({
  sendRoundEmails: vi.fn(async () => ({ sent: 1, failed: 0, skippedNoEmail: 0 })),
}));

function publish(settings: Record<string, unknown>) {
  const fake = createFakeSupabase({
    tables: {
      tournaments: [{ id: 'T', settings }],
      rounds: [{ id: 'r1', tournament_id: 'T', number: 1, status: 'draft' }],
    },
  });
  (vi.mocked(createClient) as any).mockResolvedValue(fake.client);
  return publishRoundAction('r1');
}

describe('emails when a round is published', () => {
  beforeEach(() => vi.mocked(sendRoundEmails).mockClear());

  it('sends nothing unless the organizer switched automatic emails on', async () => {
    expect((await publish({})).email).toBeNull();
    expect((await publish({ autoRoundEmails: false })).email).toBeNull();
    expect(sendRoundEmails).not.toHaveBeenCalled();
  });

  it('sends when switched on', async () => {
    await publish({ autoRoundEmails: true });
    expect(sendRoundEmails).toHaveBeenCalledTimes(1);
  });
});
