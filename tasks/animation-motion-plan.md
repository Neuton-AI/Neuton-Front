# Implementation Plan: Approved Motion & Presence Opportunities

**Task Breakdown:** [tasks/animation-motion-todo.md](./animation-motion-todo.md)  
**Approved report:** `find-animation-opportunities` audit (5 approved opportunities; rejected candidates excluded)

---

## Overview

Add purposeful motion to five surfaces that currently snap in or out: (1) bottom sheets, their drag dismissal physics, and `ConfirmDialog`; (2) the new-order `RecipePicker`; (3) the sync status popup; (4) the allergen suggestions popover; and (5) their shared presence/exit infrastructure. Every exit keeps the component mounted only for the duration of its exit transition, preserves focus/keyboard/scroll-lock/accessibility semantics, animates only `transform`/`translate`/`scale` and `opacity`, and provides a gentle opacity fade under `prefers-reduced-motion: reduce`.

Rejected candidates remain untouched: ProfitChart animation, BottomNav active indicator, Catalog tab content transitions, ingredient row add/remove transitions, and the "Order saved" banner entrance.

---

## Architecture Decisions

1. **Shared presence helper (`src/lib/usePresence.ts`):** A small hook owns `rendered` and `exiting`, schedules a duration fallback, accepts an optional callback to fire after exit, supports early completion from `transitionend`, cancels the exit if reopened, and reacts to parent-driven `open -> false` changes. Route-driven detail sheets need this because the route currently unmounts them immediately; delaying `onClose`/navigation until the exit completes lets every sheet close path animate without rewriting each page.
2. **JS fallback durations match CSS motion tokens:** `src/lib/motion.ts` exports exit durations that are documented beside the `:root` CSS duration tokens. JS fallback timers are required because Vitest runs with `css: false` in jsdom and never fires `transitionend`.
3. **Presence hides exiting UI from assistive tech immediately:** Exiting containers get `aria-hidden="true"`, lose pointer events, and release focus traps/scroll locks at exit start. Logical state (`aria-expanded`, callbacks, focus restoration) updates immediately; only the visual layer remains for the exit.
4. **Motion tokens live in `src/index.css` `:root`:** Use named duration/easing custom properties instead of one-off values, and reference them from `tailwind.config.js` and component CSS. Update `docs/design-tokens.md`; `npm run check:tokens` remains the enforcement gate (no hex or arbitrary static utilities).
5. **Only compositor-friendly properties:** Animate `transform`, `translate`, `scale`, and `opacity` only. Keep `SyncPopup`'s horizontal centering on `transform: translateX(-50%)` and animate `translate`/`scale` as individual transform properties so centering is preserved.
6. **Reduced motion is a gentle fade, not zero motion:** The existing global reduced-motion rule forces durations to `0.01ms !important`; each new motion class gets an explicit unlayered reduced-motion override (same pattern as `.recipe-cost-warning`) with `opacity` fading over ~100-120ms linearly and transform properties set to none.
7. **Sheet drag dismissal:** Keep the existing `> 10%` viewport distance threshold and add release velocity `distance / elapsedMs > 0.11`. Short pulls snap back over 220ms `cubic-bezier(0.23, 1, 0.32, 1)`. Past-threshold releases hand off to the exit transition from the current `--sheet-drag-y` without resetting it. Reduced motion disables drag/snap transitions.

---

## Dependency Graph

```text
Task 1: Motion tokens + usePresence helper + tests
   |
   +--> Task 2: Sheet family exit + drag physics + SwitchShopSheet
   |       |
   |       +--> Task 5: ConfirmDialog exit (shares Sheet/overlay motion CSS)
   |
   +--> Task 3: RecipePicker enter/exit
   +--> Task 4: SyncPopup enter/exit + SyncStatus presence
   +--> Task 6: AllergenSuggestions enter/exit
           |
           v
   Checkpoint 2: Full npm run verify
```

Tasks 3, 4, and 6 are independent after Task 1 and can be implemented in parallel if desired. Task 5 can be done alongside Task 2.

---

## Task List

### Phase 1: Foundation
- [x] **Task 1:** Add motion tokens, shared `usePresence` helper, and unit tests
- [x] **Checkpoint 1:** Token check, focused tests, and typecheck pass

### Phase 2: Sheet Family & ConfirmDialog
- [x] **Task 2:** Add Sheet-family exit animation, scrim fade, and drag velocity/snap-back physics
- [x] **Task 3:** Add ConfirmDialog reverse-entry and exit transitions

### Checkpoint 2: Sheets & Dialogs
- [x] Focused Sheet, SwitchShopSheet, ConfirmDialog, and page tests pass; token check and typecheck pass

### Phase 3: Popovers & Popup
- [x] **Task 4:** Add RecipePicker enter/exit transitions with `@starting-style`
- [x] **Task 5:** Add SyncPopup enter/exit transitions and `SyncStatus` exit presence
- [x] **Task 6:** Add AllergenSuggestions enter/exit transitions with native-dialog backdrop fade

### Checkpoint 3: All Motion Slices Complete
- [x] Focused RecipePicker, SyncPopup, and RecipeEditPage tests pass
- [x] Manual review confirms reduced-motion fallbacks, focus restoration, Escape, scroll lock, and ARIA semantics

### Phase 4: Final Verification
- [x] **Task 7:** Update documentation/tests as needed and run full `npm run verify`

### Checkpoint 4: Complete
- [x] `npm run verify` passes (`check:tokens`, `lint`, `typecheck`, `test`, `build`)
- [x] All acceptance criteria in `tasks/animation-motion-todo.md` checked
- [x] No rejected animation candidates changed
- [x] Ready for review / PR

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Route-driven sheets unmount before exit because `onClose` navigates immediately | High | `Sheet` delays calling `onClose` until presence exit finishes; its `requestClose` owns Escape, scrim, close button, and drag dismissal. |
| Existing tests assert immediate removal/callback or immediate focus return | Med | Exiting UI is immediately `aria-hidden` (role queries return null) and focus traps release at exit start; update callback/DOM-removal assertions to `waitFor` where needed, and add transition-end + fallback-timer tests for `usePresence`. |
| jsdom never fires `transitionend` | Med | `usePresence` always schedules the documented fallback timer; `transitionend` only shortens it in real browsers. |
| Drag handoff resets `--sheet-drag-y` during cleanup | Med | `useSheetDrag` skips reset when dismissing and removes only `data-dragging`; cleanup preserves the drag offset for the exit transition. |
| Global reduced-motion rule zeroes all durations | Med | Add unlayered `@media (prefers-reduced-motion: reduce)` overrides after the global rule with `!important` opacity transitions and `transform/translate/scale: none`. |
| `SyncPopup` centering breaks when animating `transform` | Med | Keep `transform: translateX(-50%)`; animate individual `translate` and `scale` properties plus `opacity`. |
| Native `<dialog>` Escape/backdrop closes before exit animation | Med | Prevent `cancel` default and drive dismissal through presence; keep the dialog mounted while `data-exiting="true"` and fade backdrop opacity. |
| Tests with disabled `open` prop hang on exit | Low | Parent-driven `open -> false` runs the exit without invoking `onClose`; `usePresence` cancels pending exits when reopened. |

---

## Open Questions

None for implementation. (Manual visual verification on a real browser is recommended for native `<dialog>` top-layer and `@starting-style` behavior, including reduced-motion emulation.)
