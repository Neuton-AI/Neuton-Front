# Spec: Settings Hub & Account/Shop Redesign

## Objective

Replace Neuton's current `Profile` (`Me | Shop`) tab constellation with a unified, full-page **`Settings`** hub at `/settings` and five consistent sub-routes.

### Why
The current `ProfilePage` mixes personal account controls and shop administration across incompatible navigation patterns (an always-open password form above shop switching, an inline view swap for `Plan & usage`, a full-screen hijack for `Team`, a dedicated route for `My Invites`, a raw accordion for `Sessions`, and `Sign out` rendered next to `Delete shop`).

### Design Source of Truth
Paper file **Neuton → App** (updated to reflect all five redesign rules below):
- `Settings / Hub`
- `Settings / Shop & Pricing` (updated with separated **Store Identity** vs **Pricing & Costing** cards and inline unit hints)
- `Settings / Sign-in & Security`
- `Settings / Plan & Billing`
- `Settings / Switch Shop (Sheet)`
- Existing `Shop / Team` and `Shop Invitations` screens, unified under the same `< Settings` back header.

### The 5 Mandatory Upgrade Rules
1. **Hide security controls behind `Sign-in & security ›`:** Move `Password`, `Google sign-in`, and `Active devices` off the root screen and into `/settings/security`.
2. **Unify all sub-screens to real routes with the same `< Settings` back header:** Replace inline tab swaps and view query-param hijacks with dedicated routes (`/settings/shop`, `/settings/team`, `/settings/plan`, `/settings/invites`, `/settings/security`).
3. **Separate `Store Identity` from `Pricing & Costing`:** On `/settings/shop`, separate `Store address` (in a **Store Identity** card) from `Target profit margin`, `Hourly labor cost`, and `Default delivery fee` (in a **Pricing & Costing** card with inline unit hints: `%`, `<currency>/hr`, and `<currency>`).
4. **Never place `Delete shop` and `Sign out` on the same screen:** Keep `Sign out` exclusively on `/settings` root; keep `Delete shop` exclusively inside the Danger Zone at the bottom of `/settings/shop`.
5. **Surface live summaries on hub list rows:** Display live, glanceable subtitles on `/settings` rows (`35% margin · $18/hr · $3.00 delivery`, `3 members · 1 pending invite`, `Solo · 12 / 20 recipes used`, `1 new invitation` + unread dot, `Google · Password`) with graceful fallbacks while loading or if a summary query fails.

---

## Assumptions

