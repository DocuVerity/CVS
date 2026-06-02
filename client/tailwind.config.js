/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        // Tighter than default — modern admin tool feel
        'display-1': ['2rem', { lineHeight: '2.4rem', letterSpacing: '-0.02em', fontWeight: '600' }],
        'display-2': ['1.5rem', { lineHeight: '1.875rem', letterSpacing: '-0.015em', fontWeight: '600' }],
      },
      colors: {
        // Single configurable accent — change here to rebrand without touching components.
        // Default: indigo for confidence + neutrality.
        brand: {
          50:  '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        // Surface tokens — what cards / sidebars / page bg should use.
        // Slate-based but slightly warmer than pure slate for less hospital-like feel.
        surface: {
          base: '#fafafa',     // page background
          card: '#ffffff',     // card background
          muted: '#f5f5f7',    // muted areas (inside cards)
          border: '#e5e7eb',   // standard border
          'border-soft': '#f1f5f9'
        },
        ink: {
          900: '#0f172a',
          700: '#334155',
          500: '#64748b',
          400: '#94a3b8',
          300: '#cbd5e1',
        },
        // Sidebar gets its own near-black with warmth so it pops vs page bg.
        sidebar: {
          bg:    '#0b1220',
          fg:    '#e2e8f0',
          muted: '#94a3b8',
          accent:'#1e293b',
          border:'#1e293b',
        },
      },
      borderRadius: {
        sm: '0.375rem',
        DEFAULT: '0.5rem',
        md: '0.625rem',
        lg: '0.75rem',
        xl: '1rem',
      },
      boxShadow: {
        'soft':    '0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 1px rgba(15, 23, 42, 0.03)',
        'card':    '0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04)',
        'lifted':  '0 4px 16px -4px rgba(15, 23, 42, 0.08), 0 2px 4px rgba(15, 23, 42, 0.05)',
        'modal':   '0 24px 48px -16px rgba(15, 23, 42, 0.25), 0 4px 12px rgba(15, 23, 42, 0.08)',
        'focus':   '0 0 0 3px rgba(99, 102, 241, 0.18)',
      },
      animation: {
        'fade-in': 'fadeIn 200ms ease-out',
        'rise':    'rise 280ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        rise:   { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
      }
    },
  },
  plugins: [],
}
