# Tasks: Configurable Inventory Visibility (`VITE_ENABLE_INVENTORY`)

**Plan:** [tasks/enable-inventory-plan.md](./enable-inventory-plan.md)  
**Spec:** [SPEC-enable-inventory.md](../docs/SPEC-enable-inventory.md)

---

## Task 1: Add `isInventoryEnabled()` feature flag helper, Vite env type, and `.env.example`

**Description:** Create the centralized boolean env parser and `isInventoryEnabled()` helper in `src/lib/featureFlags.ts` (defaulting to `true`; `"false"` or `"0"` disables it), declare `VITE_ENABLE_INVENTORY?: string` in `src/vite-env.d.ts`, document `VITE_ENABLE_INVENTORY=true` in `Neuton-Front/.env.example`, and cover all parsing cases with unit tests.

**Acceptance criteria:**
- [ ] `isInventoryEnabled()` returns `true` when `VITE_ENABLE_INVENTORY` is unset, `""`, `"true"`, `"1"`, or unrecognized, and `false` for `"false"`, `"FALSE"`, `" false "`, or `"0"`.
- [ ] `src/vite-env.d.ts` types `ImportMetaEnv.VITE_ENABLE_INVENTORY` cleanly with zero TypeScript errors.
- [ ] `Neuton-Front/.env.example` documents `VITE_ENABLE_INVENTORY=true` with a brief comment explaining its effect.

**Verification:**
- [ ] Tests pass: `npx vitest run src/lib/featureFlags.test.ts`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Confirm `.env.example` contains no real secrets or tokens.

**Dependencies:** None

**Files likely touched:**
- `src/lib/featureFlags.ts`
- `src/lib/featureFlags.test.ts`
- `src/vite-env.d.ts`
- `.env.example`

**Estimated scope:** Medium (4 files)

---

## Task 2: Gate Catalog `Inventory` tab and `/catalog?tab=inventory` fallback

