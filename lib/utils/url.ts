/**
 * Normalizes a configured site URL by ensuring it has an http(s) protocol
 * and no trailing slash. Returns null if the input is empty.
 */
export function normalizeSiteUrl(rawUrl?: string | null): string | null {
  const trimmed = rawUrl?.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const isLocal =
    trimmed.startsWith('localhost') ||
    trimmed.startsWith('127.0.0.1');
  return `${isLocal ? 'http' : 'https'}://${trimmed}`;
}

/**
 * Helper to get the canonical site URL for redirects and sharing.
 * In the browser, prefers the active origin (Cloudflare Workers domain,
 * custom domain, or localhost) so links and redirects always match the
 * active deployment. Only falls back to NEXT_PUBLIC_SITE_URL on the server
 * or when running behind a *.vercel.app preview URL.
 */
export function getCanonicalSiteUrl(): string {
  const configuredUrl = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

  if (typeof window !== 'undefined') {
    const { origin, hostname } = window.location;

    if (hostname.endsWith('.vercel.app') && configuredUrl) {
      return configuredUrl;
    }

    return origin;
  }

  return configuredUrl ?? '';
}

/**
 * Returns the auth callback URL for the current origin so PKCE code_verifier
 * cookies written by the browser client are always sent to the same origin.
 */
export function getAuthCallbackUrl(next = '/dashboard'): string {
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  const baseUrl = getCanonicalSiteUrl();
  return `${baseUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`;
}
