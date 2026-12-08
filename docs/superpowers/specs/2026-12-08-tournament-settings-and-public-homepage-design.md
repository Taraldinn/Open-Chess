# Tournament Settings & Public Homepage Design

**Date:** 2026-12-08
**Status:** Approved

## Intent
Add a dedicated Tournament Settings page (`/t/[slug]/manage/settings`) so tournament owners and co-arbiters can edit tournament configuration after creation, and add an option to enable and customize a public homepage for any tournament at `/t/[slug]`.

## Goals & Non-Goals
- **Goals:**
  - Expose a **Settings** tab in `TournamentManageHeader` and a `/t/[slug]/manage/settings` page.
  - Allow editing general details, visibility, format/rounds/scoring (with mid-tournament safety locks), tie-breaks, and registration/check-in settings.
  - Provide a **Public Homepage** toggle and optional homepage content (announcement, schedule, prizes/rules, organizer contact) stored in `settings.publicHomepage`, rendered on `/t/[slug]`.
  - Gate `/t/[slug]` when the public homepage is disabled or visibility is `private` (unless viewed by a tournament admin).
- **Non-Goals:**
  - No separate marketing/landing page route outside `/t/[slug]`.
  - No destructive reset of existing rounds/pairings when rounds are already underway.

## Approaches Considered
- **Settings Tab + Page (`/t/[slug]/manage/settings`)** *(Chosen)*: Matches the existing tab-based management UI (`Players`/`Teams`, `Rounds & results`, `Arbiters`), and `TournamentManageHeader` already checks `/manage/settings` in `getActiveTab()`.
- **Header Modal**: Rejected because all tournament configuration fields plus public homepage options would be cramped in a modal and inconsistent with the rest of the manage section.

## Architecture & Key Decisions
1. **Validation (`lib/validations/tournament.ts`)**:
   - Add `publicHomepageSchema` (`enabled`, `headline`, `announcement`, `schedule`, `prizes`, `contact`) and `updateTournamentSchema`.
2. **Server Action (`lib/actions/tournaments.ts`)**:
   - Add `updateTournamentAction(tournamentId, input)` guarded by `assertTournamentAdmin`.
   - Enforce mid-tournament locks server-side when `current_round > 0`: `format`, `firstRound`, `winPoints`, `drawPoints`, `byePoints`, and `accelerated` cannot be changed, and `totalRounds` must be `>= current_round`.
   - Merge `settings` with existing `tournament.settings` so `registrationToken`, `arbiterInviteToken`, `coArbiters`, `checkedInPlayerIds`, and `roundPairingMethods` are preserved.
   - Revalidate `/t/${slug}`, `/t/${slug}/manage/settings`, and `/dashboard`.
3. **Settings UI (`app/(dashboard)/t/[slug]/manage/settings/page.tsx` + `SettingsManagementClient.tsx`)**:
   - Server page verifies admin access with `verifyUserIsTournamentAdmin(slug)` and loads tournament via `getTournamentBySlugAction(slug)`.
   - Client form organized into clear sections: General & Visibility, Format & Scoring (with lock indicator when `current_round > 0`), Tie-breaks & Registration, and Public Homepage (enable toggle, shareable `/t/[slug]` link copy, and optional homepage fields).
4. **Public Homepage Rendering (`app/t/[slug]/page.tsx` & `PublicPageClient.tsx`)**:
   - Determine whether public homepage is enabled (`settings.publicHomepage?.enabled ?? (tournament.visibility !== 'private')`).
   - If disabled (or `visibility === 'private'`) and the viewer is not a tournament admin, render a clean "Public homepage not enabled" state instead of tournament data.
   - When enabled, render configured homepage details (announcement, schedule, prizes/rules, contact) inside the existing `/t/[slug]` Overview/Info view.
