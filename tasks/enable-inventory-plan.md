# Implementation Plan: Configurable Inventory Visibility (`VITE_ENABLE_INVENTORY`)

**Spec:** [SPEC-enable-inventory.md](../docs/SPEC-enable-inventory.md)  
**Task List Target:** [tasks/enable-inventory-todo.md](./enable-inventory-todo.md)

---

## Overview

Introduce a frontend build-time flag `VITE_ENABLE_INVENTORY` (default `true`) in `Neuton-Front` that hides all customer-facing inventory UI and marketing copy when set to `false` (or `0`), annotates legal-page inventory mentions with `(in development)`, and leaves every underlying inventory query definition, cache invalidation, recipe/order data contract, and `Neuton-Back` endpoint untouched.

---

## Architecture Decisions

1. **Pure env-parsing helper (`src/lib/featureFlags.ts`):** Expose `isInventoryEnabled()` as a function reading `import.meta.env.VITE_ENABLE_INVENTORY` rather than a frozen module-load constant. This keeps production bundles simple and lets Vitest tests toggle the flag cleanly via `vi.stubEnv` / `vi.unstubAllEnvs` without `vi.resetModules()`.
2. **Centralized tab gating in `CatalogPage.module.ts` + `CatalogTabs.tsx`:** Compute visible tabs from `isInventoryEnabled()` so both URL validation (`/catalog?tab=inventory` → `"recipes"`) and keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`) stay consistent. Because `tab` can never equal `"inventory"` when disabled, `useInventory(..., tab === "inventory")` naturally stays idle without deleting any inventory query code.
3. **Preserve order-cancellation semantics:** Keep `"Was anything made for this order?"` in `CancelOrderDialog` because it determines permanent deletion vs. canceled history. Only hide the `"Add finished items to inventory?"` fieldset and stock summary lines; `useCancelOrderDialog` already defaults `stockItems` to `[]`.
4. **Preserve recipe costing:** Keep ingredient linking (`RecipeIngredients`, `RecipeEditPage`) fully functional when inventory is hidden; only hide the `"In stock"` / `"Short"` badge in `RecipeMeta` and neutralize `"inventory"` wording in `aria-label` / `sr-only` accessibility text on `RecipeIngredients` and `ReceiptLines`.
5. **Legal transparency:** Keep inventory mentions in `LegalPage.tsx` (since tracking still runs under the hood) and append `(in development)` when `VITE_ENABLE_INVENTORY=false`.
6. **Zero backend changes:** All work stays strictly inside `Neuton-Front/`.

---

## Dependency Graph

```text
Task 1: featureFlags.ts + vite-env.d.ts + .env.example + unit tests
   ├──► Task 2: CatalogPage tabs & deep-link fallback           [parallelizable]
   ├──► Task 3: CancelOrderDialog & OrderCancellation           [parallelizable]
   ├──► Task 4: RecipeMeta, RecipeIngredients & ReceiptLines    [parallelizable]
   ├──► Task 5: LandingPage (Hero, Features, How It Works)      [parallelizable]
   └──► Task 6: LegalPage WIP parenthetical                     [parallelizable]
           │
           ▼
    Checkpoint 2: Full npm run verify + dual build verification
```

---

## Task List

### Phase 1: Foundation
- [x] **Task 1:** Add `isInventoryEnabled()` feature flag helper, Vite env type, `.env.example`, and unit tests

### Phase 2: In-App Inventory Visibility (Vertical Slices)
- [x] **Task 2:** Gate Catalog `Inventory` tab and `/catalog?tab=inventory` fallback
- [x] **Task 3:** Gate Order Cancellation inventory prompt and cancelled-order stock summary
- [x] **Task 4:** Gate Recipe Detail stock badge and Recipe/Receipt screen-reader inventory labels

### Checkpoint 1: In-App Slices Complete
- [x] Focused tests for Tasks 1–4 pass; `npm run check:tokens && npm run typecheck` pass cleanly

### Phase 3: Public & Legal Copy
- [x] **Task 5:** Gate Landing Page marketing copy (Hero, Features, How It Works)
- [x] **Task 6:** Append `(in development)` to Legal Page inventory mentions when disabled

### Checkpoint 2: Complete
- [x] `npm run verify` passes cleanly under default (`VITE_ENABLE_INVENTORY` unset)
- [x] Production build succeeds with `VITE_ENABLE_INVENTORY=false`
- [x] Zero files modified in `Neuton-Back/`
- [x] Ready for PR review

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| `vi.stubEnv` leaks between tests and breaks unrelated suites | Med | Always call `vi.unstubAllEnvs()` in `afterEach` in every test file that stubs `VITE_ENABLE_INVENTORY`. |
| Existing `CatalogTabs` / `CatalogPage` tests assume 3 tabs or query `"Inventory"` | Low | Default is `true`, so existing tests remain green unmodified; new tests explicitly stub `VITE_ENABLE_INVENTORY="false"`. |
| Stale `tab=inventory` URL bookmark or redirect after launch | Med | `CatalogPage.module.ts` validates `requestedTab` against the active visible tabs list and falls back to `"recipes"`, ensuring `useInventory` never fires. |
| Screen-reader or subtle copy leaks `"inventory"` / `"stock"` | Low | Explicit assertions in `RecipeDetailPage`, `ReceiptDetailPage`, `CancelOrderDialog`, `OrderDetailPage`, and `LandingPage` tests check absence of inventory/stock strings when disabled. |

---

## Open Questions

None.
