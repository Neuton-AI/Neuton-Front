# Tasks: Settings Hub & Account/Shop Redesign

**Plan:** [tasks/plan.md](./plan.md)  
**Spec:** [SPEC-settings-redesign.md](../docs/SPEC-settings-redesign.md)

---

## Task 1: Add Settings icons & shared Settings UI primitives

**Description:** Add the gear icon (`IconSettings`) and monochrome row/security icons (`IconSliders`, `IconUsers`, `IconCreditCard`, `IconShield`, `IconLock`, `IconSmartphone`, `IconMonitor`, `IconCheck`) to `src/components/icons.tsx`, save the official 4-color Google "G" mark as a static SVG asset (`public/icons/google.svg`), and create the two reusable layout primitives (`SettingsSubpageHeader` and `SettingsRow`) used across `/settings` and all five sub-routes.

**Acceptance criteria:**
- [ ] `IconSettings` and row icons are exported from `src/components/icons.tsx`, `public/icons/google.svg` contains the clean 4-color Google "G" SVG, and `npm run check:tokens` passes.
- [ ] `SettingsSubpageHeader` renders a `< Settings` link to `/settings`, focusable `h1` title, optional subtitle, and optional right-side action slot.
- [ ] `SettingsRow` renders a fixed-width icon badge, title, optional summary subtitle (with optional error/accent highlight), optional unread dot, and trailing chevron, supporting both link (`to`) and button (`onClick`) variants.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/SettingsPrimitives.test.tsx`
- [ ] Tokens & types: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify `SettingsRow` aligns icons and chevrons cleanly with long truncated summaries.

**Dependencies:** None

**Files likely touched:**
- `src/components/icons.tsx`
- `public/icons/google.svg`
- `src/pages/SettingsPage/components/SettingsSubpageHeader.tsx`
- `src/pages/SettingsPage/components/SettingsRow.tsx`
- `src/pages/SettingsPage/tests/SettingsPrimitives.test.tsx`

**Estimated scope:** Medium (5 files)

---

## Task 2: Build `SwitchShopSheet` bottom sheet

**Description:** Build the bottom sheet opened from the active shop hero card's `Switch ▾` button. It displays all user memberships (highlighting the active shop with the dark surface + terracotta check), lets the user switch active shops, and exposes a `+ Create a new shop` action that toggles the existing `CreateShopForm` inside the sheet.

**Acceptance criteria:**
- [ ] Renders all `memberships` with shop name, role, and currency, marking `activeShopId` with `aria-pressed="true"` and check indicator.
- [ ] Selecting another shop calls `onSelectShop(shopId, name)` and closes the sheet; Escape key, close button, and scrim click dismiss the sheet.
- [ ] Clicking `+ Create a new shop` reveals `CreateShopForm` (moved/imported cleanly into `SettingsPage/components/CreateShopForm/`) and submits via `onCreateShop`.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/SwitchShopSheet.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Verify sheet overlays `BottomNav` cleanly (`z-50`) and matches `Settings / Switch Shop (Sheet)` in Paper.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/SettingsPage/components/SwitchShopSheet.tsx`
- `src/pages/SettingsPage/components/CreateShopForm/*` (migrated from `ProfilePage`)
- `src/pages/SettingsPage/tests/SwitchShopSheet.test.tsx`

**Estimated scope:** Medium (3–5 files)

---

## Checkpoint: After Tasks 1–2 (Foundation)
- [ ] Focused primitive & sheet tests pass
- [ ] `npm run check:tokens && npm run typecheck` pass cleanly

---

## Task 3: Build `ShopSettingsPage` (`/settings/shop`)

**Description:** Build the dedicated `/settings/shop` sub-screen matching Paper's `Settings / Shop & Pricing`. Separates **STORE IDENTITY** (`Store address`) from **PRICING & COSTING** (`Target profit margin` with `%`, `Hourly labor cost` with `<currency>/hr`, `Default delivery fee` with `<currency> flat`), preserves validation, read-only state for non-owners, `Save changes`, and isolates `Delete shop` (via `DeleteShopDialog`) in the bottom Danger Zone with no `Sign out` button.

