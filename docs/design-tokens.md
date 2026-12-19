# Design tokens

Every colour in Neuton-Front resolves from one place: the CSS custom properties declared on `:root` in `src/index.css`, exposed to Tailwind in `tailwind.config.js`. Every static size resolves from the scales in `tailwind.config.js`.

Do not write a hex value in a component. Use a Tailwind utility (`bg-surface-dark`, `text-ink-muted`, `border-semantic-error/30`), a `var(--color-…)` in hand-written CSS, or a component-local variable when the shade belongs to one surface. Do not write a static size either: use `text-body`, `rounded-card`, `shadow-dialog`, `h-18`, and so on. `npm run verify` enforces both.

Token tests check the current stylesheet declarations, Tailwind mappings, and PWA colors. The migration tables below record earlier color assignments for reference.

## How colour works here

Colours are stored as **space-separated RGB channels**, not hex:

```css
:root {
  --color-surface-dark: 24 23 21;      /* #181715 */
  --color-brand-primary: 204 120 92;   /* #CC785C */
}
```

`tailwind.config.js` wraps each one as `rgb(var(--color-…) / <alpha-value>)`, so Tailwind's opacity modifiers keep working:

```html
<div class="bg-surface-dark/45">          <!-- rgb(24 23 21 / 0.45) -->
<p class="border-semantic-error/30">      <!-- rgb(198 69 69 / 0.3) -->
```

Storing an opaque `var()` would break every `/NN` modifier, so the channel format is required. The same format makes a future dark theme a matter of overriding the variables.

To read a token from JavaScript or an SVG attribute, use `rgb(var(--color-…))`, or map the colour to `currentColor` plus a `text-*` class.

## Global tokens

47 tokens across seven groups. Each row is one entry in `theme.extend.colors`.

