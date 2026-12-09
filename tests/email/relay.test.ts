import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail }) },
}));

import { getSmtpFromAddress, isSmtpConfigured, sendSmtpEmail } from '@/lib/email/smtp';

const SECRET = 's'.repeat(40);
const URL_OK = 'https://mail.example.com/send';
const KEYS = [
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
  fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  sendMail.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

function useRelay(url = URL_OK) {
  process.env.EMAIL_API_URL = url;
  process.env.EMAIL_API_SECRET = SECRET;
}

describe('relay transport', () => {
  it('posts signed JSON with bearer, timestamp and HMAC', async () => {
    useRelay();
    const res = await sendSmtpEmail({ ...msg, replyTo: 'r@x.com' });
    expect(res).toEqual({ sent: true, provider: 'relay' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL_OK);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Bearer ${SECRET}`);
    expect(init.headers['Content-Type']).toBe('application/json');
    const ts = init.headers['X-Timestamp'];
    expect(Math.abs(Number(ts) - Date.now() / 1000)).toBeLessThan(10);
    const expected = createHmac('sha256', SECRET).update(`${ts}.${init.body}`).digest('hex');
    expect(init.headers['X-Signature']).toBe(expected);
    expect(JSON.parse(init.body)).toMatchObject({
      to: 'a@b.com',
      subject: 'Hi',
      html: '<p>x</p>',
      text: 'x',
      replyTo: 'r@x.com',
    });
  });

  it('omits replyTo and from when not given', async () => {
    useRelay();
    await sendSmtpEmail(msg);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('replyTo');
    expect(body).not.toHaveProperty('from');
  });

  it('sends EMAIL_FROM as from when set', async () => {
    useRelay();
    process.env.EMAIL_FROM = 'Bengal <hi@x.com>';
    await sendSmtpEmail(msg);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).from).toBe('Bengal <hi@x.com>');
  });

  it('prefers the relay over SMTP and never opens SMTP', async () => {
    useRelay();
    process.env.SMTP_HOST = 'smtp.x.com';
    process.env.SMTP_FROM = 'a@x.com';
    await sendSmtpEmail(msg);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('falls back to SMTP when the relay is not configured', async () => {
    process.env.SMTP_HOST = 'smtp.x.com';
    process.env.SMTP_FROM = 'a@x.com';
    sendMail.mockResolvedValue({});
    const res = await sendSmtpEmail(msg);
    expect(res).toEqual({ sent: true, provider: 'smtp' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces a JSON error from the relay', async () => {
    useRelay();
    fetchMock.mockResolvedValue(new Response('{"error":"smtp down"}', { status: 502 }));
    expect(await sendSmtpEmail(msg)).toEqual({ sent: false, error: 'smtp down' });
  });

  it('surfaces a plain-text error, truncated, without the secret', async () => {
    useRelay();
    fetchMock.mockResolvedValue(new Response('x'.repeat(1000), { status: 500 }));
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error!.length).toBeLessThanOrEqual(200);
    expect(res.error).not.toContain(SECRET);
  });

  it('reports 401 as an authorization problem', async () => {
    useRelay();
    fetchMock.mockResolvedValue(new Response('', { status: 401 }));
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error).toMatch(/authoriz|secret/i);
  });

  it('returns sent:false (no throw) on network failure', async () => {
    useRelay();
    fetchMock.mockRejectedValue(new Error('connect refused'));
    const res = await sendSmtpEmail(msg);
    expect(res).toEqual({ sent: false, error: 'connect refused' });
  });

  it('refuses a plain http URL unless it is localhost', async () => {
    useRelay('http://mail.example.com/send');
    const res = await sendSmtpEmail(msg);
    expect(res.sent).toBe(false);
    expect(res.error).toMatch(/https/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows http on localhost for development', async () => {
    useRelay('http://localhost:8787/send');
    expect((await sendSmtpEmail(msg)).sent).toBe(true);
  });

  it('does not use the relay when the secret is missing', async () => {
    process.env.EMAIL_API_URL = URL_OK;
    expect(isSmtpConfigured()).toBe(false);
  });
});

describe('configuration helpers', () => {
  it('isSmtpConfigured is true for relay or SMTP', () => {
    expect(isSmtpConfigured()).toBe(false);
    useRelay();
    expect(isSmtpConfigured()).toBe(true);
  });

  it('getSmtpFromAddress uses EMAIL_FROM with the relay', () => {
    useRelay();
    process.env.EMAIL_FROM = 'Bengal <hi@x.com>';
    expect(getSmtpFromAddress()).toBe('Bengal <hi@x.com>');
  });

  it('getSmtpFromAddress is a non-null label with the relay and no EMAIL_FROM', () => {
    useRelay();
    expect(getSmtpFromAddress()).toMatch(/mail service/i);
  });

  it('getSmtpFromAddress is null when nothing is configured', () => {
    expect(getSmtpFromAddress()).toBeNull();
  });
});
