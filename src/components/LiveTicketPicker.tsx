import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { ApiRegion, ApiTicketPriority, ApiTicketStatus } from '../api/types';
import { useLiveStore } from '../store/useLiveStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import { ModeToggle } from './ui/ModeToggle';
import { SkeletonBlock } from './ui/Primitives';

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

export const LiveTicketPicker: React.FC = () => {
  const tickets = useLiveStore((s) => s.tickets);
  const pagination = useLiveStore((s) => s.pagination);
  const filters = useLiveStore((s) => s.filters);
  const ticketsLoading = useLiveStore((s) => s.ticketsLoading);
  const ticketsError = useLiveStore((s) => s.ticketsError);
  const backendHealth = useLiveStore((s) => s.backendHealth);
  const backendUnavailable = useLiveStore((s) => s.backendUnavailable);

  const checkBackendHealth = useLiveStore((s) => s.checkBackendHealth);
  const setFilters = useLiveStore((s) => s.setFilters);
  const loadTickets = useLiveStore((s) => s.loadTickets);
  const selectLiveTicket = useLiveStore((s) => s.selectLiveTicket);
  const setAppMode = useLiveStore((s) => s.setAppMode);

  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  useEffect(() => {
    void loadTickets();
  }, [
    loadTickets,
    filters.page,
    filters.pageSize,
    filters.status,
    filters.priority,
    filters.region,
    filters.includeHistorical,
  ]);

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
          <span>Live AI operations</span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-btn border text-[10px] ${
              backendUnavailable
                ? 'bg-danger-bg text-danger-text border-danger-border'
                : 'bg-surface text-secondary border-subtle'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendUnavailable ? 'bg-danger-text' : 'bg-success-text'
              }`}
            />
            <span>
              {backendUnavailable
                ? 'Backend offline'
                : backendHealth
                ? `Connected (${backendHealth.database.dialect})`
                : 'Connecting...'}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <ModeToggle />

          <button
            type="button"
            onClick={() => {
              void checkBackendHealth();
              void loadTickets();
            }}
            className="px-2.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span>Refresh</span>
          </button>

          {tickets.length > 0 && (
            <button
              type="button"
              onClick={() => void selectLiveTicket(tickets[0].id)}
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
              Select a case to investigate
            </h1>
            <p className="text-xs text-secondary">
              Live tickets from PostgreSQL via FastAPI — click any case to run the 5-agent LangGraph
              workflow.
            </p>
          </div>

          {/* Compact Filter Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value as ApiTicketStatus | '' })}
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
              aria-label="Filter by priority"
              value={filters.priority}
              onChange={(e) => setFilters({ priority: e.target.value as ApiTicketPriority | '' })}
              className="px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-primary text-xs"
            >
              <option value="">All priorities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <select
              aria-label="Filter by region"
              value={filters.region}
              onChange={(e) => setFilters({ region: e.target.value as ApiRegion | '' })}
              className="px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-primary text-xs"
            >
              <option value="">All regions</option>
              <option value="MENA">MENA</option>
              <option value="APAC">APAC</option>
              <option value="EUR">EUR</option>
              <option value="LATAM">LATAM</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn bg-surface border border-subtle text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={filters.includeHistorical}
                onChange={(e) => setFilters({ includeHistorical: e.target.checked })}
              />
              <span>Historical</span>
            </label>
          </div>
        </div>

        {/* Error / Backend Unavailable State */}
        {ticketsError && (
          <div
            data-testid="live-tickets-error"
            className="p-4 sm:p-5 rounded-card bg-surface border border-strong space-y-3 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-warn-text" />
                <div className="space-y-1">
                  <div className="font-semibold text-primary">
                    Live AI Mode requires a local FastAPI + PostgreSQL backend
                  </div>
                  <div className="text-secondary leading-relaxed">
                    {ticketsError} Public static deployments intentionally run without a hosted
                    backend or shared Gemini API key. Clone the repository to execute real
                    LangGraph + Gemini workflows locally with your own API key, or explore the
                    precomputed 5-agent Demo Mode right away.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadTickets()}
                  className="px-3 py-1.5 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-primary font-medium"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setAppMode('demo')}
                  className="px-3 py-1.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 font-medium"
                >
                  Switch to Demo Mode
                </button>
              </div>
            </div>

            <div className="p-3 rounded-card bg-app border border-subtle font-mono text-[11px] text-secondary space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-muted font-sans">
                Local Live AI Quick Start
              </div>
              <div>1. Configure PostgreSQL &amp; GEMINI_API_KEY in backend/.env</div>
              <div>2. cd backend &amp;&amp; alembic upgrade head &amp;&amp; python -m app.utils.seed</div>
              <div>3. uvicorn app.main:app --reload --port 8000</div>
              <div>4. Set VITE_DEFAULT_APP_MODE=live in .env and run npm run dev</div>
            </div>
          </div>
        )}

        {/* Tickets Grid */}
        {ticketsLoading && tickets.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div key={idx} className="p-5 rounded-card bg-surface border border-subtle">
                <SkeletonBlock lines={4} />
              </div>
            ))}
          </div>
        ) : tickets.length === 0 && !ticketsError ? (
          <div className="p-8 rounded-card bg-surface border border-subtle text-center text-xs text-secondary">
            No tickets match the current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {tickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                onClick={() => void selectLiveTicket(ticket.id)}
                className="group text-left rounded-card bg-surface border border-subtle hover:border-strong hover:bg-hover p-4 sm:p-5 flex flex-col justify-between gap-3 transition-colors duration-fast"
              >
                <div className="space-y-2 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-secondary tabular-nums">
                      {ticket.id}
                      {ticket.booking ? ` · ${ticket.booking.id}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                          PRIORITY_STYLES[ticket.priority]
                        }`}
                      >
                        {ticket.priority}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                          STATUS_STYLES[ticket.status]
                        }`}
                      >
                        {ticket.status}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-primary leading-snug">
                      {ticket.title}
                    </h2>
                    <p className="text-xs text-secondary leading-relaxed line-clamp-2">
                      {ticket.description}
                    </p>
                  </div>
                </div>

                <div className="w-full pt-2.5 border-t border-subtle flex items-center justify-between gap-2 text-[11px] text-secondary">
                  <span className="text-primary font-medium truncate">
                    {ticket.agency.name} · {ticket.customer.full_name}
                  </span>
                  <span className="tabular-nums shrink-0">
                    {ticket.region} · {ticket.owner ? ticket.owner.name : 'Unassigned'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pagination && pagination.total_pages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-secondary">
            <span className="tabular-nums">
              Page {pagination.page} of {pagination.total_pages} ({pagination.total} tickets)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!pagination.has_prev}
                onClick={() => setFilters({ page: pagination.page - 1 })}
                className="px-2.5 py-1 rounded-btn bg-surface border border-subtle text-primary disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft size={13} />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={!pagination.has_next}
                onClick={() => setFilters({ page: pagination.page + 1 })}
                className="px-2.5 py-1 rounded-btn bg-surface border border-subtle text-primary disabled:opacity-40 inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="w-full px-4 sm:px-6 py-3 border-t border-subtle flex items-center justify-between text-xs text-muted shrink-0">
        <span>Press Ctrl+B to toggle navigation rail</span>
        <span className="tabular-nums">
          {pagination ? `${pagination.total} live cases` : 'Live AI Mode'}
        </span>
      </div>
    </motion.div>
  );
};
