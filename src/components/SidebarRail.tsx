import React from 'react';
import {
  BarChart2,
  FileText,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useOpsStore } from '../store/useOpsStore';
import { THEME_TOKENS } from '../theme/tokens';

/**
 * Retractable sidebar rail (collapsed by default on Step 1 Picker; toggleable via button or Cmd/Ctrl+B).
 */
export const SidebarRail: React.FC = () => {
  const collapsed = useOpsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useOpsStore((s) => s.toggleSidebar);
  const selectedTicketId = useOpsStore((s) => s.selectedTicketId);
  const selectTicket = useOpsStore((s) => s.selectTicket);
  const ticketIds = useOpsStore((s) => s.ticketIds);
  const tickets = useOpsStore((s) => s.tickets);
  const setInsightsOpen = useOpsStore((s) => s.setInsightsOpen);
  const role = useOpsStore((s) => s.role);

  return (
    <aside
      className={`hidden md:flex flex-col justify-between shrink-0 bg-surface border-r border-subtle select-none transition-[width] duration-normal ease-standard ${
        collapsed ? 'w-[56px]' : 'w-[220px]'
      }`}
    >
      <div>
        {/* Header with Collapse Toggle */}
        <div
          className={`h-12 px-2.5 border-b border-subtle flex items-center ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <span
            className={`text-xs font-semibold text-primary whitespace-nowrap overflow-hidden transition-opacity duration-normal ${
              collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100 pl-1.5'
            }`}
          >
            TicketMind
          </span>
          <button
            type="button"
            onClick={toggleSidebar}
            title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
          >
            {collapsed ? (
              <PanelLeftOpen
                size={THEME_TOKENS.icon.size}
                strokeWidth={THEME_TOKENS.icon.strokeWidth}
              />
            ) : (
              <PanelLeftClose
                size={THEME_TOKENS.icon.size}
                strokeWidth={THEME_TOKENS.icon.strokeWidth}
              />
            )}
          </button>
        </div>

        {/* Navigation Items */}
        <nav className="p-2 space-y-1">
          {/* Step 1: Case Picker */}
          <button
            type="button"
            onClick={() => selectTicket(null)}
            title="Case picker"
            className={`w-full h-9 rounded-btn flex items-center text-xs font-medium ${
              collapsed ? 'justify-center px-0' : 'px-2.5 gap-2.5'
            } ${
              selectedTicketId === null
                ? 'bg-hover-strong text-primary'
                : 'text-secondary hover:text-primary hover:bg-hover'
            }`}
          >
            <LayoutGrid
              size={THEME_TOKENS.icon.size}
              strokeWidth={THEME_TOKENS.icon.strokeWidth}
              className="shrink-0"
            />
            <span
              className={`whitespace-nowrap overflow-hidden transition-opacity duration-normal ${
                collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'
              }`}
            >
              Case picker
            </span>
          </button>

          {/* 4 Demo Tickets */}
          {ticketIds.map((id) => {
            const t = tickets[id];
            if (!t) return null;
            const active = selectedTicketId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectTicket(id)}
                title={`${t.id} · ${t.agency}`}
                className={`w-full h-9 rounded-btn flex items-center text-xs font-medium tabular-nums ${
                  collapsed ? 'justify-center px-0' : 'px-2.5 gap-2.5'
                } ${
                  active
                    ? 'bg-hover-strong text-primary'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                <FileText
                  size={THEME_TOKENS.icon.size}
                  strokeWidth={THEME_TOKENS.icon.strokeWidth}
                  className="shrink-0"
                />
                <span
                  className={`truncate whitespace-nowrap overflow-hidden transition-opacity duration-normal ${
                    collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'
                  }`}
                >
                  {t.id}
                </span>
              </button>
            );
          })}

          {/* Insights & EM Queue */}
          {role !== 'requester' && (
            <button
              type="button"
              onClick={() => setInsightsOpen(true)}
              title="Insights & EM queue"
              className={`w-full h-9 rounded-btn flex items-center text-xs font-medium text-secondary hover:text-primary hover:bg-hover ${
                collapsed ? 'justify-center px-0' : 'px-2.5 gap-2.5'
              }`}
            >
              <BarChart2
                size={THEME_TOKENS.icon.size}
                strokeWidth={THEME_TOKENS.icon.strokeWidth}
                className="shrink-0"
              />
              <span
                className={`whitespace-nowrap overflow-hidden transition-opacity duration-normal ${
                  collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'
                }`}
              >
                Insights & EM queue
              </span>
            </button>
          )}
        </nav>
      </div>
    </aside>
  );
};
