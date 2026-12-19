# Tasks: Approved Motion & Presence Opportunities

**Plan:** [tasks/animation-motion-plan.md](./animation-motion-plan.md)

---

## Task 1: Add motion tokens, shared `usePresence` helper, and unit tests

**Description:** Add named motion duration/easing custom properties to `:root` in `src/index.css`, wire existing Tailwind animations to them, update `docs/design-tokens.md`, and create `src/lib/motion.ts` for JS exit-duration fallbacks plus `src/lib/usePresence.ts` for shared enter/exit presence. Cover internal close callbacks, parent-driven `open -> false`, reopen cancellation, transition-end completion, and fallback timing with unit tests.

**Acceptance criteria:**
- [x] `:root` defines named motion duration/easing tokens; `tailwind.config.js` animations and new component CSS consume them instead of one-off literals.
- [x] `docs/design-tokens.md` documents the added motion tokens and duration fallbacks.
- [x] `usePresence(open, exitDuration)` returns `rendered`, `exiting`, `requestClose(onExited?)`, and `finishExit(event?)`; internal close keeps content mounted until exit completes, invokes the callback once, and ignores duplicate close requests.
- [x] Parent `open -> false` exits without invoking the internal callback; reopening during exit cancels the pending timer and keeps the content rendered.
- [x] `transitionend` on the current target finishes early and clears the fallback timer; without it, the fallback timer finishes after `exitDuration`.
- [x] Reduced-motion tokens/overrides are documented and structural CSS is ready for a ~120ms opacity fade with no transform.

**Verification:**
- [x] Tests pass: `npx vitest run src/lib/usePresence.test.ts`
- [x] Token check passes: `npm run check:tokens`
- [x] Typecheck passes: `npm run typecheck`
- [x] Manual check: Confirm no hex literals or arbitrary static utilities were introduced.

**Dependencies:** None

**Files likely touched:**
- `src/index.css`
- `tailwind.config.js`
- `docs/design-tokens.md`
- `src/lib/motion.ts`
- `src/lib/usePresence.ts`
- `src/lib/usePresence.test.ts`

**Estimated scope:** Medium (6 files)

---

## Task 2: Add Sheet-family exit animation, scrim fade, and drag velocity/snap-back physics

**Description:** Use `usePresence` in `Sheet` and `SwitchShopSheet` so closing via Escape, scrim, close button, or drag plays a 220ms sheet exit (`translate: 0 100%; opacity: 0`, `cubic-bezier(0.32, 0.72, 0, 1)`) and 180ms scrim fade before calling `onClose`/navigating. Release focus traps and scroll locks at exit start, hide exiting UI from assistive tech, and keep route-driven detail sheets mounted until exit completes. Update `useSheetDrag` to track elapsed time, dismiss on `distance > 10% viewport` OR `distance / elapsedMs > 0.11`, snap short pulls back over 220ms `cubic-bezier(0.23, 1, 0.32, 1)`, and hand off past-threshold drags from the current `--sheet-drag-y` without resetting it. Add reduced-motion fade fallback.

**Acceptance criteria:**
- [x] `Sheet` and `SwitchShopSheet` stay rendered with `data-exiting="true"` for the exit duration, mark the exiting container `aria-hidden`, disable pointer events, then remove it from the DOM/call `onClose` once.
- [x] Escape, scrim click, close button, and drag handoff all use the same delayed close path; route-driven detail sheets (`RecipeDetailPage`, `OrderDetailPage`, `ReceiptDetailPage`) animate out before route navigation.
- [x] Focus returns to the trigger and background scroll lock is released as soon as exit starts; keyboard/focus traps no longer handle events while exiting.
- [x] Drag release below distance and velocity thresholds resets `--sheet-drag-y` to `0px` and snaps back; release above either threshold keeps the current `--sheet-drag-y` and starts the exit transition.
- [x] Velocity threshold tests use `distance / elapsedMs > 0.11`; slow pulls under 10% stay open and fast short flicks dismiss.
- [x] Reduced motion disables sheet/scrim transform and drag transitions and keeps a ~120ms linear opacity fade on sheet/scrim.