**Acceptance criteria:**
- [ ] Uses `SettingsSubpageHeader` (`< Settings`, title `Shop & pricing`, subtitle `{Shop name} · {Currency} · {Timezone}`).
- [ ] Visually separates `STORE IDENTITY` card and `PRICING & COSTING` card with inline unit hints (`%`, currency symbol + `/hr`, currency symbol + `flat`) and persists changes via `useUpdateShop`.
- [ ] Non-owners see read-only notice and disabled inputs without `Save changes` or `Delete shop`; owners see `Delete shop` Danger Zone opening `DeleteShopDialog`, and `Sign out` is never rendered.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/ShopSettingsPage.test.tsx`
- [ ] Build succeeds: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify field validation, currency formatting, and delete confirmation dialog flow.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/SettingsPage/components/ShopSettingsPage.tsx`
- `src/pages/SettingsPage/components/ShopSettingsPage.module.ts`
- `src/pages/SettingsPage/components/DeleteShopDialog.tsx` (migrated from `ProfilePage`)
- `src/pages/SettingsPage/tests/ShopSettingsPage.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 4: Build `SecuritySettingsPage` (`/settings/security`)

**Description:** Build the dedicated `/settings/security` sub-screen matching Paper's `Settings / Sign-in & Security`. Groups `Password` (collapsed row with `Change`/`Add` toggle revealing `PasswordChangeForm`) and `Google sign-in` (rendering `/icons/google.svg`, link/unlink actions, password-required guard, `ConfirmDialog`) under `SIGN-IN METHODS`, auto-loads `ACTIVE DEVICES` on mount (removing the old accordion) with per-session `End` action, and places `Sign out of all devices` at the bottom.

**Acceptance criteria:**
- [ ] Uses `SettingsSubpageHeader` (`< Settings`, title `Sign-in & security`, subtitle `{user.email}`).
- [ ] `PasswordChangeForm` is hidden by default until `Change` / `Add` is clicked; Google link/unlink preserves all guards, error retry, and `ConfirmDialog` behavior.
- [ ] Active devices load automatically on mount, highlight `This device · Active now`, allow ending individual sessions, and expose `Sign out of all devices`.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/SecuritySettingsPage.test.tsx`
- [ ] Build succeeds: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify `?google=...` callback notices render cleanly on `/settings/security`.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/SettingsPage/components/SecuritySettingsPage.tsx`
- `src/pages/SettingsPage/components/SecuritySettingsPage.module.ts`
- `src/pages/SettingsPage/components/PasswordChangeForm.tsx` & `.module.ts` (migrated from `ProfilePage`)
- `src/pages/SettingsPage/tests/SecuritySettingsPage.test.tsx`

**Estimated scope:** Medium (5 files)

---

## Task 5: Build `PlanBillingPage`, `ShopTeamPage`, and update `ShopInvitesPage` header

**Description:** Promote `PlanUsage` to a full-page `/settings/plan` route (`PlanBillingPage`), promote `ShopTeam` to `/settings/team` (`ShopTeamPage`), and update `ShopInvitesPage` (`/settings/invites`) so all three share `SettingsSubpageHeader` (`< Settings` back link) and never render `Sign out`.

**Acceptance criteria:**
- [ ] `PlanBillingPage` wraps `PlanUsage` in `Layout` + `BottomNav` + `SettingsSubpageHeader` (`Plan & billing`), removing the old underlined `Back to shop` link from `PlanUsage`.
- [ ] `ShopTeamPage` wraps `ShopTeam` in `Layout` + `BottomNav`, redirects to `/settings` if `!canViewTeam` or no active shop, and uses `SettingsSubpageHeader` (`Team`, `< Settings`).
- [ ] `ShopInvitesPage` uses `SettingsSubpageHeader` (`Shop invitations`, `< Settings` linking to `/settings`).

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/PlanBillingPage.test.tsx src/pages/SettingsPage/tests/ShopTeam.test.tsx src/pages/ShopInvitesPage/tests/ShopInvitesPage.test.tsx`
- [ ] Build succeeds: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify Paddle checkout/upgrade/downgrade/portal actions and team invite/role/removal flows remain intact.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/SettingsPage/components/PlanBillingPage.tsx`
- `src/pages/SettingsPage/components/PlanUsage.tsx` (and billing sub-components migrated from `ProfilePage`)
- `src/pages/SettingsPage/components/ShopTeamPage.tsx`
- `src/pages/SettingsPage/components/ShopTeam/ShopTeam.tsx` (migrated from `ProfilePage`)
- `src/pages/ShopInvitesPage/ShopInvitesPage.tsx`

**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 3–5 (Sub-Screens)
- [ ] All 5 sub-screen test suites pass
- [ ] `npm run check:tokens && npm run typecheck` pass cleanly
- [ ] Every sub-screen shares `< Settings` back header and omits `Sign out`

---

## Task 6: Build `SettingsHubPage` (`/settings`)

**Description:** Build the `/settings` root hub matching Paper's `Settings / Hub`. Renders the dark editorial active-shop hero card with `Switch ▾` trigger (opening `SwitchShopSheet`), or a direct `CreateShopForm` card when the user has 0 shops; renders the active shop section (`Shop & pricing`, `Team`, `Plan & billing`) and `ACCOUNT` section (`Shop invitations`, `Sign-in & security`, conditional `Install app`) with live summaries (no `listSessions` call on the hub); and anchors `Sign out` at the bottom of the root page only.

**Acceptance criteria:**
- [ ] Active shop hero card shows shop name, `{Role} · {Currency} · {Plan} plan` (gracefully omitting plan while loading), and opens `SwitchShopSheet` on `Switch ▾`.
- [ ] Hub rows display live summaries (`{margin}% margin · {labor}/hr · {delivery} delivery`, `{N} members · {M} pending invite`, `{Plan} · {used} / {limit} recipes used`, `{N} new invitation` + red dot, linked sign-in methods like `Google · Password`) with clean static fallbacks while loading or on error, and do **not** call `listSessions`.
- [ ] Role gating hides `Team` when `!canViewTeam` and hides `Shop & pricing` when `!canViewSettings`; zero-shop users see `CreateShopForm` instead of the shop section; `Sign out` signs out current device and navigates to `/signin`.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/SettingsPage/tests/SettingsHubPage.test.tsx`
- [ ] Build succeeds: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify visual hierarchy matches `Settings / Hub` in Paper for both 0-shop and multi-shop accounts.

