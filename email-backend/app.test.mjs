import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createApp, loadConfig } from './app.mjs';

const SECRET = 'k'.repeat(40);
const good = { to: 'a@b.com', subject: 'Hi', html: '<p>x</p>', text: 'x' };

async function start(overrides = {}) {
  const sent = [];
  let now = 1_700_000_000_000;
  const server = createApp({
    secret: SECRET,
    smtpFrom: 'Bengal <noreply@bengal.test>',
    sendMail: async (m) => {
      if (overrides.fail) throw new Error(overrides.fail);
      sent.push(m);
    },
    now: () => now,
    rateLimitPerMinute: overrides.rateLimitPerMinute ?? 1000,
    trustProxy: false,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ts = () => String(Math.floor(now / 1000));
  async function call(body = good, { headers = {}, secret = SECRET, timestamp, raw, path = '/send' } = {}) {
    const text = raw ?? JSON.stringify(body);
    const t = timestamp ?? ts();
    const h = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
      'X-Timestamp': t,
      'X-Signature': createHmac('sha256', secret).update(`${t}.${text}`).digest('hex'),
      ...headers,
    };
    for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    const res = await fetch(base + path, { method: 'POST', headers: h, body: text });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  return { server, sent, call, advance: (ms) => (now += ms), base };
}

test('valid signed request sends the mail', async () => {
  const s = await start();
  const r = await s.call();
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].to, 'a@b.com');
  assert.equal(s.sent[0].from, 'Bengal <noreply@bengal.test>');
  s.server.close();
});

test('rejects missing auth headers with 401', async () => {
  const s = await start();
  for (const h of [{ Authorization: null }, { 'X-Timestamp': null }, { 'X-Signature': null }]) {
    assert.equal((await s.call(good, { headers: h })).status, 401);
  }
  assert.equal(s.sent.length, 0);
  s.server.close();
});

test('rejects wrong secret (bearer and signature) with 401', async () => {
  const s = await start();
  assert.equal((await s.call(good, { secret: 'z'.repeat(40) })).status, 401);
  // right bearer, signature from another secret
  const wrongSig = createHmac('sha256', 'z'.repeat(40)).update('x').digest('hex');
  assert.equal((await s.call(good, { headers: { 'X-Signature': wrongSig } })).status, 401);
  assert.equal(s.sent.length, 0);
  s.server.close();
});

test('rejects a tampered body', async () => {
  const s = await start();
  const text = JSON.stringify(good);
  const t = String(Math.floor(1_700_000_000_000 / 1000));
  const sig = createHmac('sha256', SECRET).update(`${t}.${text}`).digest('hex');
  const res = await fetch(s.base + '/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${SECRET}`, 'X-Timestamp': t, 'X-Signature': sig },
    body: JSON.stringify({ ...good, to: 'attacker@evil.com' }),
  });
  assert.equal(res.status, 401);
  assert.equal(s.sent.length, 0);
  s.server.close();
});

test('rejects stale and future timestamps (replay window)', async () => {
  const s = await start();
  const old = String(Math.floor(1_700_000_000_000 / 1000) - 301);
  const future = String(Math.floor(1_700_000_000_000 / 1000) + 301);
  assert.equal((await s.call(good, { timestamp: old })).status, 401);
  assert.equal((await s.call(good, { timestamp: future })).status, 401);
  assert.equal((await s.call(good, { timestamp: 'abc' })).status, 401);
  s.advance(10_000);
  assert.equal((await s.call()).status, 200);
  s.server.close();
});

test('rejects browser requests that carry an Origin header', async () => {
  const s = await start();
  const r = await s.call(good, { headers: { Origin: 'https://evil.example' } });
  assert.equal(r.status, 401);
  assert.equal(s.sent.length, 0);
  s.server.close();
});

