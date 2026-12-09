import { headers } from 'next/headers';
import { getCanonicalSiteUrl } from '@/lib/utils/url';

/**
 * Origin (scheme + host) of the current request, so emailed links point at the
 * active deployment. Falls back to the canonical site URL outside a request.
 */
export async function getRequestOrigin(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get('x-forwarded-host') || h.get('host');
    if (host) {
      const proto = h.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
      return `${proto}://${host}`;
    }
  } catch {
    // Fallback outside request context
  }
  return getCanonicalSiteUrl();
}