**Verification:**
- [x] Tests pass: `npx vitest run src/components/Sheet/tests/Sheet.test.tsx src/pages/SettingsPage/tests/SwitchShopSheet.test.tsx src/pages/SettingsPage/tests/SettingsHubPage.test.tsx`
- [x] Detail page tests pass: `npx vitest run src/pages/RecipeDetailPage/tests/RecipeDetailPage.test.tsx src/pages/OrderDetailPage/tests/OrderDetailPage.test.tsx src/pages/ReceiptDetailPage/tests/ReceiptDetailPage.test.tsx`
- [x] Token check and typecheck pass: `npm run check:tokens && npm run typecheck`
- [x] Manual check: Drag a sheet slightly and release (snap back), flick it quickly (dismiss from current offset), and close a detail sheet (exit before route change).

**Dependencies:** Task 1

**Files likely touched:**
- `src/index.css`
- `src/components/Sheet/Sheet.tsx`
- `src/components/Sheet/Sheet.module.ts`
- `src/components/Sheet/useSheetDrag.ts`
- `src/components/Sheet/tests/Sheet.test.tsx`
- `src/pages/SettingsPage/components/SwitchShopSheet.tsx`
- `src/pages/SettingsPage/components/SwitchShopSheet.module.ts`
- `src/pages/SettingsPage/tests/SwitchShopSheet.test.tsx`

**Estimated scope:** Large (split into Sheet/drag then SwitchShopSheet/tests commits if needed; each sub-slice is Medium)

---

## Task 3: Add ConfirmDialog reverse-entry and exit transitions

**Description:** Add presence and motion styling to `ConfirmDialog`: enter from `opacity: 0; scale: 0.97` over 180ms `cubic-bezier(0.23, 1, 0.32, 1)`, reverse exit over 180ms, and 180ms scrim fade. Guard close requests while `pending`, release focus trap/scroll lock at exit start, and hide exiting dialog from assistive tech. Keep `onConfirm` behavior unchanged.

**Acceptance criteria:**
- [x] Opening renders the dialog with the reverse `opacity`/`scale` entry and 180ms scrim fade; panel uses `scale: 0.97` -> `1` (no translate entry).
- [x] Escape, scrim click, standard close button, and Cancel button request exit, mark the panel/dialog `data-exiting="true"` and `aria-hidden`, then call `onCancel` once after completion.
- [x] Cancel requests are ignored while `pending` is true; center focus lands on Cancel; focus wraps and scroll lock behaves as before.
- [x] Parent-driven `open -> false` (for example after a successful confirm) plays the exit without calling `onCancel`.
- [x] Reduced motion turns off transform and uses a ~120ms linear opacity fade for panel and scrim.

**Verification:**
- [x] Tests pass: `npx vitest run src/components/ConfirmDialog/tests/ConfirmDialog.test.tsx`
- [x] Related tests pass: `npx vitest run src/pages/NewOrderPage/tests/NewOrderPage.smoke.test.tsx src/pages/OrderDetailPage/tests/OrderDetailPage.test.tsx src/pages/OrderDetailPage/tests/CancelOrderDialog.test.tsx`
- [x] Token check and typecheck pass: `npm run check:tokens && npm run typecheck`
- [x] Manual check: Confirm Escape/scrim/Cancel animate out, nested dialog Escape does not close the sheet behind it, and reduced motion fades without scaling.

**Dependencies:** Task 1 (shares overlay/scrim CSS with Task 2)

**Files likely touched:**
- `src/index.css`
- `src/components/ConfirmDialog/ConfirmDialog.tsx`
- `src/components/ConfirmDialog/ConfirmDialog.module.ts`
- `src/components/ConfirmDialog/tests/ConfirmDialog.test.tsx`
- `src/pages/NewOrderPage/tests/NewOrderPage.smoke.test.tsx`
- `src/pages/OrderDetailPage/tests/OrderDetailPage.test.tsx`

**Estimated scope:** Medium (6 files)

---

## Task 4: Add RecipePicker enter/exit transitions with `@starting-style`

