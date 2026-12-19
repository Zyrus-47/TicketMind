import React from 'react';
import { AppMode } from '../../api/types';
import { useLiveStore } from '../../store/useLiveStore';

interface ModeToggleProps {
  compact?: boolean;
}

export const ModeToggle: React.FC<ModeToggleProps> = ({ compact = false }) => {
  const appMode = useLiveStore((s) => s.appMode);
  const setAppMode = useLiveStore((s) => s.setAppMode);

  const modes: { id: AppMode; label: string }[] = [
    { id: 'live', label: compact ? 'Live' : 'Live AI' },
    { id: 'demo', label: 'Demo' },
  ];

  return (
    <div
      role="group"
      aria-label="Application mode"
      className="inline-flex items-center p-0.5 rounded-btn bg-app border border-subtle text-[11px] shrink-0"
    >
      {modes.map((m) => {
        const active = appMode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => setAppMode(m.id)}
            aria-pressed={active}
            className={`px-2 py-0.5 rounded-[4px] font-medium transition-colors ${
              active
                ? 'bg-hover-strong text-primary border border-subtle'
                : 'text-secondary hover:text-primary border border-transparent'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
};
