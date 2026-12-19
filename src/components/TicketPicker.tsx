import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, BarChart2, User } from 'lucide-react';
import { INTENT_LABELS, ROLE_META } from '../data/seed';
import { RoleId } from '../data/types';
import { useOpsStore } from '../store/useOpsStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import { ModeToggle } from './ui/ModeToggle';
import { SlaIndicator } from './ui/Primitives';

export const TicketPicker: React.FC = () => {
  const ticketIds = useOpsStore((s) => s.ticketIds);
  const tickets = useOpsStore((s) => s.tickets);
  const agentOutputs = useOpsStore((s) => s.agentOutputs);
  const role = useOpsStore((s) => s.role);
  const selectTicket = useOpsStore((s) => s.selectTicket);
  const setRole = useOpsStore((s) => s.setRole);
  const setInsightsOpen = useOpsStore((s) => s.setInsightsOpen);
  const emQueue = useOpsStore((s) => s.emQueue);

  const visibleTicketIds = ticketIds;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={MOTION_TRANSITIONS.panel}
      className="flex-1 h-full overflow-y-auto bg-app flex flex-col justify-between p-4 sm:p-6 md:p-10"
    >
      {/* Top Bar */}
      <div className="max-w-4xl w-full mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-2 text-xs text-secondary">
            <span className="font-semibold text-primary">TicketMind</span>
            <span>·</span>
            <span>Demo mode (static data)</span>
          </div>

          {/* Role Switcher - Mobile View */}
          <div className="sm:hidden inline-flex items-center gap-1.5 px-2 py-1 rounded-btn bg-surface border border-subtle text-xs text-secondary">
            <User size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <select
              id="picker-role-select-mobile"
              value={role}
              onChange={(e) => setRole(e.target.value as RoleId)}
              className="bg-transparent text-primary text-xs font-medium focus:outline-none cursor-pointer max-w-[120px] truncate"
            >
              {(Object.keys(ROLE_META) as RoleId[]).map((rKey) => (
                <option key={rKey} value={rKey} className="bg-elevated text-primary">
                  {ROLE_META[rKey].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <ModeToggle />

          {/* Role Switcher - Desktop View */}
          <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-xs text-secondary">
            <User size={THEME_TOKENS.icon.size} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <label htmlFor="picker-role-select" className="sr-only">
              Role
            </label>
            <select
              id="picker-role-select"
              value={role}
              onChange={(e) => setRole(e.target.value as RoleId)}
              className="bg-transparent text-primary font-medium focus:outline-none cursor-pointer"
            >
              {(Object.keys(ROLE_META) as RoleId[]).map((rKey) => (
                <option key={rKey} value={rKey} className="bg-elevated text-primary">
                  {ROLE_META[rKey].label} ({ROLE_META[rKey].userName})
                </option>
              ))}
            </select>
          </div>

          {role !== 'requester' && (
            <button
              type="button"
              onClick={() => setInsightsOpen(true)}
              className="flex-1 sm:flex-initial px-3 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center justify-center gap-1.5"
            >
              <BarChart2
                size={THEME_TOKENS.icon.size}
                strokeWidth={THEME_TOKENS.icon.strokeWidth}
              />
              <span className="truncate">Insights ({emQueue.length})</span>
            </button>
          )}

          {/* Single Primary White Button on Screen */}
          <button
            type="button"
            onClick={() => selectTicket(visibleTicketIds[0])}
            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <span>Open first case</span>
            <ArrowUpRight
              size={THEME_TOKENS.icon.size}
              strokeWidth={THEME_TOKENS.icon.strokeWidth}
            />
          </button>
        </div>
      </div>

      {/* Center Content: Title + 2x2 Grid */}
      <div className="max-w-4xl w-full mx-auto my-auto py-4 sm:py-8 space-y-4 sm:space-y-6">
        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-semibold text-primary tracking-tight">
            Select a case to begin
          </h1>
          <p className="text-xs text-secondary">
            Active B2B travel support cases awaiting operational review.
          </p>
        </div>

        {visibleTicketIds.length === 0 ? (
          <div className="p-8 rounded-card bg-surface border border-subtle text-center text-xs text-secondary">
            No cases available.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
            {visibleTicketIds.map((id, index) => {
              const ticket = tickets[id];
              const output = agentOutputs[id];
              if (!ticket || !output) return null;

              return (
                <motion.button
                  key={ticket.id}
                  layoutId={`ticket-card-${ticket.id}`}
                  type="button"
                  onClick={() => selectTicket(ticket.id)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: THEME_TOKENS.motion.normalSec,
                    delay: index * THEME_TOKENS.motion.cardStaggerSec,
                    ease: THEME_TOKENS.motion.ease,
                    layout: MOTION_TRANSITIONS.layout,
                  }}
                  className="group text-left rounded-card bg-surface border border-subtle hover:border-strong hover:bg-hover p-4 sm:p-6 flex flex-col justify-between gap-3.5 sm:gap-5 transition-colors duration-fast"
                >
                  <div className="space-y-2.5 sm:space-y-3 w-full">
                    {/* Top Row: ID & SLA Indicator */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-secondary tabular-nums">
                        {ticket.id} · {ticket.tboh}
                      </span>
                      <SlaIndicator
                        state={output.slaData.slaState}
                        text={output.slaData.hoursLeft}
                      />
                    </div>

                    {/* Larger Title & Smaller Body Description */}
                    <div className="space-y-1 sm:space-y-1.5">
                      <h2 className="text-sm sm:text-base font-semibold text-primary leading-snug">
                        {ticket.title}
                      </h2>
                      <p className="text-xs text-secondary leading-relaxed line-clamp-2">
                        {ticket.description}
                      </p>
                    </div>
                  </div>

                  {/* Vertical / Clean Bottom Meta */}
                  <div className="w-full pt-2.5 sm:pt-3 border-t border-subtle flex items-center justify-between text-[11px] text-secondary">
                    <span className="text-primary font-medium truncate">{ticket.agency}</span>
                    <span className="tabular-nums shrink-0">
                      {ticket.priority} · {ticket.region} · {INTENT_LABELS[ticket.intent]}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle Footer */}
      <div className="max-w-4xl w-full mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted pt-3">
        <span className="hidden sm:inline">Press Ctrl+B to toggle navigation rail</span>
        <span className="tabular-nums">4 active demo cases</span>
      </div>
    </motion.div>
  );
};