**Description:** Use `usePresence` in `useRecipePicker` so the portal remains mounted for a 120ms exit after logical close (`open` false, `aria-expanded` false, focus restored immediately). Style the panel with `transform-origin: bottom center`, `@starting-style` entry from `opacity: 0; transform: translateY(4px) scale(0.97)` over 160ms, exit to `opacity: 0; transform: scale(0.98)` over 120ms, never `scale(0)`, and reduced-motion 100ms linear opacity fade.

**Acceptance criteria:**
- [x] Opening the picker starts from `opacity: 0; transform: translateY(4px) scale(0.97)` at bottom-center origin and transitions `opacity` and `transform` over 160ms `cubic-bezier(0.23, 1, 0.32, 1)`.
- [x] Closing via Escape, outside click, Tab, or selection sets `aria-expanded="false"`, restores trigger focus immediately, and leaves the panel mounted with `data-exiting="true"` and `aria-hidden="true"` until the 120ms exit completes.
- [x] Exit ends at `opacity: 0; transform: scale(0.98)`; CSS never uses `scale(0)`.
- [x] Reduced motion removes transform and uses a ~100ms linear opacity fade.
- [x] Position calculations stop/clean up on logical close while the panel retains its last inline position during exit.

**Verification:**
- [x] Tests pass: `npx vitest run src/pages/NewOrderPage/components/RecipePicker/RecipePicker.test.tsx src/pages/NewOrderPage/tests/NewOrderPage.smoke.test.tsx`
- [x] Token check and typecheck pass: `npm run check:tokens && npm run typecheck`
- [x] Manual check: Open/close the picker on a short viewport; ensure exit never collapses to zero scale and focus returns to Add item.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/NewOrderPage/components/RecipePicker/RecipePicker.module.ts`
- `src/pages/NewOrderPage/components/RecipePicker/RecipePicker.tsx`
- `src/pages/NewOrderPage/components/RecipePicker/RecipePicker.module.css`
- `src/pages/NewOrderPage/components/RecipePicker/RecipePicker.test.tsx`
- `src/pages/NewOrderPage/NewOrderPage.module.css` (only if layout positioning needs adjustment)

**Estimated scope:** Medium (4-5 files)

---

## Task 5: Add SyncPopup enter/exit transitions and `SyncStatus` exit presence

**Description:** Keep the last sync status mounted for a 140ms exit in `SyncStatus` using `usePresence`, while passing `exiting` state to `SyncPopup`. Animate the popup with `@starting-style` from `opacity: 0; translate: 0 -6px; scale: 0.96` over 180ms `cubic-bezier(0.23, 1, 0.32, 1)`, reverse exit over 140ms, preserve `transform: translateX(-50%)` centering, collapse the expanded toggle instantly on exit, hide exiting popup from assistive tech/pointers, and use 100ms linear opacity fade under reduced motion.

**Acceptance criteria:**
- [x] `SyncPopup` enters from `opacity: 0; translate: 0 -6px; scale: 0.96` over 180ms per property `cubic-bezier(0.23, 1, 0.32, 1)` while keeping `transform: translateX(-50%)` for horizontal centering.
- [x] When `SyncStatus` status becomes null, the last status stays rendered with `data-exiting="true"` and `aria-hidden="true"` for up to 140ms, expanded content collapses immediately, and the popup exits with `opacity: 0; translate: 0 -6px; scale: 0.96` over 140ms.
- [x] Transition end finishes exit early; fallback timer removes the popup when `transitionend` is unavailable.
- [x] Status reappearing during exit cancels the pending unmount and shows the new status.
- [x] Reduced motion removes translate/scale and uses a ~100ms linear opacity fade.

**Verification:**
- [x] Tests pass: `npx vitest run src/features/sync/SyncPopup.test.tsx`
- [x] Typecheck and token check pass: `npm run check:tokens && npm run typecheck`
- [x] Manual check: Trigger offline/error and success states; verify popup stays horizontally centered during enter/exit, expanded actions disappear immediately on exit, and ARIA status announcements remain intact.

**Dependencies:** Task 1

**Files likely touched:**
- `src/index.css`
- `src/features/sync/SyncStatus.tsx`
- `src/features/sync/SyncPopup.tsx`
- `src/features/sync/SyncPopup.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 6: Add AllergenSuggestions enter/exit transitions with native-dialog backdrop fade