**Dependencies:** Tasks 1, 2

**Files likely touched:**
- `src/pages/SettingsPage/SettingsHubPage.tsx`
- `src/pages/SettingsPage/SettingsHubPage.module.ts`
- `src/pages/SettingsPage/tests/SettingsHubPage.test.tsx`

**Estimated scope:** Medium (3 files)

---

## Task 7: Wire `/settings/*` routes & core app navigation

**Description:** Register `/settings`, `/settings/shop`, `/settings/team`, `/settings/plan`, `/settings/invites`, and `/settings/security` in `AppRoutes.tsx` (removing `/profile` and `/profile/invites`), update `BottomNav` 5th tab to `Settings` with `IconSettings`, update `AppGate.module.ts` `accountView` for zero-shop access to `/settings`, `/settings/invites`, and `/settings/security`, update `planUsagePath` to `'/settings/plan'`, and point `GoogleCompletionPage` to `/settings/security`.

**Acceptance criteria:**
- [ ] `AppRoutes.tsx` lazy-loads all 6 `/settings*` routes and removes `/profile` & `/profile/invites`.
- [ ] `BottomNav` renders `Settings` (`IconSettings`) linking to `/settings` with unread-invitation dot and stays active on `/settings/*`.
- [ ] `AppGate.module.ts` treats `/settings`, `/settings/invites`, and `/settings/security` as `accountView`; `planUsagePath` equals `'/settings/plan'`; `GoogleCompletionPage` returns to `/settings/security` (`Back to Settings`).

