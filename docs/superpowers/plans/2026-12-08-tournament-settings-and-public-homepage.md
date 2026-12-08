# Tournament Settings & Public Homepage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/t/[slug]/manage/settings` page to edit tournament configuration and a Public Homepage option to enable and customize `/t/[slug]` for any tournament.

**Architecture:** Extract pure validation and update-payload logic into `lib/validations/tournament.ts` and `lib/tournament-settings.ts` so mid-tournament safety locks and settings merging are unit-tested with Vitest. Wire `updateTournamentAction` in `lib/actions/tournaments.ts` (guarded by `assertTournamentAdmin`), add the Settings tab and page under `app/(dashboard)/t/[slug]/manage/settings`, and gate/render the public homepage fields in `app/t/[slug]/page.tsx` and `PublicPageClient.tsx`.

**Tech Stack:** Next.js App Router, TypeScript, Zod, Supabase, Tailwind CSS, shadcn/ui, Lucide icons, Vitest.

**Spec:** [2026-12-08-tournament-settings-and-public-homepage-design.md](file:///home/aldin/Documents/Open-Chess/docs/superpowers/specs/2026-12-08-tournament-settings-and-public-homepage-design.md)

## Global Constraints
- No separate marketing/landing page route outside `/t/[slug]`.
- Preserve existing `settings` keys (`registrationToken`, `arbiterInviteToken`, `coArbiters`, `checkedInPlayerIds`, `roundPairingMethods`, `pendingRegistrations`, `pendingResultReports`) on every settings update.
- Enforce mid-tournament locks when `current_round > 0`: `format`, `firstRound`, `winPoints`, `drawPoints`, `byePoints`, and `accelerated` cannot change, and `totalRounds >= current_round`.
- Only tournament owners or co-arbiters (`assertTournamentAdmin` / `verifyUserIsTournamentAdmin`) can view `/manage/settings` or update tournament settings.

## Review Focus
- Changing `totalRounds` below `current_round` when rounds have already started must be rejected on both client and server.
- Saving settings must not wipe `coArbiters`, `checkedInPlayerIds`, `registrationToken`, or `arbiterInviteToken`.
- Setting `visibility: 'private'` or `publicHomepage.enabled: false` must hide tournament data at `/t/[slug]` from unauthenticated/non-admin visitors while still allowing admins to preview with a notice.
- Existing tournaments without `settings.publicHomepage` must default to enabled when `visibility !== 'private'`.
- Empty optional homepage fields (`headline`, `announcement`, `schedule`, `prizes`, `contact`) must not render empty cards or sections on `/t/[slug]`.

---

### Task 1: Types, Validation Schema & Pure Settings Helper

**Files:**
- Modify: `types/database.ts:78-97`
- Modify: `lib/validations/tournament.ts:1-59`
- Create: `lib/tournament-settings.ts`
- Test: `tests/features/tournament-settings.test.ts`

**Interfaces:**
- Produces:
  - `PublicHomepageConfig` in `types/database.ts`
  - `publicHomepageSchema`, `updateTournamentSchema`, `UpdateTournamentInput` in `lib/validations/tournament.ts`
  - `buildTournamentUpdatePayload(existing: ExistingTournamentState, input: UpdateTournamentInput)` and `isPublicHomepageEnabled(tournament: { visibility?: string; settings?: TournamentSettings | null }): boolean` in `lib/tournament-settings.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/features/tournament-settings.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { updateTournamentSchema } from '@/lib/validations/tournament';
import { buildTournamentUpdatePayload, isPublicHomepageEnabled } from '@/lib/tournament-settings';

const baseExisting = {
  format: 'swiss' as const,
  total_rounds: 5,
  current_round: 0,
  visibility: 'public' as const,
  settings: {
    winPoints: 1,
    drawPoints: 0.5,
    byePoints: 1,
    firstRound: 'random' as const,
    tieBreaks: ['buchholz', 'sonneborn_berger'] as any,
    allowLateEntry: true,
    accelerated: false,
    registrationToken: 'reg_keep',
    arbiterInviteToken: 'arb_keep',
    coArbiters: [{ email: 'co@example.com', status: 'active' }],
    checkedInPlayerIds: ['p1'],
    roundPairingMethods: { '1': 'swiss' },
  },
};

const baseInput = {
  name: 'Updated Open',
  description: 'Autumn open',
  format: 'swiss' as const,
  visibility: 'public' as const,
  totalRounds: 5,
  timeControl: '15+10',
  venue: 'Main Hall',
  startDate: '2026-12-10T10:00:00.000Z',
  settings: {
    winPoints: 1,
    drawPoints: 0.5,
    byePoints: 1,
    firstRound: 'random' as const,
    tieBreaks: ['buchholz', 'sonneborn_berger'] as any,
    allowLateEntry: true,
    accelerated: false,
    registrationOpen: true,
    requireCheckIn: false,
    allowSelfCheckIn: true,
    publicHomepage: {
      enabled: true,
      headline: 'Welcome Players',
      announcement: 'Round 1 starts at 10am',
      schedule: '10:00 Round 1',
      prizes: '1st: $500',
      contact: 'arbiter@example.com',
    },
  },
};

describe('updateTournamentSchema', () => {
  it('accepts valid update payload with publicHomepage', () => {
    const parsed = updateTournamentSchema.parse(baseInput);
    expect(parsed.name).toBe('Updated Open');
    expect(parsed.settings.publicHomepage?.enabled).toBe(true);
  });

  it('rejects empty name', () => {
    expect(() => updateTournamentSchema.parse({ ...baseInput, name: 'A' })).toThrow();
  });
});

describe('buildTournamentUpdatePayload', () => {
  it('preserves internal settings keys when merging', () => {
    const payload = buildTournamentUpdatePayload(baseExisting, baseInput);
    expect(payload.settings.registrationToken).toBe('reg_keep');
    expect(payload.settings.arbiterInviteToken).toBe('arb_keep');
    expect(payload.settings.coArbiters).toHaveLength(1);
    expect(payload.settings.checkedInPlayerIds).toEqual(['p1']);
    expect(payload.settings.roundPairingMethods).toEqual({ '1': 'swiss' });
    expect(payload.settings.publicHomepage?.headline).toBe('Welcome Players');
  });

  it('allows changing format and scoring before round 1', () => {
    const payload = buildTournamentUpdatePayload(baseExisting, {
      ...baseInput,
      format: 'round_robin',
      totalRounds: 7,
      settings: { ...baseInput.settings, winPoints: 3, drawPoints: 1 },
    });
    expect(payload.format).toBe('round_robin');
    expect(payload.total_rounds).toBe(7);
    expect(payload.settings.winPoints).toBe(3);
  });

  it('rejects changing format, firstRound, or scoring when current_round > 0', () => {
    const started = { ...baseExisting, current_round: 2 };
    expect(() =>
      buildTournamentUpdatePayload(started, { ...baseInput, format: 'round_robin' })
    ).toThrow(/format/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, winPoints: 3 },
      })
    ).toThrow(/scoring/i);
    expect(() =>
      buildTournamentUpdatePayload(started, {
        ...baseInput,
        settings: { ...baseInput.settings, firstRound: 'seeded' },
      })
    ).toThrow(/first round/i);
  });

  it('rejects totalRounds below current_round', () => {
    const started = { ...baseExisting, current_round: 3 };
    expect(() =>
      buildTournamentUpdatePayload(started, { ...baseInput, totalRounds: 2 })
    ).toThrow(/current round/i);
  });
});

describe('isPublicHomepageEnabled', () => {
  it('returns true by default for public/unlisted tournaments', () => {
    expect(isPublicHomepageEnabled({ visibility: 'public', settings: baseExisting.settings })).toBe(true);
    expect(isPublicHomepageEnabled({ visibility: 'unlisted', settings: baseExisting.settings })).toBe(true);
  });

  it('returns false for private visibility or explicitly disabled publicHomepage', () => {
    expect(isPublicHomepageEnabled({ visibility: 'private', settings: baseExisting.settings })).toBe(false);
    expect(
      isPublicHomepageEnabled({
        visibility: 'public',
        settings: { ...baseExisting.settings, publicHomepage: { enabled: false } },
      })
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/features/tournament-settings.test.ts`
Expected: FAIL (missing `updateTournamentSchema` and `@/lib/tournament-settings`).

- [ ] **Step 3: Implement types, schemas, and `lib/tournament-settings.ts`**

1. In `types/database.ts`, add `PublicHomepageConfig` (`enabled: boolean; headline?: string; announcement?: string; schedule?: string; prizes?: string; contact?: string;`) and `publicHomepage?: PublicHomepageConfig;` to `TournamentSettings`.
2. In `lib/validations/tournament.ts`, export `publicHomepageSchema`, `updateTournamentSchema`, and `UpdateTournamentInput`.
3. Create `lib/tournament-settings.ts` exporting `buildTournamentUpdatePayload(existing, input)` and `isPublicHomepageEnabled(tournament)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/features/tournament-settings.test.ts`
Expected: PASS (all tests in `tournament-settings.test.ts` pass).

- [ ] **Step 5: Commit**

```bash
git add types/database.ts lib/validations/tournament.ts lib/tournament-settings.ts tests/features/tournament-settings.test.ts
git commit -m "feat: add tournament update schema, types, and settings helper"
```

---

### Task 2: `updateTournamentAction` Server Action

**Files:**
- Modify: `lib/actions/tournaments.ts`

**Interfaces:**
- Consumes: `assertTournamentAdmin` from `lib/actions/authGuards.ts`, `updateTournamentSchema` / `UpdateTournamentInput` from `lib/validations/tournament.ts`, `buildTournamentUpdatePayload` from `lib/tournament-settings.ts`.
- Produces: `export async function updateTournamentAction(tournamentId: string, input: UpdateTournamentInput): Promise<{ success: true; slug: string }>`

- [ ] **Step 1: Add `updateTournamentAction` to `lib/actions/tournaments.ts`**

Implement `updateTournamentAction(tournamentId: string, input: UpdateTournamentInput)`:
- Validate `input` with `updateTournamentSchema.parse(input)`.
- Call `const { tournament } = await assertTournamentAdmin(tournamentId);` (and fetch `format, total_rounds, current_round, visibility, settings, slug` from `tournaments` by `tournamentId`).
- Build the update payload via `buildTournamentUpdatePayload(existing, validated)`.
- Update `tournaments` row `.eq('id', tournamentId)`.
- Call `revalidatePath('/t/' + existing.slug)`, `revalidatePath('/t/' + existing.slug + '/manage/settings')`, and `revalidatePath('/dashboard')`.
- Return `{ success: true, slug: existing.slug }`.

- [ ] **Step 2: Verify TypeScript compiles cleanly**

Run: `npx tsc --noEmit`
Expected: Exit code 0 with no errors.

- [ ] **Step 3: Commit**

```bash
git add lib/actions/tournaments.ts
git commit -m "feat: add updateTournamentAction server action"
```

---

### Task 3: Settings Tab & `/t/[slug]/manage/settings` Page

**Files:**
- Modify: `components/tournament/TournamentManageHeader.tsx:1-108`
- Create: `app/(dashboard)/t/[slug]/manage/settings/page.tsx`
- Create: `app/(dashboard)/t/[slug]/manage/settings/SettingsManagementClient.tsx`

**Interfaces:**
- Consumes: `verifyUserIsTournamentAdmin` (`lib/actions/authGuards.ts`), `getTournamentBySlugAction` & `updateTournamentAction` (`lib/actions/tournaments.ts`), `TournamentManageHeader` (`components/tournament/TournamentManageHeader.tsx`).
- Produces: `/t/[slug]/manage/settings` route and `Settings` tab in `TournamentManageHeader`.

- [ ] **Step 1: Add Settings tab to `TournamentManageHeader.tsx`**

Import `SettingsIcon` from `lucide-react` and add `<TabsTrigger value="settings" className="px-3 pb-2"><SettingsIcon />Settings</TabsTrigger>` after `arbiters` in `TabsList`.

- [ ] **Step 2: Create `app/(dashboard)/t/[slug]/manage/settings/page.tsx`**

Follow the exact auth & data-loading pattern from `app/(dashboard)/t/[slug]/manage/arbiters/page.tsx`:
- `verifyUserIsTournamentAdmin(slug)` -> redirect to `/t/${slug}?error=unauthorized` if false.
- `getTournamentBySlugAction(slug)` -> `notFound()` if null.
- Render `TournamentManageHeader` and `<SettingsManagementClient tournament={...} />`.

- [ ] **Step 3: Create `app/(dashboard)/t/[slug]/manage/settings/SettingsManagementClient.tsx`**

Build a clean, responsive form with 4 cards:
1. **General & Visibility**: `name`, `description`, `venue`, `timeControl`, `startDate` (`datetime-local` or ISO date input), `visibility` (`public`, `unlisted`, `private`).
2. **Format, Rounds & Scoring**: `format`, `totalRounds` (`min={Math.max(1, tournament.current_round)}`), `firstRound`, `winPoints`, `drawPoints`, `byePoints`, `accelerated` (shown for `swiss`/`team_swiss`). Disable `format`, `firstRound`, `winPoints`, `drawPoints`, `byePoints`, `accelerated` when `tournament.current_round > 0` with a clear notice explaining why.
3. **Tie-breaks & Registration**: ordered `tieBreaks` selector, `allowLateEntry`, `registrationOpen`, `requireCheckIn`, `allowSelfCheckIn`.
4. **Public Homepage**: `publicHomepage.enabled` switch, copyable public URL (`/t/${tournament.slug}`) + "Open Public Homepage" link, and optional fields: `headline`, `announcement`, `schedule`, `prizes`, `contact`.
- Submit calls `updateTournamentAction(tournament.id, payload)`, shows success/error toast via `notify`, and calls `router.refresh()`.

- [ ] **Step 4: Verify TypeScript compiles cleanly**

Run: `npx tsc --noEmit`
Expected: Exit code 0 with no errors.

- [ ] **Step 5: Commit**

```bash
git add components/tournament/TournamentManageHeader.tsx app/\(dashboard\)/t/\[slug\]/manage/settings/page.tsx app/\(dashboard\)/t/\[slug\]/manage/settings/SettingsManagementClient.tsx
git commit -m "feat: add tournament settings tab and management page"
```

---

### Task 4: Public Homepage Gating & Rendering on `/t/[slug]`

**Files:**
- Modify: `app/t/[slug]/page.tsx:1-84`
- Modify: `app/t/[slug]/PublicPageClient.tsx:1-417`

**Interfaces:**
- Consumes: `isPublicHomepageEnabled` (`lib/tournament-settings.ts`), `verifyUserIsTournamentAdmin` (`lib/actions/authGuards.ts`).

- [ ] **Step 1: Gate `/t/[slug]` in `app/t/[slug]/page.tsx`**

In `PublicTournamentPage`:
- Compute `const homepageEnabled = isPublicHomepageEnabled(tournament);`
- Check `const isAdmin = await verifyUserIsTournamentAdmin(slug);`
- If `!homepageEnabled && !isAdmin`, return a clean centered card stating that the public homepage for this tournament is not enabled (or is private), with a link back to `/`.
- Pass `isAdmin` and `homepageEnabled` props to `PublicPageClient`.

- [ ] **Step 2: Render Public Homepage details & admin preview banner in `app/t/[slug]/PublicPageClient.tsx`**

- If `!homepageEnabled && isAdmin`, render an alert banner at the top: `"Public homepage is currently disabled (or tournament is private). Only tournament admins can see this page."` with a link to `/t/${tournament.slug}/manage/settings`.
- Read `const hp = tournament.settings?.publicHomepage;`.
- If `hp?.headline`, display it cleanly in the Overview tab; if `hp?.announcement`, `hp?.schedule`, `hp?.prizes`, or `hp?.contact` are non-empty, render a dedicated card/sections in the Overview and Info tabs.

- [ ] **Step 3: Run full test suite & TypeScript check**

Run: `npx vitest run && npx tsc --noEmit`
Expected: All Vitest tests pass and `tsc --noEmit` exits with code 0.

- [ ] **Step 4: Commit**

```bash
git add app/t/\[slug\]/page.tsx app/t/\[slug\]/PublicPageClient.tsx
git commit -m "feat: support public homepage gating and custom content on /t/[slug]"
```