1. **Minimal backend config update (`Neuton-Back`):** All required backend endpoints (`/shop`, `/shops`, `/shops/:id`, `/billing/usage`, `/profile/password`, sessions, team, and invitations) already exist in `Neuton-Back`. The only backend change is replacing the hardcoded `'/profile'` Google OAuth link redirect in `Neuton-Back/src/modules/identity/auth.controller.ts` with a configurable `GOOGLE_LINK_REDIRECT_PATH` env var in `Neuton-Back/src/env.ts` (defaulting to `'/settings/security'`).
2. **Bottom Nav 5th slot becomes `Settings`:** Replaces `Profile` (`IconUser`) with `Settings` (gear icon, route `/settings`) and preserves the unread invitations red dot indicator.
3. **Clean cutover (pre-alpha):** Delete `ProfilePage/` and remove `/profile` and `/profile/invites` routes completely — no legacy redirects or shims. All internal links, navigation helpers, and tests switch directly to `/settings/*`.
4. **Creating a new shop is reachable even when the user already has ≥1 shop:** The **Switch Shop** bottom sheet (opened from the active shop hero card's `Switch ▾` button) includes a `+ Create a new shop` action using the existing `CreateShopForm`. When the user has zero shops, the `/settings` hub shows a "Create your first shop" card directly instead of the active shop hero card.
5. **Desktop remains within the centered mobile shell (`max-w-shell`):** No desktop-only sidebar layout is introduced; `/settings` and its sub-routes render inside the existing `Layout` + `BottomNav` shell.

---

## Functional Requirements

### 1. Navigation & Routing
| Route | Screen | Access / Scope |
|---|---|---|
| `/settings` | `SettingsHubPage` | All authenticated users (`accountView` — accessible with 0 shops) |
| `/settings/shop` | `ShopSettingsPage` | Active shop required; read-only notice when `!canEditSettings`; Danger Zone (`Delete shop`) for `role === "owner"` only |
| `/settings/team` | `ShopTeamPage` | Active shop + `canViewTeam` required; otherwise redirects to `/settings` |
| `/settings/plan` | `PlanBillingPage` | Active shop required; billing actions gated by `usage.canManageBilling` |
| `/settings/invites` | `ShopInvitesPage` | All authenticated users (`accountView`) |
| `/settings/security` | `SecuritySettingsPage` | All authenticated users (`accountView`) |

**Clean Removal & Route Updates:**
- Remove `/profile`, `/profile/invites`, and the `src/pages/ProfilePage/` directory completely (discard old `MeTab`, `ShopTab`, and tab-switching code).
- `/checkout` → `/settings/plan` (`planUsagePath` updated to `'/settings/plan'`).
- `BottomNav`: 5th item changes from `/profile` (`Profile`, `IconUser`) to `/settings` (`Settings`, new `IconSettings` gear icon). Active state highlights on `/settings` and all `/settings/*` sub-routes.
- `AppGate.module.ts`: `accountView` matches `/settings`, `/settings/invites`, and `/settings/security` so users with revoked/zero shops are not bounced to `/dashboard`.
- `features/billing/usage.ts`: `planUsagePath = '/settings/plan'`.
- `GoogleCompletionPage`: linking completion and error fallback route to `/settings/security` with label `Back to Settings`.
- `DashboardPage.module.ts`: `handleSetUpShop` navigates to `/settings`.
- `SyncPopup.module.ts`, `recipeNavigation.ts`, `reportRenderError.ts`: update `/profile` references to `/settings`.

### 2. `/settings` — Settings Hub
- **Header:** Eyebrow `Workspace & account`, display title `Settings`.
- **Active Shop Hero Card (dark surface `#181715` / `bg-surface-dark`):**
  - Displays store icon, active shop name, subtitle `{Role} · {Currency} · {Plan} plan` (omitting plan if still loading/unavailable), and a `Switch ▾` button.
  - Clicking `Switch ▾` opens the **Switch Shop Sheet** (lists all memberships with active checkmark, role, and currency, plus `+ Create a new shop` toggling `CreateShopForm`).
  - If `memberships.length === 0`, renders a clean "Create your first shop" card containing `CreateShopForm` instead of the dark hero card and shop section.
- **Shop Section (heading = active shop name uppercase, trailing caption `Active shop`):**
  - Only rendered when `activeShop` exists.
  - **Shop & pricing** (`/settings/shop`, shown when `canViewSettings`): live summary `{margin}% margin · {currency}{labor}/hr · {currency}{delivery} delivery` (fallback: `Store address & pricing defaults`).
  - **Team** (`/settings/team`, shown when `canViewTeam`): live summary `{N} member(s)` + ` · {M} pending invite(s)` when `M > 0` (fallback: `Members & invitations`).
  - **Plan & billing** (`/settings/plan`): live summary `{Plan} · {used} / {limit} recipes used` (fallback: `Plan limits & billing`).
- **Account Section (heading = `ACCOUNT`, trailing caption = `user.email`):**
  - **Shop invitations** (`/settings/invites`): live summary `{N} new invitation(s)` in accent/error text + red dot badge when `unreadInvites > 0`, otherwise `{total} pending` or `No pending invitations`.
  - **Sign-in & security** (`/settings/security`): live summary joining linked sign-in methods from the already-loaded auth/sign-in state (e.g., `Google · Password`, `Password`, or `Google`; fallback: `Password, Google & devices`). Does **not** call `listSessions` on the hub — active devices are loaded fresh when opening `/settings/security`.
  - **Install app** (rendered only when `useInstallApp()?.canInstall` is true): triggers `install()`, subtitle `Add Neuton to your home screen`.
- **Root Footer Action:**
  - `Sign out` button (signs out current device and navigates to `/signin`). **Never** rendered on any `/settings/*` sub-page.

### 3. `/settings/shop` — Shop & Pricing
- **Unified Sub-page Header:** `< Settings` back link (to `/settings`), title `Shop & pricing`, subtitle `{Shop name} · {Currency} · {Timezone}`.
- **Read-only notice:** If `!canEditSettings`, displays `InlineNotice` (`Only the shop owner can change these settings.`) and disables inputs / hides `Save changes`.
- **Section 1 — `STORE IDENTITY` card:**
  - `Store address` text input (`maxLength: 300`) + helper `Origin point for delivery distance calculations.`
- **Section 2 — `PRICING & COSTING` card (with trailing currency code e.g. `USD`):**
  - `Target profit margin`: numeric input with inline `%` trailing unit hint + helper `Default margin used to auto-calculate retail prices.`
  - Two-column row (stacks cleanly on narrow widths):
    - `Hourly labor cost`: numeric input with inline currency symbol prefix and `/hr` suffix + helper `Prep time cost.`
    - `Default delivery fee`: numeric input with inline currency symbol prefix and `flat` suffix + helper `Editable per order.`
- **Primary action:** `Save changes` button (validates fields, persists via `useUpdateShop`, shows success/error `InlineNotice`).
- **Danger Zone (`role === "owner"` only):**
  - Separated by a top hairline divider at the bottom of the page: `Delete shop` / `Permanently remove this shop and data` + danger `Delete` button opening existing `DeleteShopDialog`.

### 4. `/settings/security` — Sign-in & Security
- **Unified Sub-page Header:** `< Settings` back link, title `Sign-in & security`, subtitle `{user.email}`.
- **Section 1 — `SIGN-IN METHODS` grouped card:**
  - **Password row:** Status subtitle (`Password set` or `No password set`) + `Change` / `Add` toggle button that expands the existing `PasswordChangeForm` inline (or collapses on cancel/success) so the form is hidden until requested.
  - **Google sign-in row:** Uses a static 4-color Google logo SVG asset (`public/icons/google.svg`) in a clean bordered badge, status (`Connected` in success green / `Not connected`), and `Link` / `Unlink` button (preserving the guard preventing unlinking Google when `!hasPassword`, the `ConfirmDialog`, and availability error/retry states from `SignInMethods`).
- **Section 2 — `ACTIVE DEVICES` grouped card (with trailing `{N} sessions` count):**
  - Loads sessions immediately on mount (removing the old `"Manage sessions"` accordion gate).
  - Lists each device with device icon, label (`deviceLabel || 'Unknown'`), `This device · Active now` (for `device.current`) or `Last seen {formatted}` + `End` button for non-current (or any) sessions.
  - Error state with retry button if session list fails.
- **Destructive session action:** `Sign out of all devices` button (`signOut(true)`).

### 5. `/settings/plan` — Plan & Billing
- **Unified Sub-page Header:** `< Settings` back link (replacing the old underlined `Back to shop` link), title `Plan & billing`, subtitle `{Shop name}`.
- **Content:** Preserves all existing `PlanUsage` functionality (`Current plan` card with `Recipes` & `Receipts this month` progress meters + `Refresh usage`, `PaidCheckout`, `TeamUpgrade`, `SoloDowngrade`, `BillingPortal`, tax terms & Paddle refund link, non-owner notice, and recipe archive tip) styled cleanly inside the unified sub-page layout, with **no `Sign out` button**.

### 6. `/settings/team` — Team & `/settings/invites` — Shop Invitations
- Both use the shared `SettingsSubpageHeader` (`< Settings` linking to `/settings`), preserving all existing functionality, focus management, role permissions, dialogs, and sheets in `ShopTeam` and `ShopInvitesPage`.

---

## Tech Stack

- **Framework:** React `18.3.1` + TypeScript `5.7.2`
- **Routing:** `react-router-dom` `6.28.0`
- **Data Fetching & Caching:** `@tanstack/react-query` `5.104.1`
- **Styling:** Tailwind CSS `3.4.17` with Neuton semantic design tokens (`scripts/check-design-tokens.mjs`)
- **Build Tool:** Vite `6.0.0` + `vite-plugin-pwa` `2.0.0`
- **Testing:** Vitest `3.2.7`, `@testing-library/react` `16.3.3`, `@testing-library/user-event` `14.6.7`, MSW `2.15.0`

---

## Commands

Run from `C:\Users\Osherz\Desktop\Neuton\Neuton-Front`:

```powershell
# Development server
npm run dev

# Design token verification (must pass — no raw hex/arbitrary colors in src/)
npm run check:tokens

# Lint & Typecheck
npm run lint
npm run typecheck

# Unit & integration tests
npm run test
npm run test:coverage

# Production build
npm run build

# Full verification gate (tokens + lint + typecheck + test + build)
npm run verify
```

---

## Project Structure

```text
Neuton-Front/
├── docs/
│   └── SPEC-settings-redesign.md                 ← This specification
└── src/
    ├── AppRoutes.tsx                             ← /settings/* routes (old /profile* routes removed)
    ├── AppGate.module.ts                         ← accountView updated for /settings, /settings/invites, /settings/security
    ├── components/
    │   ├── BottomNav/BottomNav.tsx               ← 5th tab: Settings + IconSettings
    │   └── icons/                                ← Add IconSettings (gear) and any missing row icons
    ├── features/
    │   └── billing/usage.ts                      ← planUsagePath = '/settings/plan'
    └── pages/
        ├── SettingsPage/                         ← Replaces ProfilePage/
        │   ├── SettingsHubPage.tsx               ← /settings hub
        │   ├── SettingsHubPage.module.ts         ← Hub state, live summaries, sheet state, signOut
        │   ├── components/
        │   │   ├── SettingsSubpageHeader.tsx     ← Shared `< Settings` back header for all 5 sub-pages
        │   │   ├── SettingsRow.tsx               ← Reusable grouped-list row with icon slot, live summary, badge, chevron
        │   │   ├── SwitchShopSheet.tsx           ← Bottom sheet for switching shops + CreateShopForm
        │   │   ├── ShopSettingsPage.tsx          ← /settings/shop (Store Identity + Pricing & Costing + Danger Zone)
        │   │   ├── ShopSettingsPage.module.ts
        │   │   ├── SecuritySettingsPage.tsx      ← /settings/security (Password, Google, Active devices)
        │   │   ├── SecuritySettingsPage.module.ts
        │   │   ├── PlanBillingPage.tsx           ← /settings/plan wrapper around PlanUsage
        │   │   └── ShopTeamPage.tsx              ← /settings/team wrapper around ShopTeam
        │   └── __tests__/                        ← Unit & integration tests for hub, sub-pages, redirects, permissions
        └── ShopInvitesPage/
            └── ShopInvitesPage.tsx               ← Updated to use SettingsSubpageHeader (`< Settings`)
```

---

## Code Style

Neuton-Front separates presentation (`.tsx`) from state/data hooks (`.module.ts`), uses strict TypeScript, and enforces semantic Tailwind design tokens (no raw hex values in `.tsx` files — verified by `npm run check:tokens`).

```tsx
// Example: SettingsRow.tsx (follows Neuton-Front semantic tokens & accessibility conventions)
import type React from "react";
import { Link } from "react-router-dom";
import { IconChevronRight } from "@/components/icons";

export interface SettingsRowProps {
  to: string;
  icon: React.ReactNode;
  title: string;
  summary?: string;
  highlightSummary?: boolean;
  showDot?: boolean;
}

export const SettingsRow: React.FC<SettingsRowProps> = ({
  to,
  icon,
  title,
  summary,
  highlightSummary = false,
  showDot = false,
}) => (
  <Link
    to={to}
    className="pressable flex min-h-16 items-center gap-3 px-3.5 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary-active"
  >
    <span className="grid size-9 shrink-0 place-items-center rounded-input bg-surface-cream-strong text-brand-primary-active">
      {icon}
    </span>
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-body font-semibold text-ink">{title}</span>
      {summary ? (
        <span
          className={`truncate text-label ${
            highlightSummary ? "text-semantic-error" : "text-ink-muted"
          }`}
        >
          {summary}
        </span>
      ) : null}
    </span>
    {showDot ? (
      <span className="size-2 shrink-0 rounded-full bg-semantic-error" aria-hidden="true" />
    ) : null}
    <IconChevronRight className="size-4.5 shrink-0 text-ink-muted" />
  </Link>
);
```

---

## Testing Strategy

- **Framework:** Vitest + React Testing Library + MSW (`src/test/render.tsx`, `src/test/mocks/`).
- **Test Levels:**
  1. **Route tests (`App.test.tsx` / `SettingsRoutes.test.tsx`):** Verify `/settings`, `/settings/shop`, `/settings/team`, `/settings/plan`, `/settings/invites`, and `/settings/security` render their target screens and `/profile` is no longer registered.
  2. **Hub integration tests (`SettingsHubPage.test.tsx`):**
     - Renders active shop hero card, live summaries on rows, unread invites dot, conditional `Install app` row, and `Sign out`.
     - Zero-shop state renders `CreateShopForm` directly without the active shop section.
     - Role-based visibility (`member` hides `Team`, `owner`/`admin` shows it).
     - `Switch ▾` sheet switches active shop and exposes `+ Create a new shop`.
  3. **Sub-page tests:**
     - `ShopSettingsPage.test.tsx`: Verifies separated `Store Identity` and `Pricing & Costing` sections with inline unit hints, validation, save flow, read-only state for non-owners, `Delete shop` confirmation dialog, and absence of `Sign out`.
     - `SecuritySettingsPage.test.tsx`: Verifies collapsible `PasswordChangeForm`, Google link/unlink states, auto-loaded `Active devices` list with individual session termination, and `Sign out of all devices`.
     - `PlanBillingPage.test.tsx` & `ShopTeam.test.tsx` & `ShopInvitesPage.test.tsx`: Verify `< Settings` back navigation, existing billing/team/invite flows, and absence of `Sign out`.
  4. **Chrome & Gate tests:** Update `BottomNav` / `chrome.test.tsx`, `AppGate` tests, `GoogleCompletionPage` tests, `SyncPopup.test.tsx`, and `DashboardPage` tests for `/settings`.

---

## Boundaries

- **Always:**
  - Run `npm run verify` (`check:tokens`, `lint`, `typecheck`, `test`, `build`) before considering any slice complete.
  - Use Neuton semantic design tokens from `tailwind.config` / `index.css` — never hardcode hex colors in components.
  - Preserve existing accessibility semantics (`aria-label`, focus management on sub-page headings, keyboard-accessible sheets/dialogs).
  - Keep `.tsx` (presentation) and `.module.ts` (hooks/logic) separated.
- **Ask First:**
  - Any backend API contract changes in `Neuton-Back` (e.g., adding new summary endpoints or changing payload shapes).
  - Adding new npm dependencies.
- **Never:**
  - Place `Delete shop` and `Sign out` on the same screen.
  - Put raw hex colors or suppressions (`@ts-ignore`, `eslint-disable`) to bypass checks.
  - Delete or weaken existing tests for billing, team permissions, Google linking, or session management.

---

## Success Criteria

- [ ] Bottom Nav 5th slot displays `Settings` with a gear icon, routes to `/settings`, stays highlighted on all `/settings/*` routes, and retains the unread-invitation dot badge.
- [ ] `/settings` renders with **no** `Me | Shop` segmented tabs, **no** always-open password form, and **no** `Delete shop` button.
- [ ] All 5 hub rows (`Shop & pricing`, `Team`, `Plan & billing`, `Shop invitations`, `Sign-in & security`) render live summaries from existing queries with graceful fallbacks.
- [ ] Tapping `Switch ▾` on the active shop hero card opens a bottom sheet listing all memberships with an active indicator and a `+ Create a new shop` flow.
- [ ] `/settings/shop` visually separates **Store Identity** (`Store address`) from **Pricing & Costing** (`Target profit margin` `%`, `Hourly labor cost` `<currency>/hr`, `Default delivery fee` `<currency> flat`), saves via `useUpdateShop`, and keeps `Delete shop` isolated in its bottom Danger Zone.
- [ ] `/settings/security` houses `Password` (expandable form), `Google sign-in`, `Active devices` (loaded automatically without an accordion), and `Sign out of all devices`.
- [ ] All 5 sub-screens (`/settings/shop`, `/settings/team`, `/settings/plan`, `/settings/invites`, `/settings/security`) share the identical `< Settings` back header and never render `Sign out`.
- [ ] `ProfilePage/` and all `/profile*` routes are deleted, and all internal references (`BottomNav`, `AppGate`, `planUsagePath`, `GoogleCompletionPage`, `DashboardPage`, `SyncPopup`, `recipeNavigation`, `reportRenderError`) point directly to `/settings/*`.
- [ ] `npm run verify` passes with zero errors in `Neuton-Front`.

---

## Open Questions

None — all design and behavior decisions are resolved. Ready for Phase 2 (Implementation Plan).
