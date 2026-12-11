import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail }) },
}));

import { getSmtpFromAddress, isSmtpConfigured, sendSmtpEmail } from '@/lib/email/smtp';

const API_URL = 'https://postal.example.com/api/v1/send/message';
const API_KEY = 'k'.repeat(24);
const KEYS = [
  'POSTAL_API_URL',
  'POSTAL_API_KEY',
  'EMAIL_API_URL',
  'EMAIL_API_SECRET',
  'EMAIL_FROM',
  'SMTP_HOST',
  'SMTP_FROM',
  'SMTP_USER',
  'SMTP_PASS',
];
const msg = { to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', text: 'x' };

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ status: 'success', data: { message_id: 'm1' } }), { status: 200 })
  );
  vi.stubGlobal('fetch', fetchMock);
  sendMail.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

function usePostal(url = API_URL) {
  process.env.POSTAL_API_URL = url;
  process.env.POSTAL_API_KEY = API_KEY;
  process.env.SMTP_FROM = 'Bengal Swiss <hello@mimentbd.com>';
}

describe('Postal HTTP API transport', () => {
  it('posts JSON with X-Server-API-Key and Postal field names', async () => {
    usePostal();
    const res = await sendSmtpEmail({ ...msg, replyTo: 'r@x.com' });
    expect(res).toEqual({ sent: true, provider: 'postal' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(API_URL);
    expect(init.method).toBe('POST');
    expect(init.headers['X-Server-API-Key']).toBe(API_KEY);
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      to: ['a@b.com'],
      from: 'Bengal Swiss <hello@mimentbd.com>',
      subject: 'Hi',
      html_body: '<p>x</p>',
      plain_body: 'x',
      reply_to: 'r@x.com',
    });
  });

  it('omits plain_body and reply_to when not given', async () => {
    usePostal();
    await sendSmtpEmail({ to: 'a@b.com', subject: 'Hi', html: '<p>x</p>' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('plain_body');
    expect(body).not.toHaveProperty('reply_to');
  });

  it('reports the Postal error message when Postal rejects the request', async () => {
    usePostal();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: 'error', data: { message: 'Sender domain not verified', code: 'X' } }),
        { status: 400 }
      )
    );
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error).toBe('Sender domain not verified');
  });

  it('returns a failure instead of throwing on a network error or timeout', async () => {
    usePostal();
    fetchMock.mockRejectedValueOnce(new Error('The operation was aborted due to timeout'));
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error).toContain('timeout');
  });

  it('rejects a non-https URL', async () => {
    usePostal('http://postal.example.com/api/v1/send/message');
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error).toContain('https');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is preferred over the relay when both are configured', async () => {
    usePostal();
    process.env.EMAIL_API_URL = 'https://mail.example.com/send';
    process.env.EMAIL_API_SECRET = 's'.repeat(40);
    const res = await sendSmtpEmail(msg);
    expect(res.provider).toBe('postal');
    expect(fetchMock.mock.calls[0][0]).toBe(API_URL);
  });

  it('counts as configured and reports SMTP_FROM as the sender', () => {
    usePostal();
    expect(isSmtpConfigured()).toBe(true);
    expect(getSmtpFromAddress()).toBe('Bengal Swiss <hello@mimentbd.com>');
  });

  it('needs both URL and key to be used', async () => {
    process.env.POSTAL_API_KEY = API_KEY;
    expect(isSmtpConfigured()).toBe(false);
  });
});