**Description:** Drive `<dialog>` presence through `useAllergenPicker` and `AllergenSuggestions`: open starts from `opacity: 0; transform: translateY(-4px) scale(0.96)` at `transform-origin: top center` over 180ms `cubic-bezier(0.23, 1, 0.32, 1)` with `display`/`overlay` `allow-discrete`; backdrop gradient fades over 180ms; Escape/backdrop/selection animate a 180ms exit before unmount while restoring trigger focus immediately. Prevent native `cancel` from closing instantly, and add reduced-motion transform-none 120ms opacity fade.

**Acceptance criteria:**
- [x] Opening shows the popover from `opacity: 0; transform: translateY(-4px) scale(0.96)` with `transform-origin: top center`, 180ms opacity/transform transition, and `@starting-style`; `display` and `overlay` use `allow-discrete`.
- [x] Backdrop gradient fades in/out over 180ms using `opacity` transitions and `allow-discrete` display/overlay.
- [x] Dismissing via selection, Escape (`cancel`), or backdrop click keeps the dialog rendered with `data-exiting="true"` and `aria-hidden="true"` for 180ms, immediately restores trigger focus and updates selection state, then unmounts.
- [x] Native `cancel` is prevented so the exit animation always plays; reopening during exit cancels dismissal and focuses the search input.
- [x] Reduced motion sets transform to none and uses a ~120ms linear opacity fade for dialog and backdrop.

**Verification:**
- [x] Tests pass: `npx vitest run src/pages/RecipeEditPage/tests/RecipeEditPage.test.tsx`
- [x] Token check and typecheck pass: `npm run check:tokens && npm run typecheck`
- [x] Manual check: Keyboard Escape, backdrop click, option selection, and click outside while editing a recipe; verify top-layer position and no focus leak.

**Dependencies:** Task 1

**Files likely touched:**
- `src/pages/RecipeEditPage/components/AllergenPicker/AllergenPicker.module.ts`
- `src/pages/RecipeEditPage/components/AllergenPicker/AllergenPicker.css`
- `src/pages/RecipeEditPage/components/AllergenPicker/AllergenSuggestions/AllergenSuggestions.tsx`
- `src/pages/RecipeEditPage/tests/RecipeEditPage.test.tsx`

**Estimated scope:** Medium (4 files)

---

## Task 7: Update docs/tests and run full verification

**Description:** Sweep remaining tests affected by delayed exits, document motion tokens and behavior in `docs/design-tokens.md` if not fully covered by Task 1, confirm rejected animation candidates were not modified, and run the full repository verification command in the worktree.

**Acceptance criteria:**
- [x] All existing and new tests pass without flaky timer assertions; tests use `waitFor`, transition events, or fake timers intentionally.
- [x] `docs/design-tokens.md` matches the implementation and reduced-motion behavior.
- [x] `npm run verify` passes in full.
- [x] No changes to rejected candidates or unrelated pages.

**Verification:**
- [x] Full verification passes: `npm run verify`
- [x] Review `git diff --stat` and `git status --short` for scoped changes.

**Dependencies:** Tasks 1-6

**Files likely touched:**
- `docs/design-tokens.md`
- Remaining affected `*.test.tsx` files discovered during verification

**Estimated scope:** Small (2-5 files)

---

## Checkpoints

### Checkpoint 1: After Task 1
- [x] `usePresence` tests pass
- [x] `npm run check:tokens && npm run typecheck` pass
- [x] Motion tokens documented

### Checkpoint 2: After Tasks 2-3
- [x] Sheet, SwitchShopSheet, ConfirmDialog, and detail page tests pass
- [x] Escape/nested Escape/focus/scroll-lock semantics verified
- [x] `npm run check:tokens && npm run typecheck` pass

### Checkpoint 3: After Tasks 4-6
- [x] RecipePicker, SyncPopup, and RecipeEditPage tests pass
- [x] Reduced-motion overrides inspected manually in CSS
- [x] `npm run check:tokens && npm run typecheck` pass

### Checkpoint 4: After Task 7
- [x] `npm run verify` passes
- [x] All task criteria checked
- [x] Worktree ready for review
