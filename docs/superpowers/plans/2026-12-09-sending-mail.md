# Sending Mail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let organizers email notices (as a fallback to push, or to everyone) and private portal links to participants and custom addresses, with a markdown + image editor for notice messages.

**Architecture:** Participant emails move into a new admin-only `participant_contacts` table. A pure `resolveEmailRecipients` function applies the recipient rule (off / fallback / all); `sendTournamentNoticeAction` calls it after the push loop and sends via `sendSmtpEmail`. Markdown is rendered through one sanitizing function used for portal, history, and email. Images upload to a Supabase Storage bucket.

**Tech Stack:** Next.js (vinext on Cloudflare Workers), Supabase (Postgres, RLS, Storage), nodemailer, zod, vitest; new deps `marked`, `sanitize-html`.

**Spec:** `docs/superpowers/specs/2026-12-09-sending-mail-design.md`

## Global Constraints

- Runs on Node and Cloudflare Workers: only runtime-portable libraries.
- Reuse `lib/email/smtp.ts` (`isSmtpConfigured`, `sendSmtpEmail`); SMTP only, no Resend in this feature.
- Recipient rule values are exactly `'off' | 'fallback' | 'all'`; default `'fallback'`.
- Custom addresses: max 50 per notice; they are emailed whenever supplied, regardless of rule (rule governs participants only).
- Notice body max 10000 characters (was 2000); title unchanged (2-120).
- Images: png, jpeg, webp, gif only; max 5 MB; bucket `notice-images`, path `<tournament_id>/<uuid>.<ext>`.
- Participant emails must never be readable by anon; registration email stays optional.
- Follow the AGENTS.md rule: read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (server actions, forms).
- Tests: `npm test` (vitest); mock style follows `tests/features/notifications.test.ts` (hoisted mocks for `@/lib/supabase/server`, `@/lib/actions/authGuards`, `next/cache`).

## Review Focus

- Two players sharing one email (siblings): each gets their own link email (counted twice), not collapsed.
- Extra address equal to a participant's address in different case: sent once, as the participant (with link).
- SMTP not configured: notice is still saved and pushed; result reports email skipped; no throw.
- One recipient fails mid-send: the rest are still sent; failures are returned; `email_sent_count` equals successes.
- Markdown XSS: `<script>`, `javascript:` links, `onerror` attributes, and images from other hosts are stripped.
- Targeted notice (`recipientMode: 'selected'`) emails only the selected players, not everyone with an address.

## File Structure

- Create `supabase/migrations/20261210000000_notice_email.sql`: contacts table, notice columns, storage bucket.
- Create `lib/markdown/render.ts`: `renderMarkdownToHtml`, `markdownToPlainText`.
- Create `lib/email/recipients.ts`: pure recipient resolution.
- Create `lib/email/notice.ts`: email builders and batch sender.
- Create `lib/utils/origin.ts`: `getRequestOrigin()` moved out of `lib/actions/arbiters.ts`.
- Create `lib/actions/noticeImages.ts`: `uploadNoticeImageAction`.
- Create `components/notices/MarkdownEditor.tsx`, `components/notices/MarkdownContent.tsx`, `lib/markdown/format.ts`.
- Modify `lib/actions/registrations.ts`, `lib/actions/notifications.ts`, `lib/validations/notifications.ts`, `types/database.ts`, `NoticesManagementClient.tsx`, notices `page.tsx`, `PlayerPortalClient.tsx`, `PlayerList.tsx`, players `page.tsx`, `RegisterClient.tsx`, `.env.example`, Dec 8 spec.

---

### Task 1: Migration and types

**Files:**
- Create: `supabase/migrations/20261210000000_notice_email.sql`
- Modify: `types/database.ts`

**Interfaces:**
- Produces: table `participant_contacts(id uuid pk, tournament_id uuid fk, registration_id uuid null, player_id uuid null unique, email text not null, created_at)`; columns `tournament_notices.email_rule text not null default 'off'` and `email_sent_count int not null default 0`; public bucket `notice-images`.

- [ ] **Step 1: Write the migration.** `participant_contacts` with RLS: insert for anyone (`with check (true)`, like registrations), select/update/delete only `is_tournament_admin(tournament_id)`. Add the two notice columns (check constraint on `email_rule`). Create the bucket (public) and `storage.objects` policies: insert/delete only when `is_tournament_admin(((storage.foldername(name))[1])::uuid)` and `bucket_id = 'notice-images'`. Backfill: copy non-empty `tournament_registrations.email` into `participant_contacts` (set `registration_id`; set `player_id` when exactly one player in that tournament has the same name), then `update tournament_registrations set email = null`.
- [ ] **Step 2: Update `types/database.ts`** with the new table and the two `tournament_notices` fields (Row/Insert/Update).
- [ ] **Step 3: Verify.** Run `npx tsc --noEmit`; expected: no new errors. Apply the migration to a dev Supabase project and confirm, as anon, `select * from participant_contacts` returns zero rows. If no dev project is available, report the migration as unapplied.
- [ ] **Step 4: Commit** `feat(db): participant contacts, notice email columns, notice-images bucket`.