| Tailwind key | CSS variable | Hex | Channels |
|---|---|---|---|
| `brand.primary` | `--color-brand-primary` | `#CC785C` | `204 120 92` |
| `brand.primary-active` | `--color-brand-primary-active` | `#A9583E` | `169 88 62` |
| `brand.primary-disabled` | `--color-brand-primary-disabled` | `#E6DFD8` | `230 223 216` |
| `brand.teal` | `--color-brand-teal` | `#5DB8A6` | `93 184 166` |
| `brand.teal-soft` | `--color-brand-teal-soft` | `#D8EFE8` | `216 239 232` |
| `brand.teal-strong` | `--color-brand-teal-strong` | `#225D51` | `34 93 81` |
| `brand.amber` | `--color-brand-amber` | `#E8A55A` | `232 165 90` |
| `brand.amber-soft` | `--color-brand-amber-soft` | `#F3E9D8` | `243 233 216` |
| `brand.amber-strong` | `--color-brand-amber-strong` | `#795027` | `121 80 39` |
| `surface.canvas` | `--color-surface-canvas` | `#FAF9F5` | `250 249 245` |
| `surface.soft` | `--color-surface-soft` | `#F5F0E8` | `245 240 232` |
| `surface.card` | `--color-surface-card` | `#EFE9DE` | `239 233 222` |
| `surface.cream-strong` | `--color-surface-cream-strong` | `#E8E0D2` | `232 224 210` |
| `surface.dark` | `--color-surface-dark` | `#181715` | `24 23 21` |
| `surface.dark-elevated` | `--color-surface-dark-elevated` | `#252320` | `37 35 32` |
| `surface.dark-soft` | `--color-surface-dark-soft` | `#1F1E1B` | `31 30 27` |
| `ink` | `--color-ink` | `#141413` | `20 20 19` |
| `ink.strong` | `--color-ink-strong` | `#252523` | `37 37 35` |
| `ink.body` | `--color-ink-body` | `#3D3D3A` | `61 61 58` |
| `ink.muted` | `--color-ink-muted` | `#6C6A64` | `108 106 100` |
| `ink.muted-soft` | `--color-ink-muted-soft` | `#8E8B82` | `142 139 130` |
| `ink.on-primary` | `--color-ink-on-primary` | `#FFFFFF` | `255 255 255` |
| `ink.on-dark` | `--color-ink-on-dark` | `#FAF9F5` | `250 249 245` |
| `ink.on-dark-soft` | `--color-ink-on-dark-soft` | `#A09D96` | `160 157 150` |
| `ink.on-dark-muted` | `--color-ink-on-dark-muted` | `#C9C6BE` | `201 198 190` |
| `ink.on-brand-soft` | `--color-ink-on-brand-soft` | `#FBEEE8` | `251 238 232` |
| `ink.on-brand-muted` | `--color-ink-on-brand-muted` | `#F3DDD3` | `243 221 211` |
| `hairline` | `--color-hairline` | `#E6DFD8` | `230 223 216` |
| `hairline.soft` | `--color-hairline-soft` | `#EBE6DF` | `235 230 223` |
| `semantic.success` | `--color-semantic-success` | `#5DB872` | `93 184 114` |
| `semantic.success-soft` | `--color-semantic-success-soft` | `#E7F0E7` | `231 240 231` |
| `semantic.success-strong` | `--color-semantic-success-strong` | `#2F8F4E` | `47 143 78` |
| `semantic.warning` | `--color-semantic-warning` | `#D4A017` | `212 160 23` |
| `semantic.warning-soft` | `--color-semantic-warning-soft` | `#FEF3C7` | `254 243 199` |
| `semantic.warning-strong` | `--color-semantic-warning-strong` | `#A94D42` | `169 77 66` |
| `semantic.error` | `--color-semantic-error` | `#C64545` | `198 69 69` |
| `semantic.error-soft` | `--color-semantic-error-soft` | `#F6DEDA` | `246 222 218` |
| `semantic.error-strong` | `--color-semantic-error-strong` | `#A63B3B` | `166 59 59` |
| `semantic.danger` | `--color-semantic-danger` | `#9F3734` | `159 55 52` |
| `semantic.danger-hover` | `--color-semantic-danger-hover` | `#A8413D` | `168 65 61` |
| `neutral.line` | `--color-neutral-line` | `#D8CFC3` | `216 207 195` |
| `neutral.line-soft` | `--color-neutral-line-soft` | `#DCD3C6` | `220 211 198` |
| `neutral.line-strong` | `--color-neutral-line-strong` | `#B5A99A` | `181 169 154` |
| `neutral.tint` | `--color-neutral-tint` | `#E6E0D3` | `230 224 211` |
| `deleted.surface` | `--color-deleted-surface` | `#F3F4F6` | `243 244 246` |
| `deleted.border` | `--color-deleted-border` | `#C9C7C1` | `201 199 193` |
| `deleted.badge` | `--color-deleted-badge` | `#E5E1D8` | `229 225 216` |

## Legacy colour disposition

All 66 unique hex values found before the migration, with where each one landed. Counts are source occurrences. `#184` in `AllergenPicker.module.ts` is a GitHub issue reference, not a colour, so it is excluded.

