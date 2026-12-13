import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  pushSubscriptionSchema,
  sendNoticeSchema,
} from '@/lib/validations/notifications';
import {
  formatCustomNoticeNotification,
  formatMatchupNotification,
  getVapidConfig,
  sendWebPush,
  type VapidConfig,
} from '@/lib/notifications/web-push';

const {
  mockCreateClient,
  mockAssertTournamentAdmin,
  mockRevalidatePath,
  actualWebPushRef,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockAssertTournamentAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  actualWebPushRef: {
    getVapidConfig: null as null | typeof getVapidConfig,
    sendWebPush: null as null | typeof sendWebPush,
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}));

vi.mock('@/lib/actions/authGuards', () => ({
  assertTournamentAdmin: mockAssertTournamentAdmin,
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('@/lib/notifications/web-push', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications/web-push')>();
  actualWebPushRef.getVapidConfig = actual.getVapidConfig;
  actualWebPushRef.sendWebPush = actual.sendWebPush;
  return {
    ...actual,
    getVapidConfig: vi.fn((...args: Parameters<typeof actual.getVapidConfig>) =>
      actual.getVapidConfig(...args)
    ),
    sendWebPush: vi.fn((...args: Parameters<typeof actual.sendWebPush>) =>
      actual.sendWebPush(...args)
    ),
  };
});

vi.mock('@/lib/notifications/dispatch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications/dispatch')>();
  return {
    ...actual,
    notifyRoundPairings: vi.fn((...args: Parameters<typeof actual.notifyRoundPairings>) =>
      actual.notifyRoundPairings(...args)
    ),
  };
});

import {
  ensurePlayerPortalTokenAction,
  getPlayerPortalTokensMapAction,
  getTournamentNoticesAction,
  getTournamentSubscriberCountAction,
  sendTournamentNoticeAction,
} from '@/lib/actions/notifications';
import {
  generatePortalToken,
  notifyRoundPairings,
} from '@/lib/notifications/dispatch';
import { addPlayerAction } from '@/lib/actions/players';
import { publishRoundAction } from '@/lib/actions/rounds';

describe('formatCustomNoticeNotification markdown bodies', () => {
  it('sends plain text no longer than 300 characters so the push payload stays small', () => {
    const body = '**Round 2** moved to [room B](https://x.test)\n![map](https://cdn.test/a.png)\n' + 'x'.repeat(9000);
    const payload = formatCustomNoticeNotification({
      slug: 'open',
      portalToken: 'pt_1',
      title: 'Update',
      body,
    });
    expect(payload.body.length).toBeLessThanOrEqual(300);
    expect(payload.body).not.toContain('**');
    expect(payload.body).not.toContain('![');
    expect(payload.body.startsWith('Round 2 moved to room B')).toBe(true);
  });
});

describe('Notification validation schemas', () => {
  describe('sendNoticeSchema', () => {
    it('accepts a valid notice and trims surrounding whitespace', () => {
      const result = sendNoticeSchema.safeParse({
        title: '  Round 3 Starting Soon  ',
        body: '  Please take your seats at boards 1–12 within 5 minutes.  ',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          title: 'Round 3 Starting Soon',
          body: 'Please take your seats at boards 1–12 within 5 minutes.',
          recipientMode: 'all',
          playerIds: [],
          emailRule: 'fallback',
          extraEmails: [],
        });
      }
    });

    it('requires at least one participant when sending to selected players', () => {
      const playerId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
      expect(
        sendNoticeSchema.safeParse({
          title: 'Board change',
          body: 'Board 4 moved to room B.',
          recipientMode: 'selected',
          playerIds: [],
        }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({
          title: 'Board change',
          body: 'Board 4 moved to room B.',
          recipientMode: 'selected',
          playerIds: [playerId],
        }).success
      ).toBe(true);
    });

    it('rejects empty or too-short title', () => {
      expect(
        sendNoticeSchema.safeParse({ title: '', body: 'Valid body text' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: '   ', body: 'Valid body text' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'A', body: 'Valid body text' }).success
      ).toBe(false);
    });

    it('rejects title exceeding 120 characters', () => {
      const result = sendNoticeSchema.safeParse({
        title: 'x'.repeat(121),
        body: 'Valid body text',
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty or too-short body', () => {
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: '' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: '   ' }).success
      ).toBe(false);
      expect(
        sendNoticeSchema.safeParse({ title: 'Valid title', body: 'x' }).success
      ).toBe(false);
    });

    it('rejects body exceeding 10000 characters', () => {
      const result = sendNoticeSchema.safeParse({
        title: 'Valid title',
        body: 'x'.repeat(10001),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('pushSubscriptionSchema', () => {
    it('accepts a valid https Web Push subscription payload and trims fields', () => {
      const result = pushSubscriptionSchema.safeParse({
        token: '  portal_token_abc123  ',
        endpoint: '  https://fcm.googleapis.com/fcm/send/sample-endpoint-id  ',
        keys: {
          p256dh:
            '  BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM  ',
          auth: '  tBHItJI5svbpez7KI4CCXg  ',
        },
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          token: 'portal_token_abc123',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh:
              'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
            auth: 'tBHItJI5svbpez7KI4CCXg',
          },
        });
      }
    });

    it('accepts http://localhost and http://127.0.0.1 endpoints for local development', () => {
      const validKeys = {
        p256dh:
          'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
      };

      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://localhost:3000/push/sub',
          keys: validKeys,
        }).success
      ).toBe(true);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://127.0.0.1:8787/push/sub',
          keys: validKeys,
        }).success
      ).toBe(true);
    });

    it('rejects malformed or wrong-length p256dh and auth keys', () => {
      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: { p256dh: 'valid-p256dh-key', auth: 'tBHItJI5svbpez7KI4CCXg' },
        }).success
      ).toBe(false);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh:
              'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
            auth: 'short',
          },
        }).success
      ).toBe(false);
    });

    it('rejects empty or oversized portal token', () => {
      expect(
        pushSubscriptionSchema.safeParse({
          token: '   ',
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        }).success
      ).toBe(false);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 't'.repeat(257),
          endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-id',
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        }).success
      ).toBe(false);
    });

    it('rejects invalid, non-https, or oversized endpoint URLs', () => {
      for (const endpoint of [
        'not-a-valid-url',
        'ftp://push.example.com/sub/123',
        'http://example.com/push/sub',
        'http://localhost.evil.com/push/sub',
        `https://fcm.googleapis.com/${'a'.repeat(2040)}`,
      ]) {
        const result = pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint,
          keys: {
            p256dh: 'valid-p256dh-key',
            auth: 'valid-auth-key',
          },
        });
        expect(result.success).toBe(false);
      }
    });

    it('rejects empty, whitespace-only, or oversized push keys', () => {
      for (const keys of [
        { p256dh: '', auth: 'valid-auth-key' },
        { p256dh: '   ', auth: 'valid-auth-key' },
        { p256dh: 'k'.repeat(513), auth: 'valid-auth-key' },
        { p256dh: 'valid-p256dh-key', auth: '' },
        { p256dh: 'valid-p256dh-key', auth: '   ' },
        { p256dh: 'valid-p256dh-key', auth: 'a'.repeat(513) },
      ]) {
        const result = pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'https://web.push.apple.com/QBSomeEndpoint',
          keys,
        });
        expect(result.success).toBe(false);
      }
    });
  });
});

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generateVapidTestKeys(): Promise<VapidConfig> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicRaw = new Uint8Array(
    await crypto.subtle.exportKey('raw', keyPair.publicKey)
  );
  if (!jwk.d) {
    throw new Error('Missing private key scalar d');
  }
  return {
    publicKey: toBase64Url(publicRaw),
    privateKey: jwk.d,
    subject: 'mailto:td@openchess.test',
  };
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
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

function concatTestBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function generateSubscriberKeys(): Promise<{
  p256dh: string;
  auth: string;
  privateKey: CryptoKey;
  publicKeyBytes: Uint8Array<ArrayBuffer>;
  authBytes: Uint8Array<ArrayBuffer>;
}> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const publicRaw = new Uint8Array(
    await crypto.subtle.exportKey('raw', keyPair.publicKey)
  );
  const auth = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  return {
    p256dh: toBase64Url(publicRaw),
    auth: toBase64Url(auth),
    privateKey: keyPair.privateKey,
    publicKeyBytes: publicRaw,
    authBytes: auth,
  };
}

async function decryptAes128GcmPayload(
  body: Uint8Array,
  subscriberPrivateKey: CryptoKey,
  uaPublicBytes: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>
): Promise<unknown> {
  const salt = new Uint8Array(body.subarray(0, 16));
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const rs = view.getUint32(16, false);
  const idlen = body[20];
  expect(rs).toBe(4096);
  expect(idlen).toBe(65);

  const asPublicBytes = new Uint8Array(body.subarray(21, 21 + idlen));
  const ciphertext = new Uint8Array(body.subarray(21 + idlen));

  const asPublicKey = await crypto.subtle.importKey(
    'raw',
    asPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: asPublicKey },
      subscriberPrivateKey,
      256
    )
  );

  const encoder = new TextEncoder();
  const keyInfo = concatTestBytes(
    encoder.encode('WebPush: info\0'),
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
        info: encoder.encode('Content-Encoding: aes128gcm\0'),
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
        info: encoder.encode('Content-Encoding: nonce\0'),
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
    ['decrypt']
  );
  const paddedPlaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonceBytes },
      cekKey,
      ciphertext
    )
  );

  expect(paddedPlaintext[paddedPlaintext.length - 1]).toBe(0x02);
  const jsonBytes = paddedPlaintext.subarray(0, paddedPlaintext.length - 1);
  return JSON.parse(new TextDecoder().decode(jsonBytes));
}

describe('Notification formatters', () => {
  it('formats a paired game notification with color, opponent name + rating, board number, and portal URL', () => {
    const payload = formatMatchupNotification({
      tournamentName: 'Spring Open',
      slug: 'spring-open',
      portalToken: 'tok_abc123',
      roundNumber: 4,
      isBye: false,
      color: 'White',
      boardNumber: 3,
      opponentName: 'Alice Smith',
      opponentRating: 1850,
    });

    expect(payload.title).toContain('Round 4');
    expect(payload.title).toContain('Spring Open');
    expect(payload.body).toContain('White');
    expect(payload.body).toContain('Alice Smith');
    expect(payload.body).toContain('1850');
    expect(payload.body).toContain('3');
    expect(payload.url).toBe('/t/spring-open/my/tok_abc123');
  });

  it('formats a Black paired game without rating', () => {
    const payload = formatMatchupNotification({
      tournamentName: 'Club Rapid',
      slug: 'club-rapid',
      portalToken: 'tok_xyz789',
      roundNumber: 2,
      color: 'Black',
      boardNumber: 7,
      opponentName: 'Bob Jones',
      opponentRating: null,
    });

    expect(payload.body).toContain('Black');
    expect(payload.body).toContain('Bob Jones');
    expect(payload.body).toContain('7');
    expect(payload.url).toBe('/t/club-rapid/my/tok_xyz789');
  });

  it('formats a bye game notification', () => {
    const payload = formatMatchupNotification({
      tournamentName: 'Spring Open',
      slug: 'spring-open',
      portalToken: 'tok_bye123',
      roundNumber: 5,
      isBye: true,
    });

    expect(payload.title).toContain('Round 5');
    expect(payload.body).toContain('Bye');
    expect(payload.url).toBe('/t/spring-open/my/tok_bye123');
  });

  it('formats a custom notice notification with title, body, and portal URL', () => {
    const payload = formatCustomNoticeNotification({
      slug: 'spring-open',
      portalToken: 'tok_notice1',
      title: 'Lunch Break Extended',
      body: 'Round 3 will start at 14:15 instead of 14:00.',
    });

    expect(payload).toEqual({
      title: 'Lunch Break Extended',
      body: 'Round 3 will start at 14:15 instead of 14:00.',
      url: '/t/spring-open/my/tok_notice1',
    });
  });
});

