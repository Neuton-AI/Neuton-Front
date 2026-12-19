/**
 * Mirrors the exit durations declared in src/index.css (:root --motion-* tokens).
 * JS fallback timers need the same numbers because Vitest runs with `css: false`
 * and jsdom never fires `transitionend`.
 */
export const MOTION_EXIT_MS = {
  sheet: 220,
  dialog: 180,
  picker: 120,
  syncPopup: 140,
  allergen: 180,
} as const;
