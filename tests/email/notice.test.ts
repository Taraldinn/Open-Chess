import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn() }));
vi.mock('@/lib/email/smtp', () => ({
  isSmtpConfigured: () => true,
  sendSmtpEmail: mockSend,
}));

import { buildNoticeEmail, buildPortalLinkEmail, sendEmailBatch } from '@/lib/email/notice';

describe('buildNoticeEmail', () => {
  it('escapes title and tournament name in html', () => {
    const e = buildNoticeEmail({
      tournamentName: 'A<b>&Co',
      title: '<script>x</script>',
      bodyMarkdown: 'hi',
      portalUrl: null,
    });
    expect(e.html).not.toContain('<script>');
    expect(e.html).not.toContain('A<b>');
    expect(e.html).toContain('&lt;script&gt;');
  });

  it('includes the portal link when set and omits it when null', () => {
    const url = 'https://site.test/t/open/my/tok';
    const withLink = buildNoticeEmail({ tournamentName: 'T', title: 'Hi', bodyMarkdown: 'b', portalUrl: url });
    expect(withLink.html).toContain(url);
    expect(withLink.text).toContain(url);
    const without = buildNoticeEmail({ tournamentName: 'T', title: 'Hi', bodyMarkdown: 'b', portalUrl: null });
    expect(without.html).not.toContain('/my/');
    expect(without.text).not.toContain('/my/');
  });
});

describe('buildPortalLinkEmail', () => {
  it('contains the player name and link', () => {
    const e = buildPortalLinkEmail({
      tournamentName: 'Open',
      playerName: 'Ada',
      portalUrl: 'https://site.test/t/open/my/tok',
    });
    expect(e.html).toContain('Ada');
    expect(e.html).toContain('https://site.test/t/open/my/tok');
    expect(e.text).toContain('https://site.test/t/open/my/tok');
  });
});

describe('sendEmailBatch', () => {
  beforeEach(() => {
    mockSend.mockReset();
  });

  it('continues after one failure and reports it', async () => {
    mockSend.mockImplementation(async ({ to }: { to: string }) =>
      to === 'bad@x.com' ? { sent: false, error: 'boom' } : { sent: true }
    );
    const items = ['a@x.com', 'bad@x.com', 'c@x.com'].map((to) => ({
      to,
      subject: 's',
      html: '<p>x</p>',
    }));
    const r = await sendEmailBatch(items, { concurrency: 2 });
    expect(r.sent).toBe(2);
    expect(r.failed).toEqual([{ to: 'bad@x.com', error: 'boom' }]);
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  it('treats a thrown error as a failure for that item only', async () => {
    mockSend.mockImplementation(async ({ to }: { to: string }) => {
      if (to === 'a@x.com') throw new Error('network');
      return { sent: true };
    });
    const r = await sendEmailBatch(
      [
        { to: 'a@x.com', subject: 's', html: 'x' },
        { to: 'b@x.com', subject: 's', html: 'x' },
      ],
      {}
    );
    expect(r.sent).toBe(1);
    expect(r.failed[0].to).toBe('a@x.com');
  });
});
