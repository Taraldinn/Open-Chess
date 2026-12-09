import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../email-backend/app.mjs';
import { sendSmtpEmail } from '@/lib/email/smtp';

const SECRET = 'q'.repeat(40);
const sent: any[] = [];
let server: any;

beforeAll(async () => {
  server = createApp({
    secret: SECRET,
    smtpFrom: 'Bengal <noreply@bengal.test>',
    sendMail: async (m: any) => void sent.push(m),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.EMAIL_API_URL = `http://127.0.0.1:${server.address().port}/send`;
  process.env.EMAIL_API_SECRET = SECRET;
});
afterAll(() => {
  server.close();
  delete process.env.EMAIL_API_URL;
  delete process.env.EMAIL_API_SECRET;
  vi.unstubAllGlobals();
});

describe('app relay client against the email-backend service', () => {
  it('delivers a mail the real backend accepts', async () => {
    const res = await sendSmtpEmail({
      to: 'p@x.com',
      subject: 'Hello',
      html: '<b>hi</b>',
      text: 'hi',
      replyTo: 'org@x.com',
    });
    expect(res).toEqual({ sent: true, provider: 'relay' });
    expect(sent[0]).toMatchObject({ to: 'p@x.com', subject: 'Hello', replyTo: 'org@x.com' });
  });

  it('is rejected with a clear error when the secrets differ', async () => {
    process.env.EMAIL_API_SECRET = 'w'.repeat(40);
    const res = await sendSmtpEmail({ to: 'p@x.com', subject: 'Hello', html: 'x' });
    process.env.EMAIL_API_SECRET = SECRET;
    expect(res.sent).toBe(false);
    expect(res.error).toMatch(/EMAIL_API_SECRET/);
  });
});
