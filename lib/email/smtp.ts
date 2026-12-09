import nodemailer, { type Transporter } from 'nodemailer';

/**
 * SMTP sender. Configured entirely through environment variables:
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

/** The From header that outgoing mail uses, or null when SMTP is not usable. */
export function getSmtpFromAddress(): string | null {
  return getConfig()?.from ?? null;
}

export function isSmtpConfigured(): boolean {
  return getConfig() !== null;
}

export async function sendSmtpEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}): Promise<{ sent: boolean; provider?: string; error?: string }> {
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
