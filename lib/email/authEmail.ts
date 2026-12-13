/**
 * Builds the emails Supabase Auth asks for (sign-up confirmation, magic link / OTP,
 * password recovery, invite, email change, reauthentication). The Send Email Hook route
 * passes the payload here and sends the result through sendSmtpEmail, so these mails use
 * the same transport as every other app email.
 */

export type AuthEmailActionType =
  | 'signup'
  | 'magiclink'
  | 'recovery'
  | 'invite'
  | 'email_change'
  | 'reauthentication';

export interface AuthEmailData {
  token?: string;
  token_hash?: string;
  redirect_to?: string;
  email_action_type?: string;
  site_url?: string;
}

const COPY: Record<AuthEmailActionType, { subject: string; intro: string; cta: string }> = {
  signup: {
    subject: 'Confirm your email',
    intro: 'Welcome to Bengal Swiss. Confirm your email address to finish creating your account.',
    cta: 'Confirm email',
  },
  magiclink: {
    subject: 'Your sign-in link and code',
    intro: 'Use the button or the code below to sign in to Bengal Swiss.',
    cta: 'Sign in',
  },
  recovery: {
    subject: 'Reset your password',
    intro: 'We received a request to reset your Bengal Swiss password. Use the button or the code below.',
    cta: 'Reset password',
  },
  invite: {
    subject: "You've been invited to Bengal Swiss",
    intro: 'You have been invited to join Bengal Swiss. Accept the invitation to set up your account.',
    cta: 'Accept invitation',
  },
  email_change: {
    subject: 'Confirm your new email address',
    intro: 'Confirm this change to the email address on your Bengal Swiss account.',
    cta: 'Confirm change',
  },
  reauthentication: {
    subject: 'Your verification code',
    intro: 'Use this code to confirm it is you.',
    cta: '',
  },
};

/** Types that can be finished by opening a link to /auth/callback. */
const LINK_TYPES = new Set<AuthEmailActionType>([
  'signup',
  'magiclink',
  'recovery',
  'invite',
  'email_change',
]);

const DEFAULT_NEXT = '/dashboard';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isAuthEmailActionType(value: unknown): value is AuthEmailActionType {
  return typeof value === 'string' && value in COPY;
}

/** Keeps only same-site relative paths, as the auth callback does. */
function safeNextPath(raw: string | null): string {
  if (!raw) return DEFAULT_NEXT;
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : DEFAULT_NEXT;
}

/**
 * Builds the link that completes the action. It points at our own /auth/callback, which
 * calls verifyOtp with the token hash, so the user lands signed in on this site.
 */
export function buildAuthActionLink(
  type: AuthEmailActionType,
  data: AuthEmailData,
  fallbackSiteUrl: string
): string | null {
  if (!LINK_TYPES.has(type) || !data.token_hash) return null;

  let origin = fallbackSiteUrl.replace(/\/+$/, '');
  let next = DEFAULT_NEXT;
  if (data.redirect_to) {
    try {
      const redirect = new URL(data.redirect_to);
      origin = redirect.origin;
      next = safeNextPath(redirect.searchParams.get('next'));
    } catch {
      // keep the fallback origin and default path
    }
  }

  const params = new URLSearchParams({
    token_hash: data.token_hash,
    type,
    next,
  });
  return `${origin}/auth/callback?${params.toString()}`;
}

export function buildAuthEmail(params: {
  type: AuthEmailActionType;
  data: AuthEmailData;
  fallbackSiteUrl: string;
}): { subject: string; html: string; text: string } {
  const { type, data, fallbackSiteUrl } = params;
  const copy = COPY[type];
  const link = buildAuthActionLink(type, data, fallbackSiteUrl);
  const code = data.token?.trim() || '';

  const codeBlock = code
    ? `<p>Your code: <strong style="font-size:20px;letter-spacing:3px">${escapeHtml(code)}</strong></p>`
    : '';
  const linkBlock =
    link && copy.cta
      ? `<p><a href="${escapeHtml(link)}">${escapeHtml(copy.cta)}</a></p><p>Or copy this link: ${escapeHtml(link)}</p>`
      : '';

  const html = `<p>${escapeHtml(copy.intro)}</p>${codeBlock}${linkBlock}<p>If you did not request this, you can ignore this email.</p>`;

  const textLines = [copy.intro];
  if (code) textLines.push(`Your code: ${code}`);
  if (link && copy.cta) textLines.push(`${copy.cta}: ${link}`);
  textLines.push('If you did not request this, you can ignore this email.');

  return { subject: copy.subject, html, text: textLines.join('\n\n') };
}
