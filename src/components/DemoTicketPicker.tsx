import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { ApiRegion, ApiTicketPriority, ApiTicketStatus } from '../api/types';
import { useDemoWorkflowStore } from '../store/useDemoWorkflowStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import { ModeToggle } from './ui/ModeToggle';

const PRIORITY_STYLES: Record<ApiTicketPriority, string> = {
  Critical: 'bg-danger-bg text-danger-text border-danger-border',
  High: 'bg-warn-bg text-warn-text border-warn-border',
  Medium: 'bg-elevated text-primary border-subtle',
  Low: 'bg-app text-secondary border-subtle',
};

const STATUS_STYLES: Record<ApiTicketStatus, string> = {
  Open: 'bg-elevated text-primary border-subtle',
  'In Progress': 'bg-elevated text-primary border-strong',
  Pending: 'bg-warn-bg text-warn-text border-warn-border',
  Escalated: 'bg-danger-bg text-danger-text border-danger-border',
  Resolved: 'bg-success-bg text-success-text border-success-border',
};

export const DemoTicketPicker: React.FC = () => {
  const caseIds = useDemoWorkflowStore((s) => s.caseIds);
  const cases = useDemoWorkflowStore((s) => s.cases);
  const filters = useDemoWorkflowStore((s) => s.filters);
  const setDemoFilters = useDemoWorkflowStore((s) => s.setDemoFilters);
  const selectDemoTicket = useDemoWorkflowStore((s) => s.selectDemoTicket);
  const resetAllDemoCases = useDemoWorkflowStore((s) => s.resetAllDemoCases);

  const visibleCases = caseIds
    .map((id) => cases[id])
    .filter(Boolean)
    .filter((item) => {
      if (filters.status && item.ticket.status !== filters.status) return false;
      if (filters.priority && item.ticket.priority !== filters.priority) return false;
      if (filters.region && item.ticket.region !== filters.region) return false;
      return true;
    });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={MOTION_TRANSITIONS.panel}
      className="flex-1 h-full overflow-y-auto bg-app flex flex-col"
    >
      {/* Top Bar */}
      <div className="w-full px-4 sm:px-6 py-3 border-b border-subtle bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-xs text-secondary flex-wrap">
          <span className="font-semibold text-primary">TicketMind</span>
          <span>·</span>
          <span>Demo mode (static data)</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-btn border text-[10px] bg-warn-bg text-warn-text border-warn-border">
            <span className="w-1.5 h-1.5 rounded-full bg-warn-text" />
            <span>Precomputed · No Backend Required</span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ModeToggle />

          <button
            type="button"
            onClick={resetAllDemoCases}
            className="px-2.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RotateCcw size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span>Reset demo</span>
          </button>

          {visibleCases.length > 0 && (
            <button
              type="button"
              onClick={() => selectDemoTicket(visibleCases[0].ticket.id)}
              className="px-3.5 py-1.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <span>Open first case</span>
              <ArrowUpRight
                size={THEME_TOKENS.icon.size}
                strokeWidth={THEME_TOKENS.icon.strokeWidth}
              />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 w-full px-4 sm:px-6 py-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-semibold text-primary tracking-tight">
              Select a case to begin
            </h1>
            <p className="text-xs text-secondary">
              Interactive client-side demo with precomputed outputs for all 5 AI agents, verified
              records, routing scores, SLA clocks, and simulated human approvals. Zero backend or
              Gemini API calls.
            </p>
          </div>

          {/* Filter Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter demo tickets by status"
              value={filters.status}
              onChange={(e) => setDemoFilters({ status: e.target.value as ApiTicketStatus | '' })}
              className="px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-primary text-xs"
            >
              <option value="">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Pending">Pending</option>
              <option value="Escalated">Escalated</option>
              <option value="Resolved">Resolved</option>
            </select>

            <select
              aria-label="Filter demo tickets by priority"
              value={filters.priority}
              onChange={(e) =>
                setDemoFilters({ priority: e.target.value as ApiTicketPriority | '' })
              }
              className="px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-primary text-xs"
            >
              <option value="">All priorities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <select
              aria-label="Filter demo tickets by region"
              value={filters.region}
              onChange={(e) => setDemoFilters({ region: e.target.value as ApiRegion | '' })}
              className="px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-primary text-xs"
            >
              <option value="">All regions</option>
              <option value="MENA">MENA</option>
              <option value="APAC">APAC</option>
              <option value="EUR">EUR</option>
              <option value="LATAM">LATAM</option>
            </select>
          </div>
        </div>

        {/* Demo Cases Grid */}
        {visibleCases.length === 0 ? (
          <div className="p-8 rounded-card bg-surface border border-subtle text-center text-xs text-secondary">
            No demo tickets match the selected filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visibleCases.map(({ ticket, scenarioTag, workflow }) => {
              const sla = workflow.outputs.sla_sentinel;
              const pendingCount = workflow.pendingApprovals.length;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  data-testid={`demo-ticket-card-${ticket.id}`}
                  onClick={() => selectDemoTicket(ticket.id)}
                  className="group text-left p-5 rounded-card bg-surface border border-subtle hover:border-strong hover:bg-elevated transition-all duration-fast flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                          {ticket.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-btn border text-[10px] font-medium ${
                            PRIORITY_STYLES[ticket.priority]
                          }`}
                        >
                          {ticket.priority}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-btn border text-[10px] font-medium ${
                            STATUS_STYLES[ticket.status]
                          }`}
                        >
                          {ticket.status}
                        </span>
                      </div>

                      <span className="px-2 py-0.5 rounded-btn bg-app border border-subtle text-[10px] text-secondary">
                        {ticket.region}
                      </span>
                    </div>

                    <div className="text-[11px] font-medium text-secondary">{scenarioTag}</div>

                    <h2 className="text-sm font-semibold text-primary leading-snug group-hover:text-white">
                      {ticket.title}
                    </h2>

                    <p className="text-xs text-secondary line-clamp-2 leading-relaxed">
                      {ticket.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-subtle flex items-center justify-between gap-2 text-[11px] text-secondary">
                    <div className="truncate">
                      <span className="text-primary font-medium">{ticket.agency.name}</span>
                      {ticket.booking && (
                        <>
                          <span> · </span>
                          <span className="font-mono">{ticket.booking.id}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {sla && (
                        <span className="font-mono text-[10px] text-secondary">
                          SLA: {sla.sla_status.replace('_', ' ')}
                        </span>
                      )}
                      {pendingCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-warn-bg border border-warn-border text-[10px] text-warn-text">
                          {pendingCount} approval{pendingCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="w-full px-4 sm:px-6 py-3 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-muted shrink-0">
        <span>
          Public Demo Mode · 5 precomputed B2B travel cases · Zero FastAPI or Gemini requests
        </span>
        <span>
          Want real Gemini + PostgreSQL + LangGraph SSE? Switch to Live AI after local setup.
        </span>
      </div>
    </motion.div>
  );
};