| Hex | Uses | Disposition | Token | Representative files |
|---|---|---|---|---|
| `#FAF9F5` | 26 | Existing token | `surface.canvas` / `ink.on-dark` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>+8 more |
| `#A09D96` | 21 | Existing token | `ink.on-dark-soft` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`features/pwa/InstallApp.tsx`<br>`pages/CapturePage/CapturePage.css`<br>+5 more |
| `#141413` | 16 | Existing token | `ink` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>+6 more |
| `#CC785C` | 13 | Existing token | `brand.primary` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>`pages/CapturePage/CapturePage.css`<br>+1 more |
| `#252320` | 11 | Existing token | `surface.dark-elevated` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`features/pwa/InstallApp.tsx`<br>+3 more |
| `#181715` | 10 | Existing token | `surface.dark` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`features/pwa/InstallApp.tsx`<br>+3 more |
| `#6C6A64` | 9 | Existing token | `ink.muted` | `components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>`index.css`<br>`pages/CatalogPage/components/CatalogCard.css`<br>+2 more |
| `#E6DFD8` | 8 | Existing token | `hairline` / `brand.primary-disabled` | `components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>`index.css`<br>`pages/DashboardPage/components/DashboardHeader/DashboardHeader.tsx` |
| `#FFF` | 6 | Tailwind white | Tailwind `white` | `index.css`<br>`pages/CapturePage/CapturePage.css`<br>`pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css` |
| `#A63B3B` | 5 | New global token | `semantic.error-strong` | `components/VerificationStatus/VerificationStatus.tsx`<br>`pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css`<br>`pages/OrderDetailPage/components/OrderActions/OrderActions.tsx`<br>+1 more |
| `#A9583E` | 5 | Existing token | `brand.primary-active` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>`pages/CatalogPage/components/CatalogCard.css` |
| `#E8A55A` | 5 | Existing token | `brand.amber` | `pages/DashboardPage/components/ProfitChart/ProfitChart.tsx`<br>`pages/LandingPage/components/LandingPreview/LandingPreview.tsx` |
| `#EFE9DE` | 5 | Existing token | `surface.card` | `components/BarcodeScanner/BarcodeScanner.tsx`<br>`components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx`<br>`pages/CatalogPage/components/CatalogCard.css`<br>+1 more |
| `#C64545` | 4 | Existing token | `semantic.error` | `index.css`<br>`pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css` |
| `#C9C6BE` | 3 | New global token | `ink.on-dark-muted` | `pages/LandingPage/components/LandingFeatures/LandingFeatures.tsx`<br>`pages/LandingPage/components/LandingPricing/LandingPricing.tsx` |
| `#F6DEDA` | 3 | New global token | `semantic.error-soft` | `components/VerificationStatus/VerificationStatus.tsx`<br>`pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css`<br>`pages/OrderDetailPage/components/OrderActions/OrderActions.tsx` |
| `#14141324` | 2 | Alpha variant | `ink` / 14% | `index.css`<br>`pages/NewOrderPage/components/RecipePicker/RecipePicker.module.css` |
| `#1F1E1B` | 2 | Existing token | `surface.dark-soft` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx`<br>`pages/CapturePage/CapturePage.css` |
| `#225D51` | 2 | New global token | `brand.teal-strong` | `pages/OrderDetailPage/components/CancelOrderDialog/CancelOrderDialog.tsx`<br>`pages/OrderDetailPage/components/OrderCancellation/OrderCancellation.tsx` |
| `#2F2D29` | 2 | Component-local | `--barcode-divider` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#3D3D3A` | 2 | Existing token | `ink.body` | `index.css`<br>`pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css` |
| `#5DB8A6` | 2 | Existing token | `brand.teal` | `pages/CatalogPage/components/CatalogStatusTag/CatalogStatusTag.css`<br>`pages/DashboardPage/components/ProfitPanel/ProfitPanel.tsx` |
| `#F3DDD3` | 2 | New global token | `ink.on-brand-muted` | `pages/LandingPage/components/LandingFeatures/LandingFeatures.tsx`<br>`pages/LandingPage/components/LandingHero/LandingHero.tsx` |
| `#F5F0E8` | 2 | Existing token | `surface.soft` | `components/BarcodeScanner/components/ManualProductForm/ManualProductForm.tsx` |
| `#FEF3C7` | 2 | New global token | `semantic.warning-soft` | `components/ConfirmDialog/ConfirmDialog.tsx`<br>`pages/ProfilePage/components/ShopTab/DeleteShopDialog.tsx` |
| `#1413131F` | 1 | Alpha variant | `ink` / 12% (shadow) | `features/pwa/InstallApp.tsx` |
| `#14131347` | 1 | Alpha variant | `ink` / 28% (shadow) | `features/pwa/InstallApp.tsx` |
| `#1414130F` | 1 | Alpha variant | `ink` / 6% | `pages/RecipeEditPage/components/AllergenPicker/AllergenSuggestions/AllergenSuggestions.tsx` |
| `#1414131A` | 1 | Alpha variant | `ink` / 10% | `index.css` |
| `#14141326` | 1 | Alpha variant | `ink` / 15% | `pages/NewOrderPage/components/UnavailableItemsDialog/UnavailableItemsDialog.tsx` |
| `#14141329` | 1 | Alpha variant | `ink` / 16% | `pages/RecipeEditPage/components/AllergenPicker/AllergenSuggestions/AllergenSuggestions.tsx` |
| `#14141366` | 1 | Alpha variant | `ink` / 40% | `pages/NewOrderPage/components/UnavailableItemsDialog/UnavailableItemsDialog.tsx` |
| `#1A1917` | 1 | Component-local | `--barcode-input` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#211F1D` | 1 | Component-local | `--barcode-disabled` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#242220` | 1 | Component-local | `--barcode-border` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#2A2723` | 1 | Component-local | `--capture-surface` | `pages/CapturePage/CapturePage.css` |
| `#2B2926` | 1 | Component-local | `--capture-text` | `pages/CapturePage/CapturePage.css` |
| `#2F8F4E` | 1 | New global token | `semantic.success-strong` | `index.css` |
| `#382720` | 1 | Component-local | `--barcode-error-bg` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#3B3833` | 1 | Component-local | `--capture-border` | `pages/CapturePage/CapturePage.css` |
| `#5DB87238` | 1 | Alpha variant | `semantic.success` / 22% | `index.css` |
| `#795027` | 1 | New global token | `brand.amber-strong` | `pages/ProfilePage/components/ShopTeam/ShopTeam.tsx` |
| `#9A3412` | 1 | Consolidated | `semantic.danger` (was a one-off darker red) | `pages/ProfilePage/components/ShopTab/DeleteShopDialog.tsx` |
| `#9F3734` | 1 | New global token | `semantic.danger` | `components/ConfirmDialog/ConfirmDialog.tsx` |
| `#A8413D` | 1 | New global token | `semantic.danger-hover` | `components/ConfirmDialog/ConfirmDialog.tsx` |
| `#A94D42` | 1 | New global token | `semantic.warning-strong` | `pages/NewOrderPage/NewOrderPage.module.css` |
| `#B03C3C` | 1 | Consolidated | `semantic.danger-hover` | `components/ConfirmDialog/ConfirmDialog.tsx` |
| `#B5A99A` | 1 | New global token | `neutral.line-strong` | `pages/NewOrderPage/NewOrderPage.module.css` |
| `#C6454524` | 1 | Alpha variant | `semantic.error` / 14% | `index.css` |
| `#CC785C29` | 1 | Alpha variant | `brand.primary` / 16% | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#CC785C8C` | 1 | Alpha variant | `brand.primary` / 55% | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#D8CFC3` | 1 | New global token | `neutral.line` | `pages/NewOrderPage/components/RecipePicker/RecipePicker.module.css` |
| `#D8EFE8` | 1 | New global token | `brand.teal-soft` | `pages/OrderDetailPage/components/OrderCancellation/OrderCancellation.tsx` |
| `#DCD3C6` | 1 | New global token | `neutral.line-soft` | `pages/NewOrderPage/NewOrderPage.module.css` |
| `#E4D8C2` | 1 | Component-local | `--capture-card-back` | `pages/CapturePage/CapturePage.css` |
| `#E6E0D3` | 1 | New global token | `neutral.tint` | `index.css` |
| `#E7F0E7` | 1 | New global token | `semantic.success-soft` | `pages/ProfilePage/components/ShopTeam/InviteTeammateSheet.tsx` |
| `#E8A48C` | 1 | Component-local | `--barcode-accent-soft` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#E8E0D2` | 1 | Existing token | `surface.cream-strong` | `pages/DashboardPage/components/DashboardMetrics/DashboardMetrics.tsx` |
| `#F2AD94` | 1 | Component-local | `--barcode-accent-strong` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#F2EEE4` | 1 | Component-local | `--capture-card-surface` | `pages/CapturePage/CapturePage.css` |
| `#F3E9D8` | 1 | New global token | `brand.amber-soft` | `pages/ProfilePage/components/ShopTeam/ShopTeam.tsx` |
| `#F7D2C6` | 1 | Component-local | `--barcode-error-text` | `components/BarcodeScanner/components/BarcodeCamera/BarcodeCamera.tsx` |
| `#FAF9F5D1` | 1 | Alpha variant | `surface.canvas` / 82% | `pages/RecipeEditPage/components/AllergenPicker/AllergenPicker.css` |
| `#FBEEE8` | 1 | New global token | `ink.on-brand-soft` | `pages/LandingPage/components/LandingFeatures/LandingFeatures.tsx` |
| `#FFFFFF` | 1 | Tailwind white | Tailwind `white` (`ink.on-primary`) | `pages/ProfilePage/components/ShopTab/DeleteShopDialog.tsx` |