describe('getVapidConfig', () => {
  it('returns null when NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing', () => {
    const prevPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const prevPriv = process.env.VAPID_PRIVATE_KEY;

    try {
      delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      expect(getVapidConfig()).toBeNull();

      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub-only';
      expect(getVapidConfig()).toBeNull();

      delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      process.env.VAPID_PRIVATE_KEY = 'priv-only';
      expect(getVapidConfig()).toBeNull();
    } finally {
      if (prevPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = prevPub;
      if (prevPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = prevPriv;
    }
  });
});

describe('sendWebPush', () => {
  it('sends an aes128gcm-encrypted POST request with verified VAPID JWT and decryptable payload', async () => {
    const vapid = await generateVapidTestKeys();
    const subscriber = await generateSubscriberKeys();
    const endpoint = 'https://fcm.googleapis.com/fcm/send/test-sub-123';
    const inputPayload = {
      title: 'Round 1 Pairing',
      body: 'Board 1 · White vs GM Alpha (2600)',
      url: '/t/open/my/tok1',
    };

    const mockFetch = vi.fn(async () => new Response(null, { status: 201 }));

    const result = await sendWebPush(
      {
        endpoint,
        p256dh: subscriber.p256dh,
        auth: subscriber.auth,
      },
      inputPayload,
      vapid,
      mockFetch as unknown as typeof fetch
    );

    expect(result).toEqual({ ok: true, status: 201 });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [calledUrl, init] = mockFetch.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(endpoint);
    expect(init.method).toBe('POST');

    const headers = new Headers(init.headers);
    const authHeader = headers.get('Authorization') ?? '';
    const match = authHeader.match(
      /^vapid t=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/
    );
    expect(match).not.toBeNull();
    expect(match![2]).toBe(vapid.publicKey);

    // Verify ES256 VAPID JWT signature and claims
    const jwt = match![1];
    const [jwtHeaderB64, jwtPayloadB64, jwtSigB64] = jwt.split('.');
    const vapidPublicKey = await crypto.subtle.importKey(
      'raw',
      fromBase64Url(vapid.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const isSigValid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapidPublicKey,
      fromBase64Url(jwtSigB64),
      new TextEncoder().encode(`${jwtHeaderB64}.${jwtPayloadB64}`)
    );
    expect(isSigValid).toBe(true);

    const claims = JSON.parse(
      new TextDecoder().decode(fromBase64Url(jwtPayloadB64))
    ) as { aud: string; exp: number; sub: string };
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.sub).toBe(vapid.subject);
    expect(claims.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));

    expect(headers.get('Content-Encoding')).toBe('aes128gcm');
    expect(Number(headers.get('TTL'))).toBeGreaterThan(0);

    // Decrypt aes128gcm body and verify round-tripped JSON payload
    expect(init.body).toBeInstanceOf(Uint8Array);
    const bodyBytes = init.body as Uint8Array;
    const decrypted = await decryptAes128GcmPayload(
      bodyBytes,
      subscriber.privateKey,
      subscriber.publicKeyBytes,
      subscriber.authBytes
    );
    expect(decrypted).toEqual(inputPayload);
  });

  it('returns { ok: false, gone: true, status: 410 } when push service responds with 410 Gone', async () => {
    const vapid = await generateVapidTestKeys();
    const subscriber = await generateSubscriberKeys();
    const endpoint = 'https://web.push.apple.com/QBGoneEndpoint';

    const mockFetch = vi.fn(async () => new Response('Gone', { status: 410 }));

    const result = await sendWebPush(
      {
        endpoint,
        p256dh: subscriber.p256dh,
        auth: subscriber.auth,
      },
      {
        title: 'Round 2',
        body: 'Pairing ready',
        url: '/t/open/my/tok2',
      },
      vapid,
      mockFetch as unknown as typeof fetch
    );

    expect(result).toEqual({ ok: false, gone: true, status: 410 });
  });

  it('returns { ok: false, gone: false, status: 0, error } when fetch throws a network error', async () => {
    const vapid = await generateVapidTestKeys();
    const subscriber = await generateSubscriberKeys();
    const endpoint = 'https://fcm.googleapis.com/fcm/send/network-fail';

    const mockFetch = vi.fn(async () => {
      throw new Error('DNS lookup failed');
    });

    const result = await sendWebPush(
      {
        endpoint,
        p256dh: subscriber.p256dh,
        auth: subscriber.auth,
      },
      {
        title: 'Round 3',
        body: 'Pairing ready',
      },
      vapid,
      mockFetch as unknown as typeof fetch
    );

    expect(result).toEqual({
      ok: false,
      gone: false,
      status: 0,
      error: 'DNS lookup failed',
    });
  });

  it('rejects subscriber auth secrets that are not 16 bytes', async () => {
    const vapid = await generateVapidTestKeys();
    const subscriber = await generateSubscriberKeys();

    await expect(
      sendWebPush(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/bad-auth',
          p256dh: subscriber.p256dh,
          auth: toBase64Url(new Uint8Array(8)),
        },
        { title: 'Test', body: 'Body' },
        vapid
      )
    ).rejects.toThrow(/16 bytes/);
  });

  it('rejects payloads that exceed the single aes128gcm record size', async () => {
    const vapid = await generateVapidTestKeys();
    const subscriber = await generateSubscriberKeys();

    await expect(
      sendWebPush(
        {
          endpoint: 'https://fcm.googleapis.com/fcm/send/oversized',
          p256dh: subscriber.p256dh,
          auth: subscriber.auth,
        },
        { title: 'Oversized', body: 'x'.repeat(4100) },
        vapid
      )
    ).rejects.toThrow(/record size/);
  });
});

