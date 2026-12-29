import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

const config: Config = {
  content: [
    './src/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
    '../../packages/ui/dist/**/*.{js,mjs}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--tchoply-font-sans)'],
        mono: ['var(--tchoply-font-mono)']
      },
      colors: {
        canvas: 'var(--tchoply-surface-canvas)',
        surface: {
          DEFAULT: 'var(--tchoply-surface-card)',
          muted: 'var(--tchoply-surface-muted)',
          subtle: 'var(--tchoply-surface-subtle)'
        },
        ink: {
          primary: 'var(--tchoply-ink-primary)',
          secondary: 'var(--tchoply-ink-secondary)',
          muted: 'var(--tchoply-ink-muted)',
          inverse: 'var(--tchoply-ink-inverse)'
        },
        brand: {
          DEFAULT: 'var(--tchoply-brand-accent)',
          strong: 'var(--tchoply-brand-accent-strong)',
          soft: 'var(--tchoply-brand-accent-soft)',
          border: 'var(--tchoply-brand-accent-border)'
        },
        line: {
          subtle: 'var(--tchoply-border-subtle)',
          strong: 'var(--tchoply-border-strong)'
        },
        status: {
          success: {
            bg: 'var(--tchoply-status-success-bg)',
            fg: 'var(--tchoply-status-success-fg)',
            border: 'var(--tchoply-status-success-border)'
          },
          warning: {
            bg: 'var(--tchoply-status-warning-bg)',
            fg: 'var(--tchoply-status-warning-fg)',
            border: 'var(--tchoply-status-warning-border)'
          },
          danger: {
            bg: 'var(--tchoply-status-danger-bg)',
            fg: 'var(--tchoply-status-danger-fg)',
            border: 'var(--tchoply-status-danger-border)'
          },
          info: {
            bg: 'var(--tchoply-status-info-bg)',
            fg: 'var(--tchoply-status-info-fg)',
            border: 'var(--tchoply-status-info-border)'
          },
          neutral: {
            bg: 'var(--tchoply-status-neutral-bg)',
            fg: 'var(--tchoply-status-neutral-fg)',
            border: 'var(--tchoply-status-neutral-border)'
          }
        },
        // Tokens sémantiques shadcn/ui alignés sur les mêmes variables CSS
        background: 'var(--tchoply-surface-canvas)',
        foreground: 'var(--tchoply-ink-primary)',
        card: {
          DEFAULT: 'var(--tchoply-surface-card)',
          foreground: 'var(--tchoply-ink-primary)'
        },
        popover: {
          DEFAULT: 'var(--tchoply-surface-card)',
          foreground: 'var(--tchoply-ink-primary)'
        },
        primary: {
          DEFAULT: 'var(--tchoply-brand-accent)',
          foreground: 'var(--tchoply-ink-inverse)'
        },
        secondary: {
          DEFAULT: 'var(--tchoply-surface-muted)',
          foreground: 'var(--tchoply-ink-primary)'
        },
        muted: {
          DEFAULT: 'var(--tchoply-surface-muted)',
          foreground: 'var(--tchoply-ink-secondary)'
        },
        accent: {
          DEFAULT: 'var(--tchoply-brand-accent-soft)',
          foreground: 'var(--tchoply-brand-accent-strong)'
        },
        destructive: {
          DEFAULT: 'var(--tchoply-status-danger-fg)',
          foreground: 'var(--tchoply-ink-inverse)'
        },
        border: 'var(--tchoply-border-subtle)',
        input: 'var(--tchoply-border-strong)',
        ring: 'var(--tchoply-brand-accent)'
      },
      borderRadius: {
        sm: 'var(--tchoply-radius-sm)',
        md: 'var(--tchoply-radius-md)',
        lg: 'var(--tchoply-radius-lg)',
        xl: 'var(--tchoply-radius-xl)'
      },
      boxShadow: {
        card: 'var(--tchoply-shadow-sm)',
        popover: 'var(--tchoply-shadow-md)',
        modal: 'var(--tchoply-shadow-lg)'
      }
    }
  },
  plugins: [tailwindcssAnimate]
};

export default config;