### Alpha variants

The 13 eight-digit values are not new tokens. Each is the same hue at a fixed opacity and becomes a `/NN` modifier or an explicit `rgb(var(--color-…) / a)` in CSS. Use the exact percentage where rounding would be visible.

| Legacy value | Replacement |
|---|---|
| `#14141324` | `ink` / 14% |
| `#14141329` | `ink` / 16% |
| `#14141326` | `ink` / 15% |
| `#1414131A` | `ink` / 10% |
| `#1414130F` | `ink` / 6% |
| `#14141366` | `ink` / 40% |
| `#14131347` | `ink` / 28% (shadow) |
| `#1413131F` | `ink` / 12% (shadow) |
| `#CC785C29` | `brand.primary` / 16% |
| `#CC785C8C` | `brand.primary` / 55% |
| `#FAF9F5D1` | `surface.canvas` / 82% |
| `#5DB87238` | `semantic.success` / 22% |
| `#C6454524` | `semantic.error` / 14% |

## Component-local variables

Thirteen shades belong to one surface only and stay out of the global palette. Declare them on the component's root class so they inherit into that subtree. They use the same channel format as the global tokens — `--capture-card-surface: 242 238 228;` used as `rgb(var(--capture-card-surface))` — so no hex appears in a stylesheet.