interface MockDbState {
  tournaments?: any[];
  rounds?: any[];
  games?: any[];
  players?: any[];
  player_portal_tokens?: any[];
  push_subscriptions?: any[];
  tournament_notices?: any[];
}

function createMockSupabase(state: MockDbState) {
  const inserted: Record<string, any[]> = {};
  const deleted: Array<{ table: string; filters: Array<[string, any]> }> = [];

  const makeBuilder = (table: string) => {
    const filters: Array<[string, any]> = [];
    let mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let insertPayload: any = null;
    let selectOptions: any = null;

    const getRows = (): any[] => {
      const source = ((state as Record<string, any[]>)[table] || []).slice();
      return source.filter((row) =>
        filters.every(([key, val]) => {
          if (Array.isArray(val)) return val.includes(row[key]);
          return row[key] === val;
        })
      );
    };

    const builder: any = {
      select: (_cols?: string, opts?: any) => {
        if (mode === 'select') {
          selectOptions = opts || null;
        }
        return builder;
      },
      insert: (payload: any) => {
        mode = 'insert';
        insertPayload = payload;
        const rows = Array.isArray(payload) ? payload : [payload];
        const existingRows = (state as Record<string, any[]>)[table] || [];
        (state as Record<string, any[]>)[table] = [...existingRows, ...rows];
        inserted[table] = [...(inserted[table] || []), ...rows];
        return builder;
      },
      upsert: (payload: any, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) => {
        mode = 'upsert';
        insertPayload = payload;
        const rows = Array.isArray(payload) ? payload : [payload];
        const existingRows = (state as Record<string, any[]>)[table] || [];
        const conflictKey = opts?.onConflict;
        for (const row of rows) {
          const matchIdx = conflictKey
            ? existingRows.findIndex((r) => r[conflictKey] === row[conflictKey])
            : -1;
          if (matchIdx === -1) {
            existingRows.push(row);
            inserted[table] = [...(inserted[table] || []), row];
          } else if (!opts?.ignoreDuplicates) {
            existingRows[matchIdx] = { ...existingRows[matchIdx], ...row };
          }
        }
        (state as Record<string, any[]>)[table] = existingRows;
        return builder;
      },
      update: (_payload: any) => {
        mode = 'update';
        return builder;
      },
      delete: () => {
        mode = 'delete';
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push([col, val]);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        filters.push([col, vals]);
        return builder;
      },
      order: () => builder,
      maybeSingle: async () => {
        if (mode === 'insert') {
          const row = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
          return { data: { id: 'new-id', ...row }, error: null };
        }
        const rows = getRows();
        return { data: rows[0] ?? null, error: null };
      },
      single: async () => {
        if (mode === 'insert') {
          const row = Array.isArray(insertPayload) ? insertPayload[0] : insertPayload;
          return { data: { id: 'notice-1', ...row }, error: null };
        }
        const rows = getRows();
        return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
      },
      then: (resolve: (val: any) => void, reject?: (err: any) => void) => {
        try {
          if (mode === 'delete') {
            deleted.push({ table, filters: [...filters] });
            return resolve({ data: null, error: null });
          }
          if (mode === 'update') {
            return resolve({ data: null, error: null });
          }
          if (mode === 'insert' || mode === 'upsert') {
            const rows = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
            return resolve({ data: rows, error: null });
          }
          const rows = getRows();
          if (selectOptions?.head) {
            return resolve({ count: rows.length, data: null, error: null });
          }
          return resolve({ data: rows, error: null });
        } catch (err) {
          if (reject) reject(err);
        }
      },
    };

    return builder;
  };

  return {
    from: vi.fn((table: string) => makeBuilder(table)),
    inserted,
    deleted,
  };
}

