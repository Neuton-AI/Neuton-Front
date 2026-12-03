/**
 * The two colours that must be handed to the browser as literals, before or
 * outside the stylesheet: `<meta name="theme-color">` and `--app-background`.
 * Each entry names the `:root` token it mirrors so `tokens.test.ts` can fail
 * when the palette and the runtime copy drift apart.
 */
export const RUNTIME_PALETTE = {
  canvas: { hex: '#FAF9F5', variable: '--color-surface-canvas' },
  capture: { hex: '#181715', variable: '--color-surface-dark' },
} as const;
