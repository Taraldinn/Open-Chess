/**
 * Verifies a Standard Webhooks signature (the scheme Supabase uses for Auth hooks).
 *
 * Headers: webhook-id, webhook-timestamp, webhook-signature ("v1,<base64>" entries, space separated).
 * Signed content: "<id>.<timestamp>.<raw body>", HMAC-SHA256 with the base64-decoded secret.
 * Uses Web Crypto so it runs on Cloudflare Workers and Node alike.
 */

const TOLERANCE_SECONDS = 300;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Accepts "v1,whsec_<base64>" (as Supabase shows it) or "whsec_<base64>". */
export function parseWebhookSecret(raw: string): Uint8Array | null {
  const trimmed = raw.trim().replace(/^v1,/, '');
  if (!trimmed.startsWith('whsec_')) return null;
  try {
    return base64ToBytes(trimmed.slice('whsec_'.length));
  } catch {
    return null;
  }
}

export async function verifyStandardWebhook(params: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signatureHeader: string | null;
  rawBody: string;
  now?: number;
}): Promise<boolean> {
  const { id, timestamp, signatureHeader, rawBody } = params;
  if (!id || !timestamp || !signatureHeader) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const now = Math.floor((params.now ?? Date.now()) / 1000);
  if (Math.abs(now - ts) > TOLERANCE_SECONDS) return false;

  const keyBytes = parseWebhookSecret(params.secret);
  if (!keyBytes) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);

  for (const entry of signatureHeader.split(' ')) {
    const [version, sig] = entry.split(',', 2);
    if (version !== 'v1' || !sig) continue;
    let sigBytes: Uint8Array;
    try {
      sigBytes = base64ToBytes(sig);
    } catch {
      continue;
    }
    // crypto.subtle.verify compares in constant time.
    if (await crypto.subtle.verify('HMAC', key, sigBytes as BufferSource, signed)) return true;
  }
  return false;
}