describe('Notification server actions', () => {
  const testVapid: VapidConfig = {
    publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
    privateKey: 'test-private-key',
    subject: 'mailto:td@openchess.test',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    if (actualWebPushRef.getVapidConfig) {
      vi.mocked(getVapidConfig).mockImplementation(actualWebPushRef.getVapidConfig);
    }
    if (actualWebPushRef.sendWebPush) {
      vi.mocked(sendWebPush).mockImplementation(actualWebPushRef.sendWebPush);
    }
  });

  afterEach(() => {
    if (actualWebPushRef.getVapidConfig) {
      vi.mocked(getVapidConfig).mockImplementation(actualWebPushRef.getVapidConfig);
    }
    if (actualWebPushRef.sendWebPush) {
      vi.mocked(sendWebPush).mockImplementation(actualWebPushRef.sendWebPush);
    }
  });

  it('generatePortalToken generates unique URL-safe pt_ tokens', () => {
    const t1 = generatePortalToken();
    const t2 = generatePortalToken();
    expect(t1).toMatch(/^pt_[a-f0-9]{32}$/);
    expect(t2).toMatch(/^pt_[a-f0-9]{32}$/);
    expect(t1).not.toBe(t2);
  });

  it('ensurePlayerPortalTokenAction returns existing token or creates a new one', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });

    const mockSbExisting = createMockSupabase({
      players: [{ id: 'p-1', tournament_id: 't-1' }],
      player_portal_tokens: [
        { player_id: 'p-1', tournament_id: 't-1', token: 'pt_existing123' },
      ],
    });
    mockCreateClient.mockResolvedValue(mockSbExisting);

    const existing = await ensurePlayerPortalTokenAction('t-1', 'p-1');
    expect(existing).toBe('pt_existing123');
    expect(mockSbExisting.inserted.player_portal_tokens).toBeUndefined();

    const mockSbMissing = createMockSupabase({
      players: [{ id: 'p-2', tournament_id: 't-1' }],
      player_portal_tokens: [],
    });
    mockCreateClient.mockResolvedValue(mockSbMissing);

    const created = await ensurePlayerPortalTokenAction('t-1', 'p-2');
    expect(created).toMatch(/^pt_[a-f0-9]{32}$/);
    expect(mockSbMissing.inserted.player_portal_tokens).toHaveLength(1);
    expect(mockSbMissing.inserted.player_portal_tokens[0]).toMatchObject({
      player_id: 'p-2',
      tournament_id: 't-1',
      token: created,
    });

    const mockSbForeignPlayer = createMockSupabase({
      players: [{ id: 'p-other', tournament_id: 't-other' }],
      player_portal_tokens: [],
    });
    mockCreateClient.mockResolvedValue(mockSbForeignPlayer);
    await expect(ensurePlayerPortalTokenAction('t-1', 'p-other')).rejects.toThrow(
      /not found in this tournament/i
    );
  });

  it('getPlayerPortalTokensMapAction returns a player_id -> token map', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        player_portal_tokens: [
          { player_id: 'p-1', tournament_id: 't-1', token: 'pt_1' },
          { player_id: 'p-2', tournament_id: 't-1', token: 'pt_2' },
        ],
      })
    );

    const map = await getPlayerPortalTokensMapAction('t-1');
    expect(map).toEqual({ 'p-1': 'pt_1', 'p-2': 'pt_2' });
  });

  it('sendTournamentNoticeAction inserts notice, sends pushes, prunes 410s, and revalidates paths', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });

    const mockSb = createMockSupabase({
      push_subscriptions: [
        {
          id: 'sub-1',
          tournament_id: 't-1',
          player_id: 'p-1',
          endpoint: 'https://push.example/ok',
          p256dh: 'key-1',
          auth: 'auth-1',
        },
        {
          id: 'sub-2',
          tournament_id: 't-1',
          player_id: 'p-2',
          endpoint: 'https://push.example/gone',
          p256dh: 'key-2',
          auth: 'auth-2',
        },
      ],
      player_portal_tokens: [
        { player_id: 'p-1', tournament_id: 't-1', token: 'pt_p1' },
        { player_id: 'p-2', tournament_id: 't-1', token: 'pt_p2' },
      ],
    });
    mockCreateClient.mockResolvedValue(mockSb);
    vi.mocked(getVapidConfig).mockReturnValue(testVapid);
    vi.mocked(sendWebPush).mockImplementation(async (target) => {
      if (target.endpoint.endsWith('/gone')) {
        return { ok: false, gone: true, status: 410 };
      }
      return { ok: true, status: 201 };
    });

    const result = await sendTournamentNoticeAction('t-1', {
      title: 'Lunch Break',
      body: 'Round 2 resumes at 14:00.',
    });

    expect(result.success).toBe(true);
    expect(result.sentCount).toBe(1);
    expect(result.prunedCount).toBe(1);
    expect(mockSb.inserted.tournament_notices).toEqual([
      {
        tournament_id: 't-1',
        title: 'Lunch Break',
        body: 'Round 2 resumes at 14:00.',
        created_by: 'admin-1',
        recipient_player_ids: null,
        email_rule: 'fallback',
      },
    ]);
    expect(vi.mocked(sendWebPush)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendWebPush)).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/ok', p256dh: 'key-1', auth: 'auth-1' },
      expect.objectContaining({
        title: 'Lunch Break',
        body: 'Round 2 resumes at 14:00.',
        url: '/t/spring-open/my/pt_p1',
      }),
      testVapid
    );
    expect(mockSb.deleted).toEqual([
      {
        table: 'push_subscriptions',
        filters: [
          ['tournament_id', 't-1'],
          ['endpoint', ['https://push.example/gone']],
        ],
      },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/t/spring-open');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/t/spring-open/manage/notices');
  });

  it('sendTournamentNoticeAction succeeds without throwing when VAPID config is missing', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });
    const mockSb = createMockSupabase({});
    mockCreateClient.mockResolvedValue(mockSb);
    vi.mocked(getVapidConfig).mockReturnValue(null);

    const result = await sendTournamentNoticeAction('t-1', {
      title: 'Schedule Update',
      body: 'Doors open at 09:00.',
    });

    expect(result.success).toBe(true);
    expect(result.sentCount).toBe(0);
    expect(vi.mocked(sendWebPush)).not.toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalledWith('/t/spring-open');
  });

  it('getTournamentNoticesAction and getTournamentSubscriberCountAction return expected data', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        tournament_notices: [
          { id: 'n-1', tournament_id: 't-1', title: 'Notice 1', body: 'Body 1' },
        ],
        push_subscriptions: [
          { id: 's-1', tournament_id: 't-1', player_id: 'p-1' },
          { id: 's-2', tournament_id: 't-1', player_id: 'p-2' },
        ],
      })
    );

    const notices = await getTournamentNoticesAction('t-1');
    const count = await getTournamentSubscriberCountAction('t-1');

    expect(notices).toHaveLength(1);
    expect(count).toBe(2);
  });

  it('notifyRoundPairings sends White, Black, and Bye notifications and prunes 410s', async () => {
    const mockSb = createMockSupabase({
      tournaments: [{ id: 't-1', name: 'Spring Open', slug: 'spring-open' }],
      rounds: [{ id: 'r-2', tournament_id: 't-1', number: 2 }],
      games: [
        {
          id: 'g-1',
          tournament_id: 't-1',
          round_id: 'r-2',
          board: 1,
          white_id: 'p-1',
          black_id: 'p-2',
          result: 'unplayed',
        },
        {
          id: 'g-2',
          tournament_id: 't-1',
          round_id: 'r-2',
          board: 2,
          white_id: 'p-3',
          black_id: null,
          result: 'bye',
        },
      ],
      players: [
        { id: 'p-1', tournament_id: 't-1', name: 'Alice', rating: 1900 },
        { id: 'p-2', tournament_id: 't-1', name: 'Bob', rating: 1800 },
        { id: 'p-3', tournament_id: 't-1', name: 'Charlie', rating: 1700 },
      ],
      player_portal_tokens: [
        { player_id: 'p-1', tournament_id: 't-1', token: 'pt_alice' },
        { player_id: 'p-2', tournament_id: 't-1', token: 'pt_bob' },
        { player_id: 'p-3', tournament_id: 't-1', token: 'pt_charlie' },
      ],
      push_subscriptions: [
        {
          id: 'sub-1',
          tournament_id: 't-1',
          player_id: 'p-1',
          endpoint: 'https://push.example/alice',
          p256dh: 'k1',
          auth: 'a1',
        },
        {
          id: 'sub-2',
          tournament_id: 't-1',
          player_id: 'p-2',
          endpoint: 'https://push.example/bob-gone',
          p256dh: 'k2',
          auth: 'a2',
        },
        {
          id: 'sub-3',
          tournament_id: 't-1',
          player_id: 'p-3',
          endpoint: 'https://push.example/charlie',
          p256dh: 'k3',
          auth: 'a3',
        },
      ],
    });
    mockCreateClient.mockResolvedValue(mockSb);
    vi.mocked(getVapidConfig).mockReturnValue(testVapid);
    vi.mocked(sendWebPush).mockImplementation(async (target) => {
      if (target.endpoint.endsWith('-gone')) {
        return { ok: false, gone: true, status: 404 };
      }
      return { ok: true, status: 201 };
    });

    await notifyRoundPairings('t-1', 2);

    expect(vi.mocked(sendWebPush)).toHaveBeenCalledTimes(3);
    expect(vi.mocked(sendWebPush)).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/alice', p256dh: 'k1', auth: 'a1' },
      expect.objectContaining({
        title: 'Round 2 Pairing — Spring Open',
        body: 'Board 1 · White vs Bob (1800)',
        url: '/t/spring-open/my/pt_alice',
      }),
      testVapid
    );
    expect(vi.mocked(sendWebPush)).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/bob-gone', p256dh: 'k2', auth: 'a2' },
      expect.objectContaining({
        title: 'Round 2 Pairing — Spring Open',
        body: 'Board 1 · Black vs Alice (1900)',
        url: '/t/spring-open/my/pt_bob',
      }),
      testVapid
    );
    expect(vi.mocked(sendWebPush)).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/charlie', p256dh: 'k3', auth: 'a3' },
      expect.objectContaining({
        title: 'Round 2 Pairing — Spring Open',
        body: 'You have a Bye in Round 2.',
        url: '/t/spring-open/my/pt_charlie',
      }),
      testVapid
    );
    expect(mockSb.deleted).toEqual([
      {
        table: 'push_subscriptions',
        filters: [
          ['tournament_id', 't-1'],
          ['endpoint', ['https://push.example/bob-gone']],
        ],
      },
    ]);
  });

  it('notifyRoundPairings returns early when VAPID is missing and never throws on errors', async () => {
    vi.mocked(getVapidConfig).mockReturnValue(null);
    await expect(notifyRoundPairings('t-1', 1)).resolves.toBeUndefined();
    expect(mockCreateClient).not.toHaveBeenCalled();

    vi.mocked(getVapidConfig).mockReturnValue(testVapid);
    mockCreateClient.mockRejectedValue(new Error('DB connection failed'));
    await expect(notifyRoundPairings('t-1', 1)).resolves.toBeUndefined();
  });

  it('publishRoundAction calls notifyRoundPairings only when transitioning from draft to published', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: 't-1', slug: 'spring-open', name: 'Spring Open' },
    });
    vi.mocked(notifyRoundPairings).mockResolvedValue(undefined);

    const mockSbDraft = createMockSupabase({
      rounds: [{ id: 'r-1', tournament_id: 't-1', number: 1, status: 'draft' }],
    });
    mockCreateClient.mockResolvedValue(mockSbDraft);

    await expect(publishRoundAction('r-1')).resolves.toMatchObject({ success: true });
    expect(vi.mocked(notifyRoundPairings)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(notifyRoundPairings)).toHaveBeenCalledWith('t-1', 1);

    vi.mocked(notifyRoundPairings).mockClear();

    const mockSbPublished = createMockSupabase({
      rounds: [{ id: 'r-2', tournament_id: 't-1', number: 2, status: 'published' }],
    });
    mockCreateClient.mockResolvedValue(mockSbPublished);

    await expect(publishRoundAction('r-2')).resolves.toMatchObject({ success: true });
    expect(vi.mocked(notifyRoundPairings)).not.toHaveBeenCalled();
  });

  it('addPlayerAction inserts a player_portal_tokens row and returns portal_token', async () => {
    mockAssertTournamentAdmin.mockResolvedValue({
      authorized: true,
      user: { id: 'admin-1' },
      tournament: { id: '11111111-1111-4111-8111-111111111111', slug: 'spring-open', name: 'Spring Open' },
    });

    const mockSb = createMockSupabase({
      players: [],
      player_portal_tokens: [],
    });
    mockCreateClient.mockResolvedValue(mockSb);

    const res = await addPlayerAction({
      tournamentId: '11111111-1111-4111-8111-111111111111',
      name: 'Alice',
      rating: 1900,
    });

    expect(res.success).toBe(true);
    expect(res.player.portal_token).toMatch(/^pt_[a-f0-9]{32}$/);
    expect(mockSb.inserted.player_portal_tokens).toHaveLength(1);
    expect(mockSb.inserted.player_portal_tokens[0]).toMatchObject({
      tournament_id: '11111111-1111-4111-8111-111111111111',
      token: res.player.portal_token,
    });
  });
});