**Verification:**
- [ ] Tests pass: `npx vitest run src/App.test.tsx src/pages/AuthPage/tests/GoogleCompletionPage.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Navigate through all 6 `/settings*` routes and verify bottom nav highlight + zero-shop access.

**Dependencies:** Tasks 3, 4, 5, 6

**Files likely touched:**
- `src/AppRoutes.tsx`
- `src/AppGate.module.ts`
- `src/components/BottomNav/BottomNav.tsx`
- `src/features/billing/usage.ts`
- `src/pages/AuthPage/GoogleCompletionPage.module.ts`

**Estimated scope:** Medium (5 files)

---

## Task 8: Update remaining `/profile` references & delete `ProfilePage/`

**Description:** Update the remaining internal `/profile` links in `DashboardPage.module.ts`, `SyncPopup.module.ts`, `recipeNavigation.ts`, and `reportRenderError.ts` to `/settings` / `/settings/shop`, and delete the entire `src/pages/ProfilePage/` directory so no obsolete code or tests remain.

**Acceptance criteria:**
- [ ] Zero references to `/profile` routes remain in `src/` (excluding backend API paths `/profile` and `/profile/password`).
- [ ] `src/pages/ProfilePage/` directory is completely deleted.
- [ ] `DashboardPage` shop setup CTA routes to `/settings`; `SyncPopup` quota/settings links route to `/settings/shop` or `planUsagePath` (`/settings/plan`).

**Verification:**
- [ ] Search check: Verify no frontend route references to `/profile` remain in `src/`.
- [ ] Build succeeds: `npm run typecheck && npm run build`

**Dependencies:** Task 7

**Files likely touched:**
- `src/pages/DashboardPage/DashboardPage.module.ts`
- `src/features/sync/SyncPopup.module.ts` (or exact path in `src/`)
- `src/features/recipes/recipeNavigation.ts` (or exact path in `src/`)
- `src/lib/reportRenderError.ts` (or exact path in `src/`)
- `src/pages/ProfilePage/**` (deleted)

**Estimated scope:** Medium (5 files + directory deletion)

---

## Task 9: Update cross-app tests & run full verification gate

**Description:** Update remaining cross-app tests (`App.test.tsx`, `chrome.test.tsx`, `GoogleCompletionPage.test.tsx`, `SyncPopup.test.tsx`, `ShopInvitesPage.test.tsx`) to assert the new `/settings*` routes and `Settings` nav label, then run the full `npm run verify` gate (`check:tokens`, `lint`, `typecheck`, `test`, `build`).

**Acceptance criteria:**
- [ ] All updated cross-app tests pass with `/settings*` routes and `Settings` nav label.
- [ ] `npm run verify` passes with zero lint, token, typecheck, test, or build errors.
- [ ] Every checkbox in `docs/SPEC-settings-redesign.md` Success Criteria is satisfied.

**Verification:**
- [ ] Full gate: `npm run verify`

**Dependencies:** Task 8

**Files likely touched:**
- `src/App.test.tsx`
- `src/components/BottomNav/tests/chrome.test.tsx` (or exact `chrome.test.tsx` path)
- `src/pages/AuthPage/tests/GoogleCompletionPage.test.tsx`
- `src/features/sync/tests/SyncPopup.test.tsx` (or exact `SyncPopup.test.tsx` path)
- `src/pages/ShopInvitesPage/tests/ShopInvitesPage.test.tsx`

**Estimated scope:** Medium (5 files)

---

## Task 10 (`Neuton-Back`): Make Google OAuth link redirect path configurable via env

**Description:** Replace the two hardcoded `'/profile'` Google OAuth link redirect destinations in `Neuton-Back/src/modules/identity/auth.controller.ts` with a validated `GOOGLE_LINK_REDIRECT_PATH` environment variable in `Neuton-Back/src/env.ts` (defaulting to `'/settings/security'`), and update corresponding backend tests and `.env.example` if present.

**Acceptance criteria:**
- [ ] `GOOGLE_LINK_REDIRECT_PATH` is defined in `Neuton-Back/src/env.ts` as a relative path starting with `/` (default `'/settings/security'`).
- [ ] `Neuton-Back/src/modules/identity/auth.controller.ts` uses `env.GOOGLE_LINK_REDIRECT_PATH` for both Google link callback error/cancel redirects and `completeGoogle` link destination.
- [ ] Backend unit/integration tests covering Google OAuth link callbacks pass with the new default and env override.

**Verification:**
- [ ] Tests pass: run `Neuton-Back` auth test suite & typecheck/build inside `Neuton-Back`.

**Dependencies:** None (can run in parallel with frontend tasks, commit separately in `Neuton-Back` repo)

**Files likely touched:**
- `Neuton-Back/src/env.ts`
- `Neuton-Back/src/modules/identity/auth.controller.ts`
- `Neuton-Back/.env.example` (if present)
- `Neuton-Back` Google auth controller tests

**Estimated scope:** Small–Medium (3–4 files)

---

## Checkpoint: Complete
- [ ] `npm run verify` passes 100%
- [ ] All acceptance criteria in `docs/SPEC-settings-redesign.md` verified
- [ ] Ready for final review