| Variable | Hex | Owner | Purpose |
|---|---|---|---|
| `--barcode-divider` | `#2F2D29` | BarcodeCamera | Scan-frame divider |
| `--barcode-border` | `#242220` | BarcodeCamera | Field border |
| `--barcode-input` | `#1A1917` | BarcodeCamera | Input background |
| `--barcode-disabled` | `#211F1D` | BarcodeCamera | Disabled control |
| `--barcode-error-bg` | `#382720` | BarcodeCamera | Error pill background |
| `--barcode-error-text` | `#F7D2C6` | BarcodeCamera | Error pill text |
| `--barcode-accent-soft` | `#E8A48C` | BarcodeCamera | Accent icon |
| `--barcode-accent-strong` | `#F2AD94` | BarcodeCamera | Accent text |
| `--capture-card-surface` | `#F2EEE4` | CapturePage | Stacked photo card |
| `--capture-card-back` | `#E4D8C2` | CapturePage | Rotated back card |
| `--capture-text` | `#2B2926` | CapturePage | Small file-card text |
| `--capture-border` | `#3B3833` | CapturePage | Dialog border |
| `--capture-surface` | `#2A2723` | CapturePage | Preview surface |

## Type, radius, shadow and spacing scales

The same single-source rule applies to size. `tailwind.config.js` defines the only static values the app may render; a component uses the named utility.

| Group | Utilities | Notes |
|---|---|---|
| Font family | `font-display`, `font-sans`, `font-mono` | `font-display` is Cormorant Garamond. |
| Font size | `text-eyebrow`, `text-label`, `text-body`, `text-title`, `text-card-value`, plus `text-11` … `text-56` | Numeric keys are the pixel size. |
| Line height | `leading-16` … `leading-54`, `leading-1.2` … `leading-1.5`, `leading-140`, `leading-155` | Keys are the pixel value, a unitless ratio, or the percentage. |
| Letter spacing | `tracking-caps`, `tracking-caps-sm`, `tracking-barcode`, `tracking-display`, `tracking-display-sm`, `tracking-display-xs`, `tracking-heading`, `tracking-heading-sm`, `tracking-heading-xs`, `tracking-pill`, `tracking-eyebrow` | |
| Radius | `rounded-chip`, `rounded-input`, `rounded-badge`, `rounded-control`, `rounded-card`, `rounded-panel`, `rounded-dialog`, `rounded-device`, `rounded-sheet`, `rounded-pill` | |
| Shadow | `shadow-brand-sm`, `shadow-brand`, `shadow-glow`, `shadow-focus-ring`, `shadow-dialog`, `shadow-sheet`, `shadow-popover`, `shadow-modal`, `shadow-menu` | Each is built from `rgb(var(--color-…) / a)`, so it stays themeable. |
| Spacing | Quarter-rem numeric steps (`h-18` = 72px), fractional steps (`h-4.5` = 18px), plus `nav` | Fractional keys preserve the exact pre-migration pixel value. |
| Max width | `max-w-shell`, `max-w-dialog`, `max-w-dialog-sm`, `max-w-popover`, `max-w-frame`, `max-w-stage`, `max-w-card` | |
| Grid | `grid-cols-nav`, `grid-cols-summary`, `grid-cols-cancel-option` | |
| Motion | `animate-fade-in`, `animate-sheet-in`, `animate-sheet-in-fast` | Durations and easings resolve from the `--motion-*` tokens below. |
| Breakpoints | `xs` = 360px | |

