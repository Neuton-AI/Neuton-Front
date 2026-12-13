# Implementation Plan: Settings Hub & Account/Shop Redesign

**Spec:** [SPEC-settings-redesign.md](../docs/SPEC-settings-redesign.md)  
**Design Source:** Paper `Neuton → App` (`Settings / Hub`, `Settings / Shop & Pricing`, `Settings / Sign-in & Security`, `Settings / Plan & Billing`, `Settings / Switch Shop (Sheet)`)  
**Task List Target:** [tasks/todo.md](./todo.md)

---

## Overview

Replace Neuton's `Profile` (`Me | Shop`) tab constellation with a unified, full-page **`Settings`** hub at `/settings` and five consistent sub-routes (`/settings/shop`, `/settings/team`, `/settings/plan`, `/settings/invites`, `/settings/security`). All existing backend APIs and React Query hooks are reused as-is; `src/pages/ProfilePage/` and all `/profile*` routes are cleanly removed (pre-alpha cutover with no backward-compatibility shims).

---

## Architecture Decisions

1. **Shared sub-page chrome (`SettingsSubpageHeader`) & hub rows (`SettingsRow`):** Extract two small, token-compliant primitives first so all five sub-screens share the identical `< Settings` back header and all hub rows share fixed-width icon slots, truncation, unread dot, and chevron alignment.
2. **Clean folder migration (`ProfilePage/` → `SettingsPage/`):** Move reusable sub-modules (`CreateShopForm/`, `DeleteShopDialog`, `PasswordChangeForm`, `PlanUsage` + Paddle billing components, `ShopTeam/`) into `src/pages/SettingsPage/components/` as each vertical slice is built, then delete `src/pages/ProfilePage/` in Task 8 once routes cut over.
3. **No `listSessions` call on `/settings` hub:** The `Sign-in & security` hub row summarizes linked sign-in methods (`Google · Password`) from already-loaded auth state; `Active devices` loads fresh on mount inside `/settings/security`.
4. **Strict separation of destructive actions:** `Sign out` exists exclusively on `/settings` root; `Delete shop` exists exclusively in the Danger Zone at the bottom of `/settings/shop`.
5. **Static Google logo SVG asset:** Save the official 4-color Google "G" mark as `public/icons/google.svg` and render it as an `<img>` inside the bordered badge on `/settings/security` — keeping `src/components/icons.tsx` purely monochrome and passing `npm run check:tokens` cleanly without hex literals in `.tsx`.
6. **Configurable Google link redirect in `Neuton-Back`:** Replace the hardcoded `'/profile'` Google OAuth link destination in `Neuton-Back/src/modules/identity/auth.controller.ts` with a validated `GOOGLE_LINK_REDIRECT_PATH` env var in `Neuton-Back/src/env.ts` (default `'/settings/security'`).

---

## Dependency Graph

```text
Task 1: Icons + SettingsSubpageHeader + SettingsRow
   ├──► Task 2: SwitchShopSheet (+ CreateShopForm move)
   ├──► Task 3: ShopSettingsPage (/settings/shop)        [parallelizable]
   ├──► Task 4: SecuritySettingsPage (/settings/security)[parallelizable]
   └──► Task 5: PlanBillingPage + ShopTeamPage + ShopInvitesPage header [parallelizable]
           │
           ▼
        Task 6: SettingsHubPage (/settings) [depends on Tasks 1, 2]
           │
           ▼
        Task 7: AppRoutes + AppGate + BottomNav + billing/Google links [depends on Tasks 3, 4, 5, 6]
           │
           ▼
        Task 8: Remaining /profile refs + delete ProfilePage/ [depends on Task 7]
           │
           ▼
        Task 9: Cross-app test updates + full npm run verify [depends on Task 8]
```

---

## Task List

### Phase 1: Foundation
- [ ] **Task 1:** Add Settings icons & shared Settings UI primitives (`SettingsSubpageHeader`, `SettingsRow`)
- [ ] **Task 2:** Build `SwitchShopSheet` bottom sheet with shop switching & `+ Create a new shop`

### Checkpoint 1: Foundation
- [ ] Shared primitives & `SwitchShopSheet` tests pass; `npm run check:tokens` and `npm run typecheck` pass

### Phase 2: Settings Sub-Screens (Vertical Slices)
- [ ] **Task 3:** Build `ShopSettingsPage` (`/settings/shop`) with separated `Store Identity` & `Pricing & Costing` cards + inline unit hints + `Delete shop` Danger Zone
- [ ] **Task 4:** Build `SecuritySettingsPage` (`/settings/security`) with collapsible `Password`, `Google sign-in`, auto-loaded `Active devices`, & `Sign out of all devices`
- [ ] **Task 5:** Build `PlanBillingPage` (`/settings/plan`), `ShopTeamPage` (`/settings/team`), and update `ShopInvitesPage` to unified `< Settings` header

### Checkpoint 2: Sub-Screens
- [ ] All 5 sub-screen tests pass, share `< Settings` back header, and render no `Sign out` button

### Phase 3: Hub, Cutover & Cleanup
- [ ] **Task 6:** Build `SettingsHubPage` (`/settings`) with dark active-shop hero card, live row summaries, zero-shop state, & root-only `Sign out`
- [ ] **Task 7:** Cut over `AppRoutes`, `AppGate`, `BottomNav`, `planUsagePath`, and `GoogleCompletionPage` to `/settings/*`
- [ ] **Task 8:** Update remaining `/profile` references (`DashboardPage`, `SyncPopup`, `recipeNavigation`, `reportRenderError`) and delete `src/pages/ProfilePage/`
- [ ] **Task 9:** Update cross-app tests (`App.test`, `chrome.test`, `GoogleCompletionPage.test`, `SyncPopup.test`, `ShopInvitesPage.test`) and pass `npm run verify`
- [ ] **Task 10 (`Neuton-Back`):** Add configurable `GOOGLE_LINK_REDIRECT_PATH` env var (default `'/settings/security'`) and use it in `auth.controller.ts` + tests

### Checkpoint 3: Complete
- [ ] `npm run verify` (`check:tokens`, `lint`, `typecheck`, `test`, `build`) passes with zero errors
- [ ] All spec success criteria verified

---

## Parallelization Opportunities

- **Safe to parallelize after Task 1:** Tasks 2, 3, 4, and 5 are independent vertical slices and can be built in parallel.
- **Must be sequential:** Task 1 → Tasks 2–5 → Task 6 → Task 7 → Task 8 → Task 9.

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Existing `ProfilePage` tests break mid-migration if files are moved before Task 7 | Med | Keep `ProfilePage/` intact until Task 7 switches routes, or update imports cleanly in each task; delete `ProfilePage/` atomically in Task 8. |
| `check:tokens` fails on hardcoded hex values | Med | Use semantic Tailwind tokens for UI and serve the 4-color Google mark as a static asset (`public/icons/google.svg`) instead of inline hex in `.tsx`. |
| Missing `AppGate` `accountView` coverage traps zero-shop users on `/dashboard` | High | Explicitly test `/settings`, `/settings/invites`, and `/settings/security` with 0 shops in Task 7 & Task 9. |
| Live summary queries on `/settings` fail or show ugly `undefined` while loading | Med | Provide clean static fallback subtitles for every hub row while `isPending` or `isError`. |

---

## Open Questions

None — ready for human review of the plan before Phase 4 (Implementation).