### Task 2: Private email capture at registration

**Files:**
- Modify: `lib/actions/registrations.ts` (`submitRegistrationAction`, `getTournamentRegistrationsAction`, `acceptRegistrationAction`), `app/t/[slug]/register/RegisterClient.tsx`
- Test: `tests/features/registrationEmail.test.ts`

**Interfaces:**
- Consumes: `participant_contacts` (Task 1).
- Produces: after submit, the email exists only in `participant_contacts` keyed by `registration_id`; after accept, that row's `player_id` is the new player's id; `getTournamentRegistrationsAction` returns each registration with `email` merged from contacts (admin-only).

- [ ] **Step 1: Write failing tests:** `submit stores email in participant_contacts and not in registration row or settings fallback`; `submit without email creates no contact row`; `accept links contact to new player id`; `getTournamentRegistrationsAction returns email from contacts`.
- [ ] **Step 2: Run** `npx vitest run tests/features/registrationEmail.test.ts`; expect FAIL.
- [ ] **Step 3: Implement.** In submit, set `email: null` in `registrationData` and in the settings fallback entry; after a successful table insert with a non-empty email, insert one `participant_contacts` row (no `.select()`, since anon cannot read it). In accept, after the player insert, update `participant_contacts` setting `player_id` where `registration_id` matches. In the admin getter, left-join contacts by `registration_id`. Relabel the field in `RegisterClient.tsx` to "Email (optional): get your private link and updates by email". Check whether `acceptAllRegistrationsAction` reuses accept; if it has its own player insert, apply the same link step there.
- [ ] **Step 4: Run tests; expect PASS.**
- [ ] **Step 5: Commit** `feat(registration): store participant email privately`.

### Task 3: Sanitizing markdown renderer

**Files:**
- Create: `lib/markdown/render.ts`
- Test: `tests/markdown/render.test.ts`
- Modify: `package.json` (via `npm install marked sanitize-html` and `npm install -D @types/sanitize-html`)

**Interfaces:**
- Produces: `renderMarkdownToHtml(markdown: string, options?: { allowedImageHosts?: string[] }): string`; `markdownToPlainText(markdown: string): string`.

- [ ] **Step 1: Write failing tests** (exact assertions): output of `'<script>alert(1)</script>hi'` contains no `<script`; `'[x](javascript:alert(1))'` has no `javascript:`; `'![a](https://evil.test/a.png)'` with `allowedImageHosts: ['cdn.test']` has no `<img`; the same with `https://cdn.test/a.png` keeps the `<img`; `'<img src=x onerror=alert(1)>'` has no `onerror`; links get `rel="noopener noreferrer"` and `target="_blank"`; `'**b**'` renders `<strong>b</strong>`; plain text of `'**b** [l](https://a.test)'` is `'b l (https://a.test)'`.
- [ ] **Step 2: Run; expect FAIL** (module missing).
- [ ] **Step 3: Install deps and implement** with `marked` (sync, GFM, no raw HTML passthrough relied upon) piped through `sanitize-html` with an allowlist: p, br, strong, em, ul, ol, li, a, img, h1-h4, blockquote, code, pre, hr; schemes http/https/mailto; img `src` filtered to `allowedImageHosts` when given.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** `feat(markdown): sanitizing renderer`.

### Task 4: Recipient resolution and email builders

**Files:**
- Create: `lib/email/recipients.ts`, `lib/email/notice.ts`
- Test: `tests/email/recipients.test.ts`, `tests/email/notice.test.ts`

**Interfaces:**
- Produces:
  - `type EmailRule = 'off' | 'fallback' | 'all'`
  - `resolveEmailRecipients(input: { rule: EmailRule; audiencePlayerIds: string[] | null; players: { id: string; name: string }[]; emailByPlayerId: Record<string, string>; subscribedPlayerIds: Set<string>; extraEmails: string[] }): { recipients: { email: string; playerId: string | null }[]; skippedNoEmail: number }`
  - `buildNoticeEmail(p: { tournamentName: string; title: string; bodyMarkdown: string; portalUrl: string | null; imageHosts?: string[] }): { subject: string; html: string; text: string }`
  - `buildPortalLinkEmail(p: { tournamentName: string; playerName: string; portalUrl: string }): { subject: string; html: string; text: string }`
  - `sendEmailBatch(items: { to: string; subject: string; html: string; text?: string }[], opts?: { concurrency?: number }): Promise<{ sent: number; failed: { to: string; error: string }[] }>` (default concurrency 5; uses `sendSmtpEmail`; never throws on per-item failure)

