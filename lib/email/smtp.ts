import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Email sender with three transports, tried in this order (the sendSmtpEmail and
 * isSmtpConfigured names cover all of them):
 *
 * 1. Postal HTTP API (preferred when configured; works from Cloudflare Workers over HTTPS).
 *    POSTAL_API_URL  full send endpoint, e.g. https://postal.example.com/api/v1/send/message
 *    POSTAL_API_KEY  server API credential (X-Server-API-Key). An SMTP credential will not work.
 *    The sender is SMTP_FROM (or EMAIL_FROM if SMTP_FROM is unset).
 *
 * 2. HTTP relay (required on Cloudflare Workers, which cannot open SMTP ports).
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

function getPostalConfig() {
  const url = process.env.POSTAL_API_URL?.trim();
  const key = process.env.POSTAL_API_KEY?.trim();
  if (!url || !key) return null;
  return {
    url,
    key,
    from: process.env.SMTP_FROM?.trim() || process.env.EMAIL_FROM?.trim() || undefined,
  };
}

async function sendViaPostal(
  postal: NonNullable<ReturnType<typeof getPostalConfig>>,
  params: { to: string; subject: string; html: string; text?: string; replyTo?: string }
): Promise<{ sent: boolean; provider?: string; error?: string }> {
  if (!isSecureRelayUrl(postal.url)) {
    return { sent: false, error: 'POSTAL_API_URL must use https (http is allowed only for localhost)' };
  }
  if (!postal.from) return { sent: false, error: 'SMTP_FROM is not set' };
  const body = JSON.stringify({
    to: [params.to],
    from: postal.from,
    subject: params.subject,
    html_body: params.html,
    ...(params.text ? { plain_body: params.text } : {}),
    ...(params.replyTo ? { reply_to: params.replyTo } : {}),
  });
  try {
    const res = await fetch(postal.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Server-API-Key': postal.key,
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const raw = (await res.text().catch(() => '')).trim();
    let parsed: any = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // not JSON
    }
    if (res.ok && parsed?.status === 'success') return { sent: true, provider: 'postal' };
    const message =
      (typeof parsed?.data?.message === 'string' && parsed.data.message) ||
      raw ||
      `Postal error (${res.status})`;
    return { sent: false, error: message.slice(0, 200) };
  } catch (err: any) {
    return { sent: false, error: err?.message || 'Postal request failed' };
  }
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
  return getPostalConfig() !== null || getRelayConfig() !== null || getConfig() !== null;
}

/** The From address mail goes out with, or null when no transport is configured. */
export function getSmtpFromAddress(): string | null {
  const postal = getPostalConfig();
  if (postal) return postal.from ?? null;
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
  const postal = getPostalConfig();
  if (postal) return sendViaPostal(postal, params);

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

export type EmailTransportName = 'postal' | 'relay' | 'smtp' | 'none';

export function getActiveEmailTransport(): EmailTransportName {
  if (getPostalConfig()) return 'postal';
  if (getRelayConfig()) return 'relay';
  if (getConfig()) return 'smtp';
  return 'none';
}

/**
 * Checks the active transport without sending mail.
 * - relay: signed POST to the service's /verify route (confirms secret and SMTP login)
 * - smtp: nodemailer verify() (confirms the SMTP login)
 * - postal: no verify endpoint, so only the configuration is reported
 */
export async function checkEmailConnection(): Promise<{
  transport: EmailTransportName;
  ok: boolean;
  from: string | null;
  error?: string;
}> {
  const transport = getActiveEmailTransport();
  const from = getSmtpFromAddress();
  if (transport === 'none') return { transport, ok: false, from, error: 'No email transport is configured.' };

  if (transport === 'postal') {
    return { transport, ok: true, from, error: 'Postal has no connection test; configuration present.' };
  }

  if (transport === 'relay') {
    const relay = getRelayConfig()!;
    if (!isSecureRelayUrl(relay.url)) {
      return { transport, ok: false, from, error: 'EMAIL_API_URL must use https.' };
    }
    const verifyUrl = relay.url.replace(/\/send\/?$/, '/verify');
    if (verifyUrl === relay.url) {
      return { transport, ok: false, from, error: 'EMAIL_API_URL must end with /send.' };
    }
    const body = '{}';
    const timestamp = String(Math.floor(Date.now() / 1000));
    try {
      const res = await fetch(verifyUrl, {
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
      if (res.ok) return { transport, ok: true, from };
      if (res.status === 401 || res.status === 403) {
        return { transport, ok: false, from, error: 'Email service rejected the secret (EMAIL_API_SECRET mismatch).' };
      }
      if (res.status === 404) {
        return { transport, ok: false, from, error: 'Email service has no /verify route; redeploy the email service.' };
      }
      const raw = (await res.text().catch(() => '')).trim();
      let message = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.error === 'string') message = parsed.error;
      } catch {
        // not JSON
      }
      return { transport, ok: false, from, error: (message || `Email service error (${res.status})`).slice(0, 200) };
    } catch (err: any) {
      return { transport, ok: false, from, error: err?.message || 'Email service request failed' };
    }
  }

  const config = getConfig()!;
  try {
    await getTransporter(config).verify();
    return { transport, ok: true, from };
  } catch (err: any) {
    return { transport, ok: false, from, error: err?.message?.split('\n')[0]?.slice(0, 200) || 'SMTP connection failed' };
  }
}
