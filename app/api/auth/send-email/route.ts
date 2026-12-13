import { NextResponse } from 'next/server';
import { buildAuthEmail, isAuthEmailActionType, type AuthEmailData } from '@/lib/email/authEmail';
import { sendSmtpEmail } from '@/lib/email/smtp';
import { verifyStandardWebhook } from '@/lib/email/standardWebhook';
import { normalizeSiteUrl } from '@/lib/utils/url';

/**
 * Supabase "Send Email" auth hook. Supabase calls this instead of sending its own mail for
 * sign-up, magic link / email OTP, password recovery, invite and email change, so all of them
 * go out through the configured email backend (sendSmtpEmail: Postal, relay, or SMTP).
 *
 * Setup: Supabase dashboard > Authentication > Hooks > Send Email, URL = this route, and copy
 * the signing secret into SEND_EMAIL_HOOK_SECRET (format "v1,whsec_...").
 */
export async function POST(request: Request) {
  const secret = process.env.SEND_EMAIL_HOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: 'SEND_EMAIL_HOOK_SECRET is not set' }, { status: 500 });
  }

  const rawBody = await request.text();
  const verified = await verifyStandardWebhook({
    secret,
    id: request.headers.get('webhook-id'),
    timestamp: request.headers.get('webhook-timestamp'),
    signatureHeader: request.headers.get('webhook-signature'),
    rawBody,
  });
  if (!verified) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const to: unknown = payload?.user?.email;
  const data: AuthEmailData = payload?.email_data ?? {};
  const type = data.email_action_type;
  if (typeof to !== 'string' || !to.includes('@')) {
    return NextResponse.json({ error: 'Missing user email' }, { status: 400 });
  }
  if (!isAuthEmailActionType(type)) {
    return NextResponse.json({ error: 'Unsupported email action' }, { status: 400 });
  }

  const fallbackSiteUrl =
    normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL) || normalizeSiteUrl(data.site_url) || '';
  const email = buildAuthEmail({ type, data, fallbackSiteUrl });

  const result = await sendSmtpEmail({
    to,
    subject: email.subject,
    html: email.html,
    text: email.text,
  });
  if (!result.sent) {
    console.error('Auth email send failed:', result.error);
    return NextResponse.json({ error: result.error || 'Email delivery failed' }, { status: 500 });
  }

  return NextResponse.json({}, { status: 200 });
}