### Motion tokens

Motion timing lives in `:root` in `src/index.css` so CSS transitions and animations share one scale. `src/lib/motion.ts` mirrors the exit durations for the JS fallback timers used when `transitionend` is unavailable (for example in jsdom tests).

| Token | Value | Used for |
|---|---|---|
| `--motion-duration-fade` | `200ms` | Generic scrim fade-in |
| `--motion-duration-picker-in` | `160ms` | Recipe picker entry |
| `--motion-duration-picker-out` | `120ms` | Recipe picker exit |
| `--motion-duration-popover-in` | `180ms` | Sync popup and allergen popover entry |
| `--motion-duration-popover-out` | `140ms` | Sync popup exit |
| `--motion-duration-dialog` | `180ms` | ConfirmDialog entry/exit and `animate-sheet-in-fast` |
| `--motion-duration-sheet-in` | `260ms` | Sheet entry |
| `--motion-duration-sheet-out` | `220ms` | Sheet and drag-dismiss exit |
| `--motion-duration-scrim-out` | `180ms` | Sheet/ConfirmDialog scrim exit |
| `--motion-duration-allergen-out` | `180ms` | Allergen popover exit |
| `--motion-duration-reduced` | `120ms` | Gentle reduced-motion opacity fade (sheets, dialogs, allergens) |
| `--motion-duration-reduced-fast` | `100ms` | Gentle reduced-motion opacity fade (picker, sync popup) |
| `--motion-ease-fade` | `ease-out` | Generic scrim fade-in |
| `--motion-ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Standard enter/exit, snap-back, reduced-motion replacement |
| `--motion-ease-sheet` | `cubic-bezier(0.32, 0.72, 0, 1)` | Bottom-sheet entry and exit |

Reduced motion never removes feedback completely: the global rule shortens durations to `0.01ms`, and each animated surface overrides it with an unlayered `@media (prefers-reduced-motion: reduce)` rule that keeps a ~100-120ms linear opacity fade and disables transforms.

### Arbitrary values

`npm run verify` fails on `utility-[value]` outside the allowlist. Only values that depend on runtime layout are allowed:

- `var(…)`, `calc(…)`, `min(…)`, `max(…)`, `clamp(…)`
- percentages, `dvh`/`vh`/`vw`, `ch`, `rem`/`em`, `fr`
- arbitrary variants such as `has-[:checked]`

Everything static belongs in `tailwind.config.js`. If a one-off is genuinely new, add a named scale entry so the next component reuses it instead of inventing another number.

### Focus visibility

`src/index.css` supplies one global `:focus-visible` outline. Interactive components must not suppress it with `outline-none` or `outline: none`; only programmatically focused headings keep a documented opt-out.

## Where hex is still allowed

These locations use literal colours for declarations or for consumers that read them before or outside CSS.

| Location | Why |
|---|---|
| The `:root` block in `src/index.css` | This is the definition itself. |
| `src/design/palette.ts` | Provides literal values for the runtime theme color and app background. The token test checks both against `:root`. |
| `index.html` | Static `theme-color` meta, rendered before any stylesheet. |
| `vite.config.ts` | PWA manifest `background_color` / `theme_color`, resolved at build time. |

Everything else is checked by `scripts/check-design-tokens.mjs`.

## Changing a token

1. Edit the channel triplet in `src/index.css`.
2. Update the token table above and any literal copies of the changed colour. The canvas token also supplies the static theme meta tag and both manifest colours.
3. Run `npm test -- src/design/tokens.test.ts` and `npm run check:tokens`.
