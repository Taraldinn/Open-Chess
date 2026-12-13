import { describe, expect, it } from 'vitest';
import { buildAuthActionLink, buildAuthEmail } from '@/lib/email/authEmail';
import { verifyStandardWebhook } from '@/lib/email/standardWebhook';

const KEY_BYTES = new TextEncoder().encode('0123456789abcdef0123456789abcdef');
const KEY_B64 = Buffer.from(KEY_BYTES).toString('base64');
const SECRET = `v1,whsec_${KEY_B64}`;

async function sign(id: string, ts: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    KEY_BYTES,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return `v1,${Buffer.from(sig).toString('base64')}`;
}

describe('verifyStandardWebhook', () => {
  const body = JSON.stringify({ user: { email: 'a@b.com' } });
  const ts = String(Math.floor(Date.now() / 1000));

  it('accepts a correctly signed request', async () => {
    const sig = await sign('msg_1', ts, body);
    const ok = await verifyStandardWebhook({
      secret: SECRET,
      id: 'msg_1',
      timestamp: ts,
      signatureHeader: sig,
      rawBody: body,
    });
    expect(ok).toBe(true);
  });

  it('rejects a tampered body', async () => {
    const sig = await sign('msg_1', ts, body);
    const ok = await verifyStandardWebhook({
      secret: SECRET,
      id: 'msg_1',
      timestamp: ts,
      signatureHeader: sig,
      rawBody: body.replace('a@b.com', 'evil@b.com'),
    });
    expect(ok).toBe(false);
  });

  it('rejects a wrong secret', async () => {
    const sig = await sign('msg_1', ts, body);
    const other = `v1,whsec_${Buffer.from('another-secret-value-1234567890').toString('base64')}`;
    const ok = await verifyStandardWebhook({
      secret: other,
      id: 'msg_1',
      timestamp: ts,
      signatureHeader: sig,
      rawBody: body,
    });
    expect(ok).toBe(false);
  });

  it('rejects a stale timestamp (replay)', async () => {
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    const sig = await sign('msg_1', old, body);
    const ok = await verifyStandardWebhook({
      secret: SECRET,
      id: 'msg_1',
      timestamp: old,
      signatureHeader: sig,
      rawBody: body,
    });
    expect(ok).toBe(false);
  });

  it('rejects missing headers', async () => {
    const ok = await verifyStandardWebhook({
      secret: SECRET,
      id: null,
      timestamp: ts,
      signatureHeader: 'v1,abc',
      rawBody: body,
    });
    expect(ok).toBe(false);
  });
});

describe('buildAuthEmail', () => {
  const tokenHash = 'hash_abc';

  it('builds a callback link with token hash, type and a safe next path', () => {
    const link = buildAuthActionLink(
      'magiclink',
      {
        token_hash: tokenHash,
        redirect_to: 'https://swiss.example.com/auth/callback?next=%2Ft%2Fdemo',
      },
      'http://fallback.test'
    );
    expect(link).toBe(
      'https://swiss.example.com/auth/callback?token_hash=hash_abc&type=magiclink&next=%2Ft%2Fdemo'
    );
  });

  it('falls back to /dashboard for an unsafe next', () => {
    const link = buildAuthActionLink(
      'recovery',
      {
        token_hash: tokenHash,
        redirect_to: 'https://swiss.example.com/auth/callback?next=//evil.com',
      },
      'http://fallback.test'
    );
    expect(link).toContain('next=%2Fdashboard');
  });

  it('includes the OTP code and link for magic link mail', () => {
    const email = buildAuthEmail({
      type: 'magiclink',
      data: { token: '123456', token_hash: tokenHash, redirect_to: 'https://s.test/x' },
      fallbackSiteUrl: 'https://s.test',
    });
    expect(email.subject).toBe('Your sign-in link and code');
    expect(email.html).toContain('123456');
    expect(email.html).toContain('/auth/callback?token_hash=hash_abc&amp;type=magiclink');
    expect(email.text).toContain('Your code: 123456');
  });

  it('sends a code only for reauthentication (no link)', () => {
    const email = buildAuthEmail({
      type: 'reauthentication',
      data: { token: '654321' },
      fallbackSiteUrl: 'https://s.test',
    });
    expect(email.html).toContain('654321');
    expect(email.html).not.toContain('/auth/callback');
  });

  it('escapes html in the token', () => {
    const email = buildAuthEmail({
      type: 'signup',
      data: { token: '<script>', token_hash: tokenHash },
      fallbackSiteUrl: 'https://s.test',
    });
    expect(email.html).not.toContain('<script>');
  });
});
