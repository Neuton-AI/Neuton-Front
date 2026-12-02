/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Colours are RGB channels defined in src/index.css. Wrapping them in
      // rgb(... / <alpha-value>) keeps Tailwind's `/NN` opacity modifiers.
      colors: {
        brand: {
          primary: 'rgb(var(--color-brand-primary) / <alpha-value>)',
          'primary-active': 'rgb(var(--color-brand-primary-active) / <alpha-value>)',
          'primary-disabled': 'rgb(var(--color-brand-primary-disabled) / <alpha-value>)',
          teal: 'rgb(var(--color-brand-teal) / <alpha-value>)',
          'teal-soft': 'rgb(var(--color-brand-teal-soft) / <alpha-value>)',
          'teal-strong': 'rgb(var(--color-brand-teal-strong) / <alpha-value>)',
          amber: 'rgb(var(--color-brand-amber) / <alpha-value>)',
          'amber-soft': 'rgb(var(--color-brand-amber-soft) / <alpha-value>)',
          'amber-strong': 'rgb(var(--color-brand-amber-strong) / <alpha-value>)',
        },
        surface: {
          canvas: 'rgb(var(--color-surface-canvas) / <alpha-value>)',
          soft: 'rgb(var(--color-surface-soft) / <alpha-value>)',
          card: 'rgb(var(--color-surface-card) / <alpha-value>)',
          'cream-strong': 'rgb(var(--color-surface-cream-strong) / <alpha-value>)',
          dark: 'rgb(var(--color-surface-dark) / <alpha-value>)',
          'dark-elevated': 'rgb(var(--color-surface-dark-elevated) / <alpha-value>)',
          'dark-soft': 'rgb(var(--color-surface-dark-soft) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--color-ink) / <alpha-value>)',
          strong: 'rgb(var(--color-ink-strong) / <alpha-value>)',
          body: 'rgb(var(--color-ink-body) / <alpha-value>)',
          muted: 'rgb(var(--color-ink-muted) / <alpha-value>)',
          'muted-soft': 'rgb(var(--color-ink-muted-soft) / <alpha-value>)',
          'on-primary': 'rgb(var(--color-ink-on-primary) / <alpha-value>)',
          'on-dark': 'rgb(var(--color-ink-on-dark) / <alpha-value>)',
          'on-dark-soft': 'rgb(var(--color-ink-on-dark-soft) / <alpha-value>)',
          'on-dark-muted': 'rgb(var(--color-ink-on-dark-muted) / <alpha-value>)',
          'on-brand-soft': 'rgb(var(--color-ink-on-brand-soft) / <alpha-value>)',
          'on-brand-muted': 'rgb(var(--color-ink-on-brand-muted) / <alpha-value>)',
        },
        hairline: {
          DEFAULT: 'rgb(var(--color-hairline) / <alpha-value>)',
          soft: 'rgb(var(--color-hairline-soft) / <alpha-value>)',
        },
        semantic: {
          success: 'rgb(var(--color-semantic-success) / <alpha-value>)',
          'success-soft': 'rgb(var(--color-semantic-success-soft) / <alpha-value>)',
          'success-strong': 'rgb(var(--color-semantic-success-strong) / <alpha-value>)',
          warning: 'rgb(var(--color-semantic-warning) / <alpha-value>)',
          'warning-soft': 'rgb(var(--color-semantic-warning-soft) / <alpha-value>)',
          'warning-strong': 'rgb(var(--color-semantic-warning-strong) / <alpha-value>)',
          error: 'rgb(var(--color-semantic-error) / <alpha-value>)',
          'error-soft': 'rgb(var(--color-semantic-error-soft) / <alpha-value>)',
          'error-strong': 'rgb(var(--color-semantic-error-strong) / <alpha-value>)',
          danger: 'rgb(var(--color-semantic-danger) / <alpha-value>)',
          'danger-hover': 'rgb(var(--color-semantic-danger-hover) / <alpha-value>)',
        },
        neutral: {
          line: 'rgb(var(--color-neutral-line) / <alpha-value>)',
          'line-soft': 'rgb(var(--color-neutral-line-soft) / <alpha-value>)',
          'line-strong': 'rgb(var(--color-neutral-line-strong) / <alpha-value>)',
          tint: 'rgb(var(--color-neutral-tint) / <alpha-value>)',
        },
        // Deleted orders read as inert: the design drains their hue to a cool
        // grey and dims the whole row, so these sit apart from the warm palette.
        deleted: {
          surface: 'rgb(var(--color-deleted-surface) / <alpha-value>)',
          border: 'rgb(var(--color-deleted-border) / <alpha-value>)',
          badge: 'rgb(var(--color-deleted-badge) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        // Design scale lifted from the OpenPencil type ramp.
        eyebrow: ['12px', { lineHeight: '17px', letterSpacing: '1.5px' }],
        label: ['13px', { lineHeight: '18px' }],
        body: ['15px', { lineHeight: '22px' }],
        title: ['36px', { lineHeight: '1.21', letterSpacing: '-0.5px' }],
        'card-value': ['28px', { lineHeight: '34px', letterSpacing: '-0.3px' }],
      },
      borderRadius: {
        card: '12px',
        input: '8px',
        pill: '9999px',
      },
      spacing: {
        nav: '84px',
      },
      maxWidth: {
        shell: '420px',
      },
    },
  },
  plugins: [],
};