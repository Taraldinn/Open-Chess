import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Email sender with two transports (the sendSmtpEmail and isSmtpConfigured names cover both):
 *
 * 1. HTTP relay (preferred; required on Cloudflare Workers, which cannot open SMTP ports).
 *    EMAIL_API_URL     https endpoint of the email-backend service (POST /send)
 *    EMAIL_API_SECRET  shared secret, server-only. Requests carry it as a bearer token plus an
 *                      HMAC-SHA256 signature over "<timestamp>.<body>" (see email-backend/).
 *    EMAIL_FROM        optional From header; the service enforces its own sender domain.
 *
 * 2. Direct SMTP (fallback when the relay is not configured). Environment variables:
 *   SMTP_HOST    e.g. postal.example.com
 *   SMTP_PORT    587 (STARTTLS) or 25; defaults to 587
 *   SMTP_USER    SMTP username
 *   SMTP_PASS    SMTP password
 *   SMTP_FROM    optional "From" header, e.g. "Bengal Swiss <noreply@example.com>"
 *   SMTP_SECURE  "true" for implicit TLS (port 465); otherwise STARTTLS is used when offered
 */

let cached: { key: string; transporter: Transporter } | null = null;

function getConfig() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: user && pass ? { user, pass } : undefined,
    from: process.env.SMTP_FROM || user || undefined,
  };
}

function getTransporter(config: NonNullable<ReturnType<typeof getConfig>>): Transporter {
  const key = JSON.stringify([config.host, config.port, config.secure, config.auth?.user]);
  if (!cached || cached.key !== key) {
    cached = {
      key,
      transporter: nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        auth: config.auth,
      }),
    };
  }
  return cached.transporter;
}

function getRelayConfig() {
  const url = process.env.EMAIL_API_URL?.trim();
  const secret = process.env.EMAIL_API_SECRET;
  if (!url || !secret) return null;
  return { url, secret, from: process.env.EMAIL_FROM?.trim() || undefined };
}

function isSecureRelayUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sendViaRelay(
  relay: NonNullable<ReturnType<typeof getRelayConfig>>,
  params: { to: string; subject: string; html: string; text?: string; replyTo?: string }
): Promise<{ sent: boolean; provider?: string; error?: string }> {
  if (!isSecureRelayUrl(relay.url)) {
    return { sent: false, error: 'EMAIL_API_URL must use https (http is allowed only for localhost)' };
  }
  const body = JSON.stringify({
    ...(relay.from ? { from: relay.from } : {}),
    to: params.to,
    subject: params.subject,
    html: params.html,
    ...(params.text ? { text: params.text } : {}),
    ...(params.replyTo ? { replyTo: params.replyTo } : {}),
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  try {
    const res = await fetch(relay.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${relay.secret}`,
        'X-Timestamp': timestamp,
        'X-Signature': await hmacHex(relay.secret, `${timestamp}.${body}`),
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return { sent: true, provider: 'relay' };
    if (res.status === 401 || res.status === 403) {
      return { sent: false, error: 'Email service rejected the request (check EMAIL_API_SECRET)' };
    }
    const raw = (await res.text().catch(() => '')).trim();
    let message = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') message = parsed.error;
    } catch {
      // not JSON; use the raw text
    }
    return { sent: false, error: (message || `Email service error (${res.status})`).slice(0, 200) };
  } catch (err: any) {
    return { sent: false, error: err?.message || 'Email service request failed' };
  }
}

export function isSmtpConfigured(): boolean {
  return getRelayConfig() !== null || getConfig() !== null;
}

/** The From address mail goes out with, or null when no transport is configured. */
export function getSmtpFromAddress(): string | null {
  const relay = getRelayConfig();
  if (relay) return relay.from ?? 'set by the mail service';
  return getConfig()?.from ?? null;
}

export async function sendSmtpEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}): Promise<{ sent: boolean; provider?: string; error?: string }> {
  const relay = getRelayConfig();
  if (relay) return sendViaRelay(relay, params);

  const config = getConfig();
  if (!config) return { sent: false, error: 'SMTP is not configured' };
  if (!config.from) return { sent: false, error: 'SMTP_FROM is not set' };

  try {
    await getTransporter(config).sendMail({
      from: config.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    });
    return { sent: true, provider: 'smtp' };
  } catch (err: any) {
    console.warn('SMTP email failed:', err?.message);
    return { sent: false, error: err?.message || 'SMTP delivery failed' };
  }
}