- [ ] **Step 1: Write failing tests** for `resolveEmailRecipients`: `fallback excludes players with a push subscription`; `all includes subscribed players`; `off returns only extra emails`; `selected audience limits recipients`; `players without email are counted in skippedNoEmail`; `two players sharing an email yield two recipients`; `extra email equal to a participant email (different case) is dropped, participant kept`; `extras are deduplicated case-insensitively`. For builders: `title and tournament name are HTML-escaped`; `portal link appears in html and text when portalUrl set, absent when null`. For `sendEmailBatch` (mock `@/lib/email/smtp`): `continues after one failure and reports it`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** per signatures. `skippedNoEmail` counts audience players lacking an email when rule is not `off`. Builders use `renderMarkdownToHtml`/`markdownToPlainText` from Task 3.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** `feat(email): recipient rules and email builders`.

### Task 5: Send notices by email

**Files:**
- Modify: `lib/validations/notifications.ts`, `lib/actions/notifications.ts` (`sendTournamentNoticeAction`)
- Create: `getNoticeAudienceInfoAction` in `lib/actions/notifications.ts`
- Test: `tests/features/noticeEmail.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4.
- Produces: `SendNoticeInput` gains `emailRule?: EmailRule` (default `'fallback'`) and `extraEmails?: string[]` (valid emails, max 50); body max 10000. `sendTournamentNoticeAction` result gains `emailSent: number`, `emailFailed: { to: string; error: string }[]`, `emailSkippedNoAddress: number`, `emailConfigured: boolean`. `getNoticeAudienceInfoAction(tournamentId: string): Promise<{ players: { id: string; hasEmail: boolean; hasPush: boolean }[]; smtpConfigured: boolean }>` (admin only).

- [ ] **Step 1: Write failing tests** (mock smtp module and supabase): schema rejects 51 extra emails and an invalid address; `fallback sends email only to players without push subscription`; `all sends to every audience player with an email`; `off sends only to extra emails`; `selected audience emails only selected players`; `no SMTP configured saves notice, returns emailConfigured false and emailSent 0`; `one failing recipient does not stop others and email_sent_count equals successes`; `getNoticeAudienceInfoAction rejects non-admin`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** After the existing push block (leave push behavior untouched, but fetch `push_subscriptions` player ids even when VAPID is unset so rule fallback sees them), load contacts for the tournament, resolve recipients, ensure each emailed player has a portal token (reuse `ensurePlayerPortalTokenAction` logic for missing ones), build per-recipient emails with `${origin}/t/${slug}/my/${token}` via `getRequestOrigin()` (Task 6 creates it; if building this task first, create `lib/utils/origin.ts` here and Task 6 reuses it), send with `sendEmailBatch`, then update the notice's `email_rule` and `email_sent_count`. Persist `email_rule` in the initial insert. Image host allowlist comes from the Supabase URL host.
- [ ] **Step 4: Run all tests** (`npm test`); expect PASS, including existing notifications tests.
- [ ] **Step 5: Commit** `feat(notices): email delivery with recipient rules`.

### Task 6: Email private portal links

**Files:**
- Create: `lib/utils/origin.ts` (`getRequestOrigin(): Promise<string>`, moved from `resolveOriginFromRequest` in `lib/actions/arbiters.ts`, which then imports it)
- Modify: `lib/actions/notifications.ts`
- Test: `tests/features/portalLinkEmail.test.ts`

**Interfaces:**
- Produces: `emailPlayerPortalLinksAction(tournamentId: string, playerIds: string[]): Promise<{ sent: number; failed: { to: string; error: string }[]; skippedNoEmail: number; smtpConfigured: boolean }>` (admin only); `getPlayerEmailIdsAction(tournamentId: string): Promise<string[]>` (ids of players with an email, admin only).

- [ ] **Step 1: Write failing tests:** `sends one email per player with correct portal URL`; `skips players with no email and counts them`; `rejects player ids from another tournament`; `returns smtpConfigured false and sends nothing when SMTP unset`; `rejects non-admin`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** both actions; create missing tokens before sending.
- [ ] **Step 4: Run tests; expect PASS** (and existing arbiter tests still pass).
- [ ] **Step 5: Commit** `feat(players): email private portal links`.

### Task 7: Notice image upload

**Files:**
- Create: `lib/actions/noticeImages.ts`
- Test: `tests/features/noticeImages.test.ts`

**Interfaces:**
- Produces: `uploadNoticeImageAction(tournamentId: string, formData: FormData): Promise<{ url: string }>`; reads the file from field `file`.

- [ ] **Step 1: Write failing tests:** `rejects svg`; `rejects files over 5 MB`; `rejects non-admin`; `uploads png to <tournamentId>/<uuid>.png and returns the public URL`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** with `assertTournamentAdmin`, type/size checks, `supabase.storage.from('notice-images').upload`, `getPublicUrl`.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** `feat(notices): image upload action`.

### Task 8: Markdown editor and content components

**Files:**
- Create: `lib/markdown/format.ts`, `components/notices/MarkdownEditor.tsx`, `components/notices/MarkdownContent.tsx`
- Test: `tests/markdown/format.test.ts`

**Interfaces:**
- Produces: `applyMarkdownFormat(text: string, selStart: number, selEnd: number, kind: 'bold' | 'italic' | 'link' | 'bullet' | 'heading'): { text: string; selStart: number; selEnd: number }`; `<MarkdownEditor value onChange onUploadImage={(file: File) => Promise<string>} maxLength disabled />` (Write / Preview tabs, toolbar, image button inserting `![](url)`); `<MarkdownContent markdown className />` (renders sanitized HTML).

- [ ] **Step 1: Write failing tests:** `bold wraps selection with **`; `bold with empty selection inserts ** ** and places cursor between`; `bullet prefixes each selected line with "- "`; `link wraps selection as [text](url) and selects url`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** helper and both components, using existing `ui` primitives (`Tabs`, `Button`, `Textarea`). Show an upload-in-progress state and surface upload errors via `notify`.
- [ ] **Step 4: Run tests; expect PASS.** Run `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(notices): markdown editor and renderer components`.

### Task 9: Notices dashboard and portal rendering

**Files:**
- Modify: `app/(dashboard)/t/[slug]/manage/notices/NoticesManagementClient.tsx`, `.../notices/page.tsx`, `app/t/[slug]/my/[token]/PlayerPortalClient.tsx`

**Interfaces:**
- Consumes: Tasks 4, 5, 7, 8 (`getNoticeAudienceInfoAction`, `resolveEmailRecipients`, `MarkdownEditor`, `MarkdownContent`, `uploadNoticeImageAction`).

- [ ] **Step 1: Implement UI.** Replace the message `Textarea` with `MarkdownEditor` (maxLength 10000, upload via `uploadNoticeImageAction`). Add an email rule selector (Off / Fallback only / Everyone with an email, default Fallback) with live counts computed client-side from audience info ("12 will be emailed, 5 have no email"). Add an "Additional email addresses" textarea (comma/newline separated, max 50, inline validation). Disable email controls with an explanatory line when `smtpConfigured` is false. Show send results in the toast (emailed N, failed M). Render history bodies and portal notice bodies with `MarkdownContent`. Page passes audience info from `getNoticeAudienceInfoAction`.
- [ ] **Step 2: Verify.** `npx tsc --noEmit` and `npm run lint` clean; start the dev server with `preview_start` (see `.claude/launch.json`), open the notices page, and check: editor toolbar and preview work, counts change when the rule changes, a sent notice renders markdown in history. If auth or Supabase blocks the page locally, say so and report this task as typechecked only.
- [ ] **Step 3: Commit** `feat(notices): markdown editor, email rule and custom recipients UI`.

### Task 10: Email-link actions in the player list

**Files:**
- Modify: `components/players/PlayerList.tsx`, `app/(dashboard)/t/[slug]/manage/players/page.tsx`

**Interfaces:**
- Consumes: Task 6 (`emailPlayerPortalLinksAction`, `getPlayerEmailIdsAction`).

- [ ] **Step 1: Implement.** Page loads `getPlayerEmailIdsAction` and passes `playerIdsWithEmail: string[]` to `PlayerList`. Add an "Email private link" button beside the existing "Copy private link" (disabled with tooltip "No email on file" when absent), and a bulk "Email links to all with an email" action with a confirm step showing the count. Toast shows sent / skipped / failed.
- [ ] **Step 2: Verify** as in Task 9 (typecheck, lint, preview click-through where possible).
- [ ] **Step 3: Commit** `feat(players): email private link actions`.

### Task 11: Docs and config

**Files:**
- Modify: `docs/superpowers/specs/2026-12-08-notifications-and-private-portal-design.md`, `.env.example`

- [ ] **Step 1:** In the Dec 8 spec, replace the "SMS or email notifications" non-goal with "SMS notifications" and add a line pointing to the Dec 9 design. In `.env.example`, update the SMTP comment to mention notices and private-link emails.
- [ ] **Step 2: Run `npm test` and `npm run lint`; expect all pass.**
- [ ] **Step 3: Commit** `docs: note email delivery in notifications spec`.