**Description:** Update `CatalogPage.module.ts` and `CatalogTabs.tsx` so that when `isInventoryEnabled()` is `false`, the `Inventory` tab is omitted from the visible tabs list, keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`) cycles only `Recipes` and `Receipts`, and navigating directly to `/catalog?tab=inventory` falls back to `"recipes"` without enabling `useInventory` or showing an inventory error.

**Acceptance criteria:**
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `CatalogTabs` renders only `Recipes` and `Receipts` and keyboard navigation wraps between those two tabs.
- [ ] With `VITE_ENABLE_INVENTORY="false"`, visiting `/catalog?tab=inventory` renders the `Recipes` tab and does not trigger a `GET /inventory` request.
- [ ] With `VITE_ENABLE_INVENTORY` unset/`"true"`, all 3 tabs and `CatalogInventory` work identically to today.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/CatalogPage/tests/CatalogPage.module.test.ts src/pages/CatalogPage/tests/CatalogPage.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Verify `CatalogInventory.tsx` and `features/inventory/*` remain untouched.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/CatalogPage/CatalogPage.module.ts`
- `src/pages/CatalogPage/components/CatalogTabs/CatalogTabs.tsx`
- `src/pages/CatalogPage/tests/CatalogPage.module.test.ts`
- `src/pages/CatalogPage/tests/CatalogPage.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 3: Gate Order Cancellation inventory prompt and cancelled-order stock summary

**Description:** Update `CancelOrderDialog.tsx` and `OrderCancellation.tsx` so that when `isInventoryEnabled()` is `false`, the `"Add finished items to inventory?"` fieldset, stock summary lines (`"to add"` / `"No stock will be added."`), `"Added to inventory"` block, and `"No finished stock added."` text are hidden, while `"Was anything made for this order?"` stays visible and cancellation silently submits `{ madeItems, stockItems: [] }`.

**Acceptance criteria:**
- [ ] With `VITE_ENABLE_INVENTORY="false"`, selecting `"Yes"` for `"Was anything made for this order?"` does not render `"Add finished items to inventory?"` or `"No stock will be added."`, and confirming still submits `{ madeItems: true, stockItems: [] }`.
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `OrderCancellation` renders production status and timestamp but hides `"Added to inventory"` and `"No finished stock added."`.
- [ ] With `VITE_ENABLE_INVENTORY` unset/`"true"`, both components behave identically to today.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/OrderDetailPage/tests/CancelOrderDialog.test.tsx src/pages/OrderDetailPage/tests/OrderDetailPage.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Verify `CancelOrderDialog.module.ts` and `features/orders/types.ts` keep `stockItems` / `stockAdded` contracts intact.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/OrderDetailPage/components/CancelOrderDialog/CancelOrderDialog.tsx`
- `src/pages/OrderDetailPage/components/OrderCancellation/OrderCancellation.tsx`
- `src/pages/OrderDetailPage/tests/CancelOrderDialog.test.tsx`
- `src/pages/OrderDetailPage/tests/OrderDetailPage.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 4: Gate Recipe Detail stock badge and Recipe/Receipt screen-reader inventory labels

**Description:** Hide the `"In stock"` / `"Short"` badge in `RecipeMeta.tsx` (`RecipeYield`) when `isInventoryEnabled()` is `false`, and neutralize `"inventory"` wording in the screen-reader labels of `RecipeIngredients.tsx` (`"Ingredient linked"` / `"Ingredient not linked"`) and `ReceiptLines.tsx` (`"Extracted, not reviewed. These numbers have not been confirmed yet."`) while keeping recipe cost-linking and receipt invalidation intact.

**Acceptance criteria:**
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `RecipeYield` shows the batch yield quantity without the `"In stock"` / `"Short"` badge.
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `RecipeIngredients` dot `aria-label` uses `"Ingredient linked"` / `"Ingredient not linked"` and cost-linking (`Link` button) still works.
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `ReceiptLines` unverified `sr-only` text reads `"Extracted, not reviewed. These numbers have not been confirmed yet."`.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/RecipeDetailPage/tests/RecipeDetailPage.test.tsx src/pages/ReceiptDetailPage/tests/ReceiptDetailPage.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Confirm `receiptsApi.ts` still invalidates `inventoryKeys.inventory(shopId)`.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/RecipeDetailPage/components/RecipeMeta/RecipeMeta.tsx`
- `src/pages/RecipeDetailPage/components/RecipeIngredients/RecipeIngredients.tsx`
- `src/pages/ReceiptDetailPage/components/ReceiptLines/ReceiptLines.tsx`
- `src/pages/RecipeDetailPage/tests/RecipeDetailPage.test.tsx`
- `src/pages/ReceiptDetailPage/tests/ReceiptDetailPage.test.tsx`

**Estimated scope:** Medium (5 files)

---

## Checkpoint 1: After Tasks 1–4 (In-App Slices)
- [ ] All focused unit and page tests for Tasks 1–4 pass
- [ ] `npm run check:tokens && npm run typecheck` pass cleanly

---

## Task 5: Gate Landing Page marketing copy

**Description:** Update `LandingHero.tsx`, `LandingFeatures.tsx`, and `LandingHow.tsx` so that when `isInventoryEnabled()` is `false`, the `Inventory` feature card is omitted and `"stock"` is removed from Hero (`"unit costs, margins, and profit."`) and How It Works Step 3 (`"Unit costs, order margins, and profit in one place."`).

**Acceptance criteria:**
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `LandingFeatures` renders 3 cards (`Recipe costing`, `Orders`, `Dashboard`) and omits `"Inventory"` / `"Stock that updates itself"`.
- [ ] With `VITE_ENABLE_INVENTORY="false"`, `LandingHero` and `LandingHow` contain no `"stock"` or `"inventory"` copy.
- [ ] With `VITE_ENABLE_INVENTORY` unset/`"true"`, all landing page copy and 4 feature cards render identically to today.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/LandingPage/tests/LandingPage.test.tsx`
- [ ] Build succeeds: `npm run check:tokens && npm run typecheck`
- [ ] Manual check: Verify landing page layout and card spacing look balanced with 3 feature cards.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/LandingPage/components/LandingHero/LandingHero.tsx`
- `src/pages/LandingPage/components/LandingFeatures/LandingFeatures.tsx`
- `src/pages/LandingPage/components/LandingHow/LandingHow.tsx`
- `src/pages/LandingPage/tests/LandingPage.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 6: Annotate Legal Page inventory mentions with `(in development)` when disabled

**Description:** Update `LegalPage.tsx` so that when `isInventoryEnabled()` is `false`, Terms of Service (§2) renders `"track inventory (in development)"` and Privacy Policy (§3) renders `"compute costs, inventory (in development), and order margins"`, while leaving both unchanged when enabled.

**Acceptance criteria:**
- [ ] With `VITE_ENABLE_INVENTORY="false"`, Terms §2 and Privacy §3 keep their inventory mentions and include `"(in development)"`.
- [ ] With `VITE_ENABLE_INVENTORY` unset/`"true"`, Terms §2 and Privacy §3 render without `"(in development)"`.

**Verification:**
- [ ] Tests pass: `npx vitest run src/pages/LegalPage/tests/LegalPage.test.tsx`
- [ ] Build succeeds: `npm run typecheck`
- [ ] Manual check: Confirm punctuation and grammar read naturally in both flag states.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/LegalPage/LegalPage.tsx`
- `src/pages/LegalPage/tests/LegalPage.test.tsx`

**Estimated scope:** Small (2 files)

---

## Checkpoint 2: Final Verification
- [ ] `npm run verify` passes cleanly in `Neuton-Front/` (tokens, lint, typecheck, full test suite, build)
- [ ] Production build succeeds with `VITE_ENABLE_INVENTORY="false"`
- [ ] Zero files modified in `Neuton-Back/`
- [ ] All acceptance criteria in [SPEC-enable-inventory.md](../docs/SPEC-enable-inventory.md) are met
