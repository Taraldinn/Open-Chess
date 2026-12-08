# Notifications & Private Player Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add custom tournament-wide notices, per-player private portal links (`/t/[slug]/my/[token]`), and Android/iOS PWA Web Push notifications for every matchup and notice.

**Architecture:** Store per-player `portal_token`, `tournament_notices`, and `push_subscriptions` in Supabase; implement a pure Web Crypto VAPID + `aes128gcm` Web Push sender in `lib/notifications/web-push.ts` (Cloudflare Workers + Node compatible); wire `/api/push/subscribe`, organizer `/manage/notices`, round-generation push hooks in `lib/actions/rounds.ts`, and the mobile-first `/t/[slug]/my/[token]` portal with `public/sw.js` and `public/manifest.webmanifest`.

**Tech Stack:** Next.js App Router, TypeScript, Zod, Supabase, Web Crypto API (`crypto.subtle`), Service Worker + Web Push (`aes128gcm`), Tailwind CSS, shadcn/ui, Vitest.

**Spec:** [2026-12-08-notifications-and-private-portal-design.md](file:///home/aldin/Documents/Open-Chess/.worktrees/tournament-settings/docs/superpowers/specs/2026-12-08-notifications-and-private-portal-design.md)

## Global Constraints
- Pure Web Crypto API only in `lib/notifications/web-push.ts` (no Node-only `web-push`, `https`, or `fs` imports) so Cloudflare Workers (`@vinext/cloudflare`) builds cleanly.
- If `NEXT_PUBLIC_VAPID_PUBLIC_KEY` or `VAPID_PRIVATE_KEY` is missing, saving notices and generating rounds must still succeed without throwing.
- Push notification delivery failures or expired (`404`/`410`) subscriptions must never block round generation or notice creation.
- Private portal `/t/[slug]/my/[token]` must validate both `slug` and `portal_token` together before returning player or notice data.

## Review Focus
- Expired push endpoints (`404`/`410`) returned by push services should be pruned from `push_subscriptions` rather than retried forever.
- Round generation hooks (`startTournamentAction`, `generateNextRoundAction`, `generateRoundManualAction`) must handle bye games (`black_id === null`) without crashing.
- iOS Safari non-standalone visitors on `/t/[slug]/my/[token]` must see "Add to Home Screen" instructions instead of a broken permission prompt.
- `PlayerList` copy-link button must work even for legacy players created before `portal_token` existed (generating and persisting a token on demand).

---

### Task 1: Database Migration, Types & Validation Schemas

**Files:**
- Create: `supabase/migrations/20261208000000_notifications.sql`
- Modify: `types/database.ts`
- Create: `lib/validations/notifications.ts`
- Test: `tests/features/notifications.test.ts`

**Interfaces:**
- Produces:
  - `TournamentNoticeRow`, `PushSubscriptionRow` in `types/database.ts`
  - `sendNoticeSchema`, `SendNoticeInput`, `pushSubscriptionSchema`, `PushSubscriptionInput` in `lib/validations/notifications.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/features/notifications.test.ts` testing `sendNoticeSchema` and `pushSubscriptionSchema` (valid inputs, empty title/body rejection, invalid endpoint URL rejection).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/features/notifications.test.ts`
Expected: FAIL (`@/lib/validations/notifications` not found).

- [ ] **Step 3: Create migration, update `types/database.ts`, and create `lib/validations/notifications.ts`**

1. `supabase/migrations/20261208000000_notifications.sql`:
   - `alter table public.players add column if not exists portal_token text unique;`
   - `create table if not exists public.tournament_notices (...)` with `id`, `tournament_id`, `title`, `body`, `created_by`, `created_at`.
   - `create table if not exists public.push_subscriptions (...)` with `id`, `tournament_id`, `player_id`, `endpoint`, `p256dh`, `auth`, `user_agent`, `created_at`, `unique (player_id, endpoint)`.
   - Enable RLS and add read/insert/delete policies matching the repo's migration style.
2. `types/database.ts`: add `portal_token?: string | null` to `players`, add `TournamentNoticeRow` and `PushSubscriptionRow`, and add `tournament_notices` and `push_subscriptions` to `Database['public']['Tables']`.
3. `lib/validations/notifications.ts`: export `sendNoticeSchema` (`title` min 2 max 120, `body` min 2 max 2000), `SendNoticeInput`, `pushSubscriptionSchema`, `PushSubscriptionInput`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/features/notifications.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261208000000_notifications.sql types/database.ts lib/validations/notifications.ts tests/features/notifications.test.ts
git commit -m "feat: add notifications migration, types, and validation schemas"
```

---

### Task 2: Pure Web Crypto VAPID Push Sender & Notification Formatters

**Files:**
- Create: `lib/notifications/web-push.ts`
- Modify: `tests/features/notifications.test.ts`

**Interfaces:**
- Produces:
  - `VapidConfig`, `PushTarget`, `PushPayload`, `PushSendResult` in `lib/notifications/web-push.ts`
  - `getVapidConfig(): VapidConfig | null`
  - `sendWebPush(target: PushTarget, payload: PushPayload, vapid: VapidConfig, fetchImpl?: typeof fetch): Promise<PushSendResult>`
  - `formatMatchupNotification(params: MatchupNotificationParams): PushPayload`
  - `formatCustomNoticeNotification(params: CustomNoticeParams): PushPayload`

- [ ] **Step 1: Write failing tests in `tests/features/notifications.test.ts`**

Add tests for:
- `formatMatchupNotification` for paired game (`White` / `Black`, opponent name + rating, board number, URL `/t/${slug}/my/${portalToken}`) and bye game (`Bye`).
- `formatCustomNoticeNotification` (`title`, `body`, URL `/t/${slug}/my/${portalToken}`).
- `sendWebPush` with a generated P-256 ECDSA VAPID keypair + P-256 ECDH subscriber keypair and a mock `fetchImpl`: verifies `POST` to `endpoint`, `Authorization: vapid t=..., k=...`, `Content-Encoding: aes128gcm`, `TTL` header, non-empty `Uint8Array` body, and `410` response returning `{ ok: false, gone: true, status: 410 }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/features/notifications.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `lib/notifications/web-push.ts` using pure Web Crypto API**

Implement base64url helpers, `ES256` VAPID JWT signing (`crypto.subtle`), RFC 8291 (`aes128gcm`) payload encryption (`ECDH` + `HKDF` SHA-256 + `AES-128-GCM`), `sendWebPush`, `getVapidConfig`, `formatMatchupNotification`, and `formatCustomNoticeNotification`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/features/notifications.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/notifications/web-push.ts tests/features/notifications.test.ts
git commit -m "feat: add pure Web Crypto VAPID web-push sender and formatters"
```

---

### Task 3: PWA Manifest, Service Worker & Push Subscription API

**Files:**
- Create: `public/manifest.webmanifest`
- Create: `public/sw.js`
- Modify: `app/layout.tsx`
- Create: `app/api/push/subscribe/route.ts`

**Interfaces:**
- Consumes: `pushSubscriptionSchema` from `lib/validations/notifications.ts`.
- Produces: `/manifest.webmanifest`, `/sw.js`, `POST /api/push/subscribe`, `DELETE /api/push/subscribe`.

- [ ] **Step 1: Create `public/manifest.webmanifest` and `public/sw.js`**

1. `public/manifest.webmanifest`: valid JSON manifest with `name: "Open Chess"`, `short_name: "Open Chess"`, `display: "standalone"`, `start_url: "/"`, `background_color: "#09090b"`, `theme_color: "#09090b"`.
2. `public/sw.js`: `push` listener parsing JSON `{ title, body, url, tag }` and calling `self.registration.showNotification`, plus `notificationclick` listener opening/focusing `url`.

- [ ] **Step 2: Update `app/layout.tsx` metadata**

Add `manifest: '/manifest.webmanifest'` and `appleWebApp: { capable: true, title: 'Open Chess', statusBarStyle: 'default' }` to `metadata`.

- [ ] **Step 3: Create `app/api/push/subscribe/route.ts`**

- `POST`: parse body with `pushSubscriptionSchema`, look up player by `portal_token` (`players` table), upsert into `push_subscriptions` on `(player_id, endpoint)` with `tournament_id`, `p256dh`, `auth`, `user_agent`. Return `200 { success: true }`.
- `DELETE`: parse `{ token, endpoint }`, look up player by `portal_token`, delete matching row from `push_subscriptions`. Return `200 { success: true }`.

- [ ] **Step 4: Verify TypeScript compiles cleanly**

Run: `npx tsc --noEmit`
Expected: 0 errors in touched/new files.

- [ ] **Step 5: Commit**

```bash
git add public/manifest.webmanifest public/sw.js app/layout.tsx app/api/push/subscribe/route.ts
git commit -m "feat: add PWA manifest, service worker, and push subscription API"
```

---

### Task 4: Server Actions for Notices, Player Tokens & Matchup Push Hooks

**Files:**
- Create: `lib/actions/notifications.ts`
- Modify: `lib/actions/players.ts`
- Modify: `lib/actions/rounds.ts`
- Modify: `tests/features/notifications.test.ts`

**Interfaces:**
- Consumes: `assertTournamentAdmin`, `sendNoticeSchema`, `getVapidConfig`, `sendWebPush`, `formatMatchupNotification`, `formatCustomNoticeNotification`.
- Produces:
  - `generatePortalToken(): string`
  - `ensurePlayerPortalTokenAction(tournamentId: string, playerId: string): Promise<string>`
  - `sendTournamentNoticeAction(tournamentId: string, input: SendNoticeInput)`
  - `getTournamentNoticesAction(tournamentId: string)`
  - `getTournamentSubscriberCountAction(tournamentId: string)`
  - `notifyRoundPairings(tournamentId: string, roundNumber: number)`

- [ ] **Step 1: Create `lib/actions/notifications.ts`**

Implement `generatePortalToken`, `ensurePlayerPortalTokenAction`, `sendTournamentNoticeAction` (admin check, insert `tournament_notices`, push to all `push_subscriptions` for `tournamentId`, prune `404`/`410` endpoints, `revalidatePath`), `getTournamentNoticesAction`, `getTournamentSubscriberCountAction`, and `notifyRoundPairings` (queries round + games + players + `push_subscriptions` for `tournamentId`, sends personalized matchup/bye notifications, prunes `404`/`410` endpoints, never throws).

- [ ] **Step 2: Update `lib/actions/players.ts` and `lib/actions/rounds.ts`**

- In `lib/actions/players.ts`: set `portal_token: generatePortalToken()` when inserting single or bulk players.
- In `lib/actions/rounds.ts`: call `await notifyRoundPairings(tournamentId, roundNumber)` (in a `try/catch`) after `startTournamentAction`, `generateNextRoundAction`, and `generateRoundManualAction` insert games.

- [ ] **Step 3: Add unit test in `tests/features/notifications.test.ts` for `sendTournamentNoticeAction` & `notifyRoundPairings` (mocked Supabase + `sendWebPush`)**

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/features/notifications.test.ts && npx tsc --noEmit`
Expected: PASS and 0 errors in touched/new files.

- [ ] **Step 5: Commit**

```bash
git add lib/actions/notifications.ts lib/actions/players.ts lib/actions/rounds.ts tests/features/notifications.test.ts
git commit -m "feat: add notice server actions, player portal tokens, and matchup push hooks"
```

---

### Task 5: Notices Management Tab (`/t/[slug]/manage/notices`) & Player Private Link Copy

**Files:**
- Modify: `components/tournament/TournamentManageHeader.tsx`
- Create: `app/(dashboard)/t/[slug]/manage/notices/page.tsx`
- Create: `app/(dashboard)/t/[slug]/manage/notices/NoticesManagementClient.tsx`
- Modify: `components/players/PlayerList.tsx`

**Interfaces:**
- Consumes: `sendTournamentNoticeAction`, `getTournamentNoticesAction`, `getTournamentSubscriberCountAction`, `ensurePlayerPortalTokenAction`.

- [ ] **Step 1: Add Notices tab to `TournamentManageHeader.tsx`**

Update `getActiveTab()` for `/manage/notices` -> `'notices'` and add `<TabsTrigger value="notices" className="px-3 pb-2"><BellIcon />Notices</TabsTrigger>`.

- [ ] **Step 2: Create `app/(dashboard)/t/[slug]/manage/notices/page.tsx` and `NoticesManagementClient.tsx`**

- Server page checks `verifyUserIsTournamentAdmin(slug)`, loads tournament, notices, and subscriber count.
- Client component provides a **Send Custom Notification** form (`title`, `body`), shows active subscribed device count, and lists sent notices with timestamps.

- [ ] **Step 3: Add "Copy private link" button to `components/players/PlayerList.tsx`**

Add a button/action per player row to copy `/t/${tournamentSlug}/my/${token}` (calling `ensurePlayerPortalTokenAction` if `player.portal_token` is null).

- [ ] **Step 4: Verify TypeScript compiles cleanly**

Run: `npx tsc --noEmit`
Expected: 0 errors in touched/new files.

- [ ] **Step 5: Commit**

```bash
git add components/tournament/TournamentManageHeader.tsx app/\(dashboard\)/t/\[slug\]/manage/notices/page.tsx app/\(dashboard\)/t/\[slug\]/manage/notices/NoticesManagementClient.tsx components/players/PlayerList.tsx
git commit -m "feat: add notices management tab and player private link copy"
```

---

### Task 6: Private Player Portal (`/t/[slug]/my/[token]`) with Android & iOS Push Setup

**Files:**
- Create: `components/notifications/PushNotificationCard.tsx`
- Create: `app/t/[slug]/my/[token]/page.tsx`
- Create: `app/t/[slug]/my/[token]/PlayerPortalClient.tsx`

**Interfaces:**
- Consumes: `getVapidConfig` (public key passed as prop from server page), `getTournamentBySlugAction`, `getTournamentNoticesAction`, `/api/push/subscribe`, `/sw.js`.

- [ ] **Step 1: Create `components/notifications/PushNotificationCard.tsx`**

Client component that:
- Detects iOS (`iPhone|iPad|iPod`) and standalone mode (`window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone`).
- When `isIos && !isStandalone`, displays clear **"Tap Share → Add to Home Screen, then open from your Home Screen to enable push notifications"** instructions.
- Otherwise registers `/sw.js`, checks `pushManager.getSubscription()`, and provides **Enable Notifications** / **Disable Notifications** buttons calling `/api/push/subscribe`.
- Handles missing `vapidPublicKey` gracefully (shows live-feed-only status).

- [ ] **Step 2: Create `app/t/[slug]/my/[token]/page.tsx` and `PlayerPortalClient.tsx`**

- Server page loads tournament by `slug`, finds player matching `p.portal_token === token` (`notFound()` if missing), loads `tournament_notices`, computes player's current/past matchups and standings rank, and passes `vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null}`.
- Client component renders:
  - Player header (name, rating, score, rank)
  - `PushNotificationCard` (Android & iOS push opt-in)
  - Current/Latest Matchup highlight card (round, board, White/Black, opponent, result)
  - Tournament Notices feed
  - Full game history table + link to public tournament page (if public homepage enabled).

- [ ] **Step 3: Run full test suite & TypeScript check**

Run: `npx vitest run && npx tsc --noEmit`
Expected: All Vitest tests pass and 0 TS errors in touched/new files.

- [ ] **Step 4: Commit**

```bash
git add components/notifications/PushNotificationCard.tsx app/t/\[slug\]/my/\[token\]/page.tsx app/t/\[slug\]/my/\[token\]/PlayerPortalClient.tsx
git commit -m "feat: add private player portal with Android/iOS push notifications"
```
