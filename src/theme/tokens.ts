/**
 * Centralized theme tokens for TicketMind (pure neutral dark palette, zero blue tint).
 * All colors, spacing, radii, icon props, and motion curves are referenced from here
 * and mapped to CSS custom properties in src/index.css.
 */

export const THEME_TOKENS = {
  colors: {
    bgPrimary: 'var(--bg-primary)',
    bgSurface: 'var(--bg-surface)',
    bgElevated: 'var(--bg-elevated)',
    bgHover: 'var(--bg-hover)',
    bgHoverStrong: 'var(--bg-hover-strong)',
    bgButtonSecondary: 'var(--bg-button-secondary)',
    bgButtonPrimary: 'var(--bg-button-primary)',
    textButtonPrimary: 'var(--text-button-primary)',
    borderSubtle: 'var(--border-subtle)',
    borderStrong: 'var(--border-strong)',
    textPrimary: 'var(--text-primary)',
    textSecondary: 'var(--text-secondary)',
    textMuted: 'var(--text-muted)',
    slaHealthyText: 'var(--status-success-text)',
    slaHealthyBg: 'var(--status-success-bg)',
    slaHealthyBorder: 'var(--status-success-border)',
    slaAtRiskText: 'var(--status-warn-text)',
    slaAtRiskBg: 'var(--status-warn-bg)',
    slaAtRiskBorder: 'var(--status-warn-border)',
    slaBreachedText: 'var(--status-danger-text)',
    slaBreachedBg: 'var(--status-danger-bg)',
    slaBreachedBorder: 'var(--status-danger-border)',
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '24px',
    xxl: '32px',
  },
  radii: {
    card: '8px',
    button: '6px',
  },
  icon: {
    size: 16,
    strokeWidth: 1.75,
  },
  motion: {
    ease: [0.4, 0, 0.2, 1] as [number, number, number, number],
    fastSec: 0.15,
    normalSec: 0.25,
    slowSec: 0.3,
    cardStaggerSec: 0.04,
    paneStaggerMs: 850,
    thinkingStageMs: 720,
    itemRevealMinMs: 480,
    itemRevealMaxMs: 680,
    wordStreamMinMs: 65,
    wordStreamMaxMs: 115,
  },
} as const;

export const MOTION_TRANSITIONS = {
  micro: {
    duration: THEME_TOKENS.motion.fastSec,
    ease: THEME_TOKENS.motion.ease,
  },
  panel: {
    duration: THEME_TOKENS.motion.normalSec,
    ease: THEME_TOKENS.motion.ease,
  },
  layout: {
    duration: THEME_TOKENS.motion.slowSec,
    ease: THEME_TOKENS.motion.ease,
  },
} as const;
