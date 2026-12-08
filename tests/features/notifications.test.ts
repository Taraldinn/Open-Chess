import { describe, expect, it, vi } from 'vitest';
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
        });
      }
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

    it('rejects body exceeding 2000 characters', () => {
      const result = sendNoticeSchema.safeParse({
        title: 'Valid title',
        body: 'x'.repeat(2001),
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
      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://localhost:3000/push/sub',
          keys: { p256dh: 'valid-p256dh-key', auth: 'valid-auth-key' },
        }).success
      ).toBe(true);

      expect(
        pushSubscriptionSchema.safeParse({
          token: 'portal_token_abc123',
          endpoint: 'http://127.0.0.1:8787/push/sub',
          keys: { p256dh: 'valid-p256dh-key', auth: 'valid-auth-key' },
        }).success
      ).toBe(true);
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
