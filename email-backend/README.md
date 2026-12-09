# email-backend

Small HTTP to SMTP relay for Bengal Swiss. Cloudflare Workers cannot open SMTP ports, so the app
sends each email as a signed HTTPS request to this service, which delivers it over SMTP.

## API

`POST /send` (JSON). `GET /health` returns `ok` and is the only route without authentication.

```
Authorization: Bearer <EMAIL_API_SECRET>
X-Timestamp:   <unix seconds>
X-Signature:   hex(HMAC-SHA256(EMAIL_API_SECRET, "<timestamp>.<raw request body>"))

{ "to": "a@b.com", "subject": "Hi", "html": "<p>..</p>", "text": "..", "replyTo": "x@y.com", "from": "Name <addr@your-domain>" }
```

Responses: `200 {"ok":true}`, `400` bad body, `401` any authorization failure, `413` over 1 MB,
`429` rate limited, `502 {"error":"..."}` SMTP failure.

## Who can call it

Only a caller that holds `EMAIL_API_SECRET`: the bearer secret and a matching HMAC signature are
both required, timestamps older than 5 minutes are rejected (replay), comparisons are constant
time, requests with an `Origin` header (browsers) are rejected and no CORS headers are sent.
The service refuses to start without a secret of 32+ characters. It is rate limited per client IP
and only sends from the `SMTP_FROM` domain, so a stolen secret cannot spoof other senders.
Keep the secret in the Worker's secrets, never in a `NEXT_PUBLIC_` variable.

## Deploy on Dokploy

1. Create an Application from this Git repository. Build type Dockerfile, build path `email-backend`,
   Dockerfile `Dockerfile`.
2. Environment (see `.env.example`): `EMAIL_API_SECRET` (`openssl rand -hex 32`), `SMTP_HOST`,
   `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `TRUST_PROXY=true`.
3. Add a domain with HTTPS (for example `mail-api.example.com`), container port `8787`.
4. In the app (Cloudflare Worker secrets): `EMAIL_API_URL=https://mail-api.example.com/send`,
   `EMAIL_API_SECRET=<same value>`, optional `EMAIL_FROM`.
5. Send a test email from the app's Email tab.

Rotating the secret: set the new value in Dokploy and in the Worker, then redeploy both.

## Local

```
npm install
EMAIL_API_SECRET=$(openssl rand -hex 32) SMTP_HOST=... SMTP_FROM=... node server.mjs
npm test
```
