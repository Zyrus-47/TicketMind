/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        app: 'var(--bg-primary)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        hover: 'var(--bg-hover)',
        'hover-strong': 'var(--bg-hover-strong)',
        btn: 'var(--bg-button-secondary)',
        'btn-primary': 'var(--bg-button-primary)',
        'btn-primary-text': 'var(--text-button-primary)',
        subtle: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        muted: 'var(--text-muted)',
        danger: {
          text: 'var(--status-danger-text)',
          bg: 'var(--status-danger-bg)',
          border: 'var(--status-danger-border)',
        },
        warn: {
          text: 'var(--status-warn-text)',
          bg: 'var(--status-warn-bg)',
          border: 'var(--status-warn-border)',
        },
        success: {
          text: 'var(--status-success-text)',
          bg: 'var(--status-success-bg)',
          border: 'var(--status-success-border)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      borderRadius: {
        card: 'var(--radius-card)',
        btn: 'var(--radius-btn)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        normal: 'var(--duration-normal)',
        slow: 'var(--duration-slow)',
      },
    },
  },
  plugins: [],
};
