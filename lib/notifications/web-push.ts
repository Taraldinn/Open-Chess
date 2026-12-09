import { markdownToPlainText } from '@/lib/markdown/render';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface PushSendResult {
  ok: boolean;
  status: number;
  gone?: boolean;
  error?: string;
}

export interface MatchupNotificationParams {
  tournamentName: string;
  slug: string;
  portalToken: string;
  roundNumber: number;
  isBye?: boolean;
  color?: 'White' | 'Black' | 'white' | 'black';
  boardNumber?: number | null;
  opponentName?: string | null;
  opponentRating?: number | null;
}

export interface CustomNoticeParams {
  slug: string;
  portalToken: string;
  title: string;
  body: string;
  tag?: string;
}

const DEFAULT_VAPID_SUBJECT = 'mailto:notifications@openchess.app';
const RECORD_SIZE = 4096;
const TEXT_ENCODER = new TextEncoder();

export function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();

  if (!publicKey || !privateKey) {
    return null;
  }

  const subject = process.env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;

  return {
    publicKey,
    privateKey,
    subject,
  };
}

export function formatMatchupNotification(
  params: MatchupNotificationParams
): PushPayload {
  const url = params.portalToken
    ? `/t/${params.slug}/my/${params.portalToken}`
    : `/t/${params.slug}`;
  const title = `Round ${params.roundNumber} Pairing — ${params.tournamentName}`;
  const tag = `round-${params.roundNumber}`;

  if (params.isBye) {
    return {
      title,
      body: `You have a Bye in Round ${params.roundNumber}.`,
      url,
      tag,
    };
  }

  const colorLabel =
    params.color?.toLowerCase() === 'black' ? 'Black' : 'White';
  const opponent = params.opponentName?.trim() || 'TBA';
  const ratingSuffix =
    params.opponentRating !== null && params.opponentRating !== undefined
      ? ` (${params.opponentRating})`
      : '';
  const boardPrefix =
    params.boardNumber !== null && params.boardNumber !== undefined
      ? `Board ${params.boardNumber} · `
      : '';

  return {
    title,
    body: `${boardPrefix}${colorLabel} vs ${opponent}${ratingSuffix}`,
    url,
    tag,
  };
}

export function formatCustomNoticeNotification(
  params: CustomNoticeParams
): PushPayload {
  // Push payloads are small (about 4 KB) and show plain text: flatten markdown and cap it.
  const plain = markdownToPlainText(params.body).replace(/\s+/g, ' ').trim();
  const payload: PushPayload = {
    title: params.title,
    body: plain.length > 300 ? `${plain.slice(0, 299).trimEnd()}…` : plain,
    url: params.portalToken
      ? `/t/${params.slug}/my/${params.portalToken}`
      : `/t/${params.slug}`,
  };

  if (params.tag) {
    payload.tag = params.tag;
  }

  return payload;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padding);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(new ArrayBuffer(totalLength));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function encodeUtf8(text: string): Uint8Array<ArrayBuffer> {
  const encoded = TEXT_ENCODER.encode(text);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}

async function createVapidJwt(
  endpoint: string,
  vapid: VapidConfig
): Promise<string> {
  if (!vapid.subject.startsWith('mailto:') && !vapid.subject.startsWith('https:')) {
    throw new Error('Invalid VAPID subject: expected mailto: or https: URL');
  }

  const audience = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const header = base64UrlEncode(
    encodeUtf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  );
  const payload = base64UrlEncode(
    encodeUtf8(JSON.stringify({ aud: audience, exp, sub: vapid.subject }))
  );
  const signingInput = `${header}.${payload}`;

  const publicBytes = base64UrlDecode(vapid.publicKey);
  if (publicBytes.byteLength !== 65 || publicBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key: expected 65-byte uncompressed P-256 point');
  }

  const privateBytes = base64UrlDecode(vapid.privateKey);
  if (privateBytes.byteLength !== 32) {
    throw new Error('Invalid VAPID private key: expected 32 bytes');
  }

  const x = base64UrlEncode(publicBytes.subarray(1, 33));
  const y = base64UrlEncode(publicBytes.subarray(33, 65));
  const d = base64UrlEncode(privateBytes);

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingKey,
      encodeUtf8(signingInput)
    )
  );

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function encryptPayloadAes128Gcm(
  target: PushTarget,
  payload: PushPayload
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublicBytes = base64UrlDecode(target.p256dh);
  if (uaPublicBytes.byteLength !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscriber p256dh key: expected 65-byte uncompressed P-256 point');
  }
  const authSecret = base64UrlDecode(target.auth);
  if (authSecret.byteLength !== 16) {
    throw new Error('Invalid subscriber auth secret: expected 16 bytes');
  }

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey)
  );

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  // RFC 8291 Section 3.3: IKM = HKDF-SHA-256(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, L=32)
  const keyInfo = concatBytes(
    encodeUtf8('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ecdhHkdfKey = await crypto.subtle.importKey(
    'raw',
    ecdhSecret,
    'HKDF',
    false,
    ['deriveBits']
  );
  const ikm = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: authSecret,
        info: keyInfo,
      },
      ecdhHkdfKey,
      256
    )
  );

  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);

  const prkHkdfKey = await crypto.subtle.importKey(
    'raw',
    ikm,
    'HKDF',
    false,
    ['deriveBits']
  );

  const cekBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encodeUtf8('Content-Encoding: aes128gcm\0'),
      },
      prkHkdfKey,
      128
    )
  );

  const nonceBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encodeUtf8('Content-Encoding: nonce\0'),
      },
      prkHkdfKey,
      96
    )
  );

  const cekKey = await crypto.subtle.importKey(
    'raw',
    cekBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const plaintext = concatBytes(
    encodeUtf8(JSON.stringify(payload)),
    new Uint8Array([0x02])
  );
  if (plaintext.byteLength + 16 > RECORD_SIZE) {
    throw new Error(
      `Push payload exceeds maximum single-record size (${RECORD_SIZE - 16} bytes)`
    );
  }

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonceBytes },
      cekKey,
      plaintext
    )
  );

  // 86-byte aes128gcm header: salt (16) || rs (4, uint32be=4096) || idlen (1, 65) || as_public (65)
  const header = new Uint8Array(new ArrayBuffer(86));
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, RECORD_SIZE, false);
  header[20] = asPublicBytes.byteLength;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

export async function sendWebPush(
  target: PushTarget,
  payload: PushPayload,
  vapid: VapidConfig,
  fetchImpl: typeof fetch = fetch
): Promise<PushSendResult> {
  const [jwt, encryptedBody] = await Promise.all([
    createVapidJwt(target.endpoint, vapid),
    encryptPayloadAes128Gcm(target, payload),
  ]);

  let response: Response;
  try {
    response = await fetchImpl(target.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: encryptedBody,
    });
  } catch (err) {
    return {
      ok: false,
      gone: false,
      status: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (response.ok) {
    return {
      ok: true,
      status: response.status,
    };
  }

  if (response.status === 404 || response.status === 410) {
    return {
      ok: false,
      gone: true,
      status: response.status,
    };
  }

  let errorText: string | undefined;
  try {
    const text = await response.text();
    if (text) {
      errorText = text;
    }
  } catch {
    // Ignore body read failures on error responses
  }

  return {
    ok: false,
    gone: false,
    status: response.status,
    ...(errorText ? { error: errorText } : {}),
  };
}
