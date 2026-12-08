# Custom Notifications & Android/iOS Private-Link Push System Design

**Date:** 2026-12-08
**Status:** Approved

## Intent
Allow tournament organizers to send custom notifications to all participants, give each player a private URL (`/t/[slug]/my/[token]`) where they can subscribe on Android and iOS, and automatically notify subscribed players on every new round matchup and organizer notice.

## Goals & Non-Goals
- **Goals:**
  - Per-player private portal URL (`/t/[slug]/my/[token]`) with current/past matchups, score, and live notices.
  - PWA Web Push (`public/manifest.webmanifest`, `public/sw.js`, pure Web Crypto VAPID sender) supporting Android browsers and iOS 16.4+ Home Screen PWAs.
  - Custom organizer notices UI (`/t/[slug]/manage/notices`) that persists notices and pushes them to all subscribed participants.
  - Automatic personalized matchup/bye push notifications when rounds are generated (`startTournamentAction`, `generateNextRoundAction`, `generateRoundManualAction`).
- **Non-Goals:**
  - Third-party push providers (FCM/OneSignal) or native app wrappers.
  - SMS notifications (email delivery was added later; see `2026-12-09-sending-mail-design.md`).

## Architecture & Key Decisions
1. **Database (`supabase/migrations/20261208000000_notifications.sql`)**:
   - `players.portal_token text unique` (auto-generated on player creation/import and backfilled on demand).
   - `tournament_notices` (`id`, `tournament_id`, `title`, `body`, `created_by`, `created_at`).
   - `push_subscriptions` (`id`, `tournament_id`, `player_id`, `endpoint`, `p256dh`, `auth`, `user_agent`, `created_at`, unique `(player_id, endpoint)`).
2. **Cross-Runtime Web Push (`lib/notifications/web-push.ts`)**:
   - Uses Web Crypto API (`crypto.subtle`) for VAPID `ES256` JWT signing and `ECDH` P-256 + `HKDF` + `AES-128-GCM` (`aes128gcm`) payload encryption so it runs identically in Node.js and Cloudflare Workers (`@vinext/cloudflare`).
   - Configured via `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`. If VAPID keys are not configured, notices are still saved and displayed in the portal while push delivery is skipped gracefully.
3. **Private Player Portal (`/t/[slug]/my/[token]`)**:
   - Mobile-first view of the player's matchups, score, and organizer notices, plus an **Enable Notifications** control with iOS "Add to Home Screen" guidance when opened in iOS Safari outside standalone mode.
4. **Organizer Controls**:
   - **Notices** tab (`/t/[slug]/manage/notices`) to compose/send custom notifications and view history + subscriber count.
   - **Copy private link** action on each player row in `PlayerList`.
