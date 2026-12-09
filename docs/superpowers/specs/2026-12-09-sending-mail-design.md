# Sending Mail: Email Delivery for Notices and Private Links

**Date:** 2026-12-09
**Status:** Draft, awaiting approval

## Intent
Push notices only reach players who opened their private portal link and enabled notifications. Email is a **fallback channel** so organizers can still reach everyone else, and a way to deliver each player's private portal link. This reverses the "no email notifications" non-goal in the 2026-12-08 notifications spec; that non-goal no longer applies.

## Goals
1. Collect each participant's email at registration. The field stays optional; participants without an address are skipped by every email feature.
2. Organizers can email a player's private portal link (`/t/[slug]/my/[token]`), one player or in bulk.
3. Organizers can add custom email addresses (not tied to a participant) as extra recipients of a notice from the dashboard.
4. The notice message is written in a markdown editor (toolbar, live preview) with image upload. Markdown renders in the portal and in the email.
5. Each notice has an **email recipient rule**, chosen in the dashboard:
   - **A. Fallback only (default):** email only audience members who have an address and **no** push subscription.
   - **B. Everyone with an email:** email every audience member who has an address, even if they also get a push.
   - Plus an **Off** choice (push/portal only, as today).

## Non-Goals
- SMS, third-party push providers, delivery/bounce tracking, unsubscribe management, scheduled sends.
- Making the registration email field required.
- Per-device push-failure tracking (rule "email only when push fails").

## Anti-Goals
- No participant gets the same notice twice under rule A.
- Participant emails must never be readable by anonymous or public clients.
- Uploaded images and markdown must not allow script injection in the portal or in email.

## Constraints
- Runs on Node and Cloudflare Workers (`@vinext/cloudflare`): only runtime-portable libraries.
- Reuse `lib/email/smtp.ts` (`isSmtpConfigured`, `sendSmtpEmail`). If SMTP is not configured, the notice is still saved and pushed; the UI says email was skipped and why.
- Existing audience selection (`all` / `selected`) stays and applies to email too.

## Approaches considered
- **Recipient rule:** A (fallback only), B (everyone), C (only on push failure). You chose A and B as a dashboard setting. C was rejected: needs delivery tracking for little gain.
- **Editor:** a library editor (e.g. `@uiw/react-md-editor`) vs a small custom editor (textarea, toolbar, preview tab). Chosen: custom, to avoid a heavy dependency (my call).
- **Image storage:** Supabase Storage public bucket vs embedding base64. Chosen: Supabase Storage (base64 bloats the database and breaks in email clients).

## Design
**Data**
- **Correction found during planning:** `players` has no email column. Registration emails sit only in `tournament_registrations.email` (publicly readable via the "Registrations viewable by everyone" policy) and in the `tournaments.settings.pendingRegistrations` fallback, and approval does not copy them to the player. So: a new admin-only table `participant_contacts` (`tournament_id`, `registration_id`, `player_id`, `email`) holds participant emails. Registration writes the email there instead of the public table and the settings fallback; approval links it to the new player; existing registration emails are backfilled and cleared from the public table. Team captain emails are out of scope. `phone` stays publicly readable (pre-existing, flagged separately).
- `tournament_notices`: add `email_rule text` (`off|fallback|all`) and `email_sent_count int`. Body limit raised from 2000 to 10000 characters.
- New migration creates a public-read `notice-images` Storage bucket; only tournament admins may write (path prefix `tournament_id/`). Allow png/jpeg/webp/gif, max 5 MB.

**Server (`lib/actions/notifications.ts`, new `lib/email/notice.ts`)**
- `sendTournamentNoticeAction` accepts `emailRule` and `extraEmails[]` (validated, deduplicated, max 50). After the push loop it computes recipients: audience players with email, filtered by the rule (A removes players with any `push_subscriptions` row), plus extra emails. Each player's email includes their private portal link; extra recipients get the notice without a link.
- Sends are sequential or small-batch, per-recipient failures collected; result returns `emailSent`, `emailFailed`, `emailSkippedNoAddress`.
- `emailPlayerPortalLinksAction(tournamentId, playerIds)`: admin-only; skips players with no email; returns counts.
- Markdown to HTML via `marked` + `sanitize-html` (allow only safe tags; images restricted to the notice-image bucket host); plain-text alternative included.

**UI**
- Registration (`RegisterClient`): relabel the field "Email (optional): get your private link and updates by email".
- Notices page: markdown editor with toolbar, preview tab, image upload button (inserts `![](url)`); email rule selector (Off / Fallback only / Everyone with an email) showing live counts ("12 will be emailed, 5 have no email"); "Additional email addresses" box.
- Player list: "Email private link" per row and a bulk action; rows without an email are disabled.
- Portal and notice history render markdown with the same sanitizer.

**Dependencies to add:** `marked`, `sanitize-html` (and a markdown renderer for client preview, or reuse `marked`).

## Left to the builder
Exact toolbar buttons and styling; email template layout; batching/concurrency for sends; test layout (recipient-rule unit tests, sanitizer tests, action tests following `tests/features/notifications.test.ts`).

## My calls (please check)
- Registration email stays optional; no automatic email at registration. Link emails are manual or bulk.
- Default rule is A (fallback only).
- Custom-address recipients are capped at 50 per notice.
- Markdown editor is custom, not a library.

## Deployment note
Apply `supabase/migrations/20261210000000_notice_email.sql` and deploy the matching app code together. New code without the migration breaks notice sending (unknown `email_rule` column), drops registration emails, and fails image uploads. Old code with the migration writes emails back to the public registrations table. The migration also strips emails already sitting in `tournaments.settings.pendingRegistrations`.


## Mail relay (added later)

Cloudflare Workers cannot open outbound SMTP ports, so `lib/email/smtp.ts` can instead post each
email to the `email-backend/` service (Node, deployed on Dokploy), which performs the SMTP
delivery. Requests are authenticated with a shared secret plus an HMAC signature and a replay
window; see `email-backend/README.md`. Direct SMTP remains as the fallback when `EMAIL_API_URL`
and `EMAIL_API_SECRET` are not set.
