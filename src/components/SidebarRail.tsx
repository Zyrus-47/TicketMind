import React from 'react';
import {
  BarChart2,
  FileText,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useDemoWorkflowStore } from '../store/useDemoWorkflowStore';
import { useLiveStore } from '../store/useLiveStore';
import { useOpsStore } from '../store/useOpsStore';
import { THEME_TOKENS } from '../theme/tokens';

/**
 * Retractable sidebar rail (collapsed by default on Step 1 Picker; toggleable via button or Cmd/Ctrl+B).
 */
export const SidebarRail: React.FC = () => {
  const appMode = useLiveStore((s) => s.appMode);
  const liveTickets = useLiveStore((s) => s.tickets);
  const selectedLiveTicketId = useLiveStore((s) => s.selectedLiveTicketId);
  const selectLiveTicket = useLiveStore((s) => s.selectLiveTicket);

  const demoCaseIds = useDemoWorkflowStore((s) => s.caseIds);
  const demoCases = useDemoWorkflowStore((s) => s.cases);
  const selectedDemoTicketId = useDemoWorkflowStore((s) => s.selectedDemoTicketId);
  const selectDemoTicket = useDemoWorkflowStore((s) => s.selectDemoTicket);

  const collapsed = useOpsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useOpsStore((s) => s.toggleSidebar);
  const setInsightsOpen = useOpsStore((s) => s.setInsightsOpen);
  const role = useOpsStore((s) => s.role);

  const activeTicketId = appMode === 'live' ? selectedLiveTicketId : selectedDemoTicketId;
  const handlePickHome = () => {
    if (appMode === 'live') {
      void selectLiveTicket(null);
    } else {
      selectDemoTicket(null);
    }
  };
  const handlePickTicket = (id: string) => {
    if (appMode === 'live') {
      void selectLiveTicket(id);
    } else {
      selectDemoTicket(id);
    }
  };
  const railTickets =
    appMode === 'live'
      ? liveTickets.slice(0, 8).map((t) => ({ id: t.id, subtitle: t.agency.name }))
      : demoCaseIds
          .map((id) => demoCases[id]?.ticket)
          .filter(Boolean)
          .map((t) => ({ id: t.id, subtitle: t.agency.name }));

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
            onClick={handlePickHome}
            title="Case picker"
            className={`w-full h-9 rounded-btn flex items-center text-xs font-medium ${
              collapsed ? 'justify-center px-0' : 'px-2.5 gap-2.5'
            } ${
              activeTicketId === null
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

          {/* Tickets list for active mode */}
          {railTickets.map((t) => {
            const active = activeTicketId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handlePickTicket(t.id)}
                title={`${t.id} · ${t.subtitle}`}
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

          {/* Insights & EM Queue (Demo Mode) */}
          {appMode === 'demo' && role !== 'requester' && (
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
