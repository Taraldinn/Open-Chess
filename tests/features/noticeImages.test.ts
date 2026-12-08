import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '../helpers/fakeSupabase';

const { mockCreateClient, mockAssertTournamentAdmin } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockAssertTournamentAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/actions/authGuards', () => ({ assertTournamentAdmin: mockAssertTournamentAdmin }));

import { uploadNoticeImageAction } from '@/lib/actions/noticeImages';

const TID = '11111111-1111-4111-8111-111111111111';

function form(file?: File) {
  const fd = new FormData();
  if (file) fd.set('file', file);
  return fd;
}

describe('uploadNoticeImageAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setup() {
    const fake = createFakeSupabase();
    mockCreateClient.mockResolvedValue(fake.client);
    mockAssertTournamentAdmin.mockResolvedValue({ user: { id: 'a' }, tournament: { id: TID } });
    return fake;
  }

  it('rejects svg', async () => {
    setup();
    const svg = new File(['<svg onload=alert(1)/>'], 'a.svg', { type: 'image/svg+xml' });
    await expect(uploadNoticeImageAction(TID, form(svg))).rejects.toThrow(/png, jpeg, webp or gif/i);
  });

  it('rejects files over 5 MB', async () => {
    setup();
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    await expect(uploadNoticeImageAction(TID, form(big))).rejects.toThrow(/5 MB/i);
  });

  it('rejects a request without a file', async () => {
    setup();
    await expect(uploadNoticeImageAction(TID, form())).rejects.toThrow(/choose an image/i);
  });

  it('rejects non-admin before touching storage', async () => {
    const fake = setup();
    mockAssertTournamentAdmin.mockRejectedValue(new Error('Unauthorized'));
    const png = new File([new Uint8Array(10)], 'a.png', { type: 'image/png' });
    await expect(uploadNoticeImageAction(TID, form(png))).rejects.toThrow('Unauthorized');
    expect(fake.uploads).toHaveLength(0);
  });

  it('uploads a png to <tournamentId>/<uuid>.png and returns the public URL', async () => {
    const fake = setup();
    const png = new File([new Uint8Array(10)], 'photo.png', { type: 'image/png' });
    const { url } = await uploadNoticeImageAction(TID, form(png));
    expect(fake.uploads).toHaveLength(1);
    expect(fake.uploads[0].bucket).toBe('notice-images');
    expect(fake.uploads[0].path).toMatch(new RegExp(`^${TID}/[0-9a-f-]{36}\\.png$`));
    expect(url).toBe(
      `https://project.supabase.co/storage/v1/object/public/notice-images/${fake.uploads[0].path}`
    );
  });
});
