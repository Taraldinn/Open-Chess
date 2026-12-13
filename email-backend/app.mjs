import { createServer } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const MAX_BODY = 1024 * 1024;
const MAX_DRAIN = 10 * 1024 * 1024;
const REPLAY_WINDOW_SECONDS = 300;
const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** Reads and validates configuration; throws so the service fails closed. */
export function loadConfig(env) {
  const secret = env.EMAIL_API_SECRET;
  if (!secret) throw new Error('EMAIL_API_SECRET is required');
  if (secret.length < 32) throw new Error('EMAIL_API_SECRET must be at least 32 characters');
  if (!env.SMTP_HOST) throw new Error('SMTP_HOST is required');
  if (!env.SMTP_FROM) throw new Error('SMTP_FROM is required');
  return {
    secret,
    smtp: {
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 587),
      secure: env.SMTP_SECURE === 'true',
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
    smtpFrom: env.SMTP_FROM,
    port: Number(env.PORT || 8787),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE || 60),
    trustProxy: env.TRUST_PROXY === 'true',
  };
}

const digest = (value) => createHash('sha256').update(String(value)).digest();
/** Constant-time string comparison (hashes first so lengths never leak). */
const safeEqual = (a, b) => timingSafeEqual(digest(a), digest(b));

const domainOf = (address) => {
  const m = /<([^>]+)>/.exec(address);
  const bare = (m ? m[1] : address).trim();
  const at = bare.lastIndexOf('@');
  return at === -1 ? '' : bare.slice(at + 1).toLowerCase();
};

const isAddress = (v) => typeof v === 'string' && v.length <= 254 && ADDRESS.test(v);

function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Body must be a JSON object';
  if (!isAddress(body.to)) return '"to" must be a single valid email address';
  if (typeof body.subject !== 'string' || !body.subject.trim() || body.subject.length > 200) {
    return '"subject" is required (max 200 characters)';
  }
  if (/[\r\n]/.test(body.subject)) return '"subject" must be a single line';
  if (typeof body.html !== 'string' || !body.html) return '"html" is required';
  if (body.text !== undefined && typeof body.text !== 'string') return '"text" must be a string';
  if (body.replyTo !== undefined && !isAddress(body.replyTo)) return '"replyTo" must be a valid email address';
  if (body.from !== undefined && typeof body.from !== 'string') return '"from" must be a string';
  return null;
}

/**
 * Creates the HTTP server. Dependencies are injected so tests need no SMTP and no real clock.
 * Only a caller holding EMAIL_API_SECRET can send: bearer secret AND an HMAC-SHA256 signature
 * over "<timestamp>.<rawBody>", with a 5 minute replay window.
 */
export function createApp({
  secret,
  smtpFrom,
  sendMail,
  verify = null,
  now = Date.now,
  rateLimitPerMinute = 60,
  trustProxy = false,
}) {
  const hits = new Map();

  function limited(key) {
    const t = now();
    const recent = (hits.get(key) || []).filter((x) => t - x < 60_000);
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (t - v[v.length - 1] >= 60_000) hits.delete(k);
    }
    return recent.length > rateLimitPerMinute;
  }

  function reply(res, status, payload, text = false) {
    const data = text ? payload : JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': text ? 'text/plain' : 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  }

  const unauthorized = (res) => reply(res, 401, { error: 'Unauthorized' });

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      let tooBig = false;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_DRAIN) return req.destroy();
        if (size > MAX_BODY) {
          tooBig = true;
          chunks.length = 0;
        } else if (!tooBig) {
          chunks.push(chunk);
        }
      });
      req.on('end', () => resolve(tooBig ? null : Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
      req.on('close', () => {
        if (!req.complete) reject(new Error('aborted'));
      });
    });
  }

  return createServer(async (req, res) => {
    try {
      const path = (req.url || '').split('?')[0];
      if (req.method === 'GET' && path === '/health') return reply(res, 200, 'ok', true);
      if (path !== '/send' && path !== '/verify') return reply(res, 404, { error: 'Not found' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });

      const forwarded = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
      if (limited(forwarded || req.socket.remoteAddress || 'unknown')) {
        return reply(res, 429, { error: 'Too many requests' });
      }

      // Browsers always send Origin on cross-site requests; this API is server-to-server only.
      if (req.headers.origin) return unauthorized(res);

      const auth = String(req.headers.authorization || '');
      const timestamp = String(req.headers['x-timestamp'] || '');
      const signature = String(req.headers['x-signature'] || '');
      if (!auth.startsWith('Bearer ') || !timestamp || !signature) return unauthorized(res);
      if (!/^\d{1,12}$/.test(timestamp)) return unauthorized(res);
      if (Math.abs(now() / 1000 - Number(timestamp)) > REPLAY_WINDOW_SECONDS) return unauthorized(res);
      if (!safeEqual(auth.slice(7), secret)) return unauthorized(res);

      const raw = await readBody(req);
      if (raw === null) return reply(res, 413, { error: 'Request too large' });

      const expected = createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
      if (!safeEqual(signature, expected)) return unauthorized(res);

      if (path === '/verify') {
        // Connection check: confirms the SMTP login works without sending any mail.
        if (!verify) return reply(res, 501, { error: 'Verify is not available' });
        try {
          await verify();
          return reply(res, 200, { ok: true });
        } catch (err) {
          const message = String(err?.message || 'SMTP connection failed').split('\n')[0].slice(0, 150);
          return reply(res, 502, { error: message });
        }
      }

      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(res, 400, { error: 'Body must be valid JSON' });
      }
      const problem = validate(body);
      if (problem) return reply(res, 400, { error: problem });

      const from = body.from && domainOf(body.from) === domainOf(smtpFrom) ? body.from : smtpFrom;
      try {
        await sendMail({
          from,
          to: body.to,
          subject: body.subject,
          html: body.html,
          ...(body.text ? { text: body.text } : {}),
          ...(body.replyTo ? { replyTo: body.replyTo } : {}),
        });
      } catch (err) {
        const message = String(err?.message || 'SMTP delivery failed').split('\n')[0].slice(0, 150);
        return reply(res, 502, { error: message });
      }
      return reply(res, 200, { ok: true });
    } catch {
      if (!res.headersSent) reply(res, 500, { error: 'Internal error' });
    }
  });
}