test('sends no CORS headers', async () => {
  const s = await start();
  const res = await fetch(s.base + '/send', { method: 'OPTIONS', headers: { Origin: 'https://x.test' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.notEqual(res.status, 200);
  s.server.close();
});

test('rate limits per client with 429', async () => {
  const s = await start({ rateLimitPerMinute: 3 });
  for (let i = 0; i < 3; i++) await s.call(good, { secret: 'z'.repeat(40) });
  assert.equal((await s.call()).status, 429);
  s.advance(61_000);
  assert.equal((await s.call()).status, 200);
  s.server.close();
});

test('rejects bad bodies with 400 (after auth)', async () => {
  const s = await start();
  const bad = [
    { ...good, to: 'a@b.com, c@d.com' },
    { ...good, to: 'not-an-email' },
    { ...good, to: 'a@b.com\nBcc: x@y.com' },
    { ...good, subject: '' },
    { ...good, subject: 'line\nbreak' },
    { ...good, html: 5 },
    { ...good, replyTo: 'nope' },
  ];
  for (const b of bad) assert.equal((await s.call(b)).status, 400, JSON.stringify(b));
  assert.equal((await s.call(null, { raw: '{not json' })).status, 400);
  assert.equal(s.sent.length, 0);
  s.server.close();
});

test('rejects bodies over 1 MB with 413', async () => {
  const s = await start();
  const r = await s.call({ ...good, html: 'x'.repeat(1_100_000) });
  assert.equal(r.status, 413);
  s.server.close();
});

test('only honours a from address on the configured domain', async () => {
  const s = await start();
  await s.call({ ...good, from: 'Org <events@bengal.test>' });
  await s.call({ ...good, from: 'CEO <ceo@evil.com>' });
  assert.equal(s.sent[0].from, 'Org <events@bengal.test>');
  assert.equal(s.sent[1].from, 'Bengal <noreply@bengal.test>');
  s.server.close();
});

test('passes replyTo through', async () => {
  const s = await start();
  await s.call({ ...good, replyTo: 'org@x.com' });
  assert.equal(s.sent[0].replyTo, 'org@x.com');
  s.server.close();
});

test('SMTP failure becomes 502 with a short message, no secrets', async () => {
  const s = await start({ fail: 'Invalid login: 535 auth failed\nstack trace here' });
  const r = await s.call();
  assert.equal(r.status, 502);
  assert.match(r.json.error, /535 auth failed/);
  assert.doesNotMatch(r.json.error, /stack trace/);
  assert.doesNotMatch(JSON.stringify(r.json), new RegExp(SECRET));
  s.server.close();
});

test('health is open and reveals nothing; unknown routes 404', async () => {
  const s = await start();
  const h = await fetch(s.base + '/health');
  assert.equal(h.status, 200);
  assert.equal(await h.text(), 'ok');
  assert.equal((await s.call(good, { path: '/nope' })).status, 404);
  s.server.close();
});

test('loadConfig fails closed without a strong secret', () => {
  const base = { SMTP_HOST: 'smtp.x.com', SMTP_FROM: 'a@x.com' };
  assert.throws(() => loadConfig({ ...base }), /EMAIL_API_SECRET/);
  assert.throws(() => loadConfig({ ...base, EMAIL_API_SECRET: 'short' }), /32/);
  assert.throws(() => loadConfig({ EMAIL_API_SECRET: SECRET, SMTP_FROM: 'a@x.com' }), /SMTP_HOST/);
  assert.throws(() => loadConfig({ EMAIL_API_SECRET: SECRET, SMTP_HOST: 'h' }), /SMTP_FROM/);
  const ok = loadConfig({ ...base, EMAIL_API_SECRET: SECRET });
  assert.equal(ok.secret, SECRET);
  assert.equal(ok.port, 8787);
});

test('/verify returns ok when the SMTP login works, without sending mail', async () => {
  const server = createApp({
    secret: SECRET,
    smtpFrom: 'Bengal <noreply@bengal.test>',
    sendMail: async () => {
      throw new Error('must not send');
    },
    verify: async () => {},
    now: () => 1_700_000_000_000,
    rateLimitPerMinute: 1000,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const t = String(1_700_000_000);
  const text = '{}';
  const res = await fetch(`http://127.0.0.1:${server.address().port}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SECRET}`,
      'X-Timestamp': t,
      'X-Signature': createHmac('sha256', SECRET).update(`${t}.${text}`).digest('hex'),
    },
    body: text,
  });
  assert.equal(res.status, 200);
  server.close();
});

test('/verify returns 502 with a short message when SMTP login fails', async () => {
  const server = createApp({
    secret: SECRET,
    smtpFrom: 'Bengal <noreply@bengal.test>',
    sendMail: async () => {},
    verify: async () => {
      throw new Error('Invalid login: 535 auth failed\nstack');
    },
    now: () => 1_700_000_000_000,
    rateLimitPerMinute: 1000,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const t = String(1_700_000_000);
  const text = '{}';
  const res = await fetch(`http://127.0.0.1:${server.address().port}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SECRET}`,
      'X-Timestamp': t,
      'X-Signature': createHmac('sha256', SECRET).update(`${t}.${text}`).digest('hex'),
    },
    body: text,
  });
  const json = await res.json();
  assert.equal(res.status, 502);
  assert.match(json.error, /535 auth failed/);
  assert.doesNotMatch(json.error, /stack/);
  server.close();
});
