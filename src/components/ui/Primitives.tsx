import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { PaneRunStatus, SlaState, TicketStatus, ToastItem } from '../../data/types';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../../theme/tokens';

export const SkeletonBlock: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="space-y-2 py-1" aria-label="Loading agent output">
    {Array.from({ length: lines }).map((_, idx) => (
      <div
        key={idx}
        className={`h-3 rounded bg-elevated animate-skeleton ${
          idx === lines - 1 ? 'w-3/5' : idx % 2 === 0 ? 'w-full' : 'w-5/6'
        }`}
      />
    ))}
  </div>
);

export const AgentStatusDot: React.FC<{ status: PaneRunStatus }> = ({ status }) => {
  if (status === 'running') {
    return (
      <span
        className="w-2 h-2 rounded-full bg-primary animate-agent-dot shrink-0"
        title="Running"
      />
    );
  }
  if (status === 'done') {
    return (
      <span
        className="w-2 h-2 rounded-full bg-secondary shrink-0"
        title="Done"
      />
    );
  }
  return (
    <span
      className="w-2 h-2 rounded-full bg-subtle shrink-0"
      title="Idle"
    />
  );
};

export const SlaIndicator: React.FC<{
  state: SlaState;
  text: string;
}> = ({ state, text }) => {
  const dotClass =
    state === 'Breached'
      ? 'bg-danger-text'
      : state === 'At risk'
      ? 'bg-warn-text'
      : 'bg-success-text';

  const textClass =
    state === 'Breached'
      ? 'text-danger-text'
      : state === 'At risk'
      ? 'text-warn-text'
      : 'text-secondary';

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={`${state}-${text}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={MOTION_TRANSITIONS.micro}
        className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${textClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        <span>
          {state}, {text}
        </span>
      </motion.span>
    </AnimatePresence>
  );
};

export const StatusPill: React.FC<{ status: TicketStatus }> = ({ status }) => {
  const styleMap: Record<TicketStatus, string> = {
    New: 'bg-elevated text-primary border-subtle',
    Open: 'bg-elevated text-primary border-subtle',
    Pending: 'bg-warn-bg text-warn-text border-warn-border',
    Escalated: 'bg-danger-bg text-danger-text border-danger-border',
    Resolved: 'bg-success-bg text-success-text border-success-border',
    Closed: 'bg-surface text-secondary border-subtle',
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={status}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={MOTION_TRANSITIONS.micro}
        className={`inline-flex items-center px-2 py-0.5 rounded-btn border text-xs font-medium ${styleMap[status]}`}
      >
        {status}
      </motion.span>
    </AnimatePresence>
  );
};

export const ModalShell: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, subtitle, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MOTION_TRANSITIONS.layout}
            onClick={onClose}
            className="absolute inset-0 bg-app/80"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={MOTION_TRANSITIONS.layout}
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-card bg-elevated border border-subtle p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-primary">{title}</h3>
                {subtitle && <p className="text-xs text-secondary mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
              >
                <X
                  size={THEME_TOKENS.icon.size}
                  strokeWidth={THEME_TOKENS.icon.strokeWidth}
                />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const ToastStack: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => (
  <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 left-3 sm:left-auto z-50 flex flex-col gap-2 pointer-events-none">
    <AnimatePresence>
      {toasts.map((toast) => (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.97 }}
          transition={MOTION_TRANSITIONS.panel}
          className="pointer-events-auto flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-card bg-elevated border border-subtle text-xs text-primary min-w-[220px]"
        >
          <span>{toast.text}</span>
          <div className="flex items-center gap-2">
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.();
                  onDismiss(toast.id);
                }}
                className="text-xs font-medium text-primary underline hover:text-secondary"
              >
                {toast.undoLabel || 'Undo'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-secondary hover:text-primary"
            >
              <X size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            </button>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
);
