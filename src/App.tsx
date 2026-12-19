import React, { useEffect } from 'react';
import { AnimatePresence, LayoutGroup } from 'framer-motion';
import { InsightsModal } from './components/InsightsModal';
import { LiveTicketPicker } from './components/LiveTicketPicker';
import { LiveWorkspace } from './components/LiveWorkspace';
import { SidebarRail } from './components/SidebarRail';
import { TicketPicker } from './components/TicketPicker';
import { Workspace } from './components/Workspace';
import { ToastStack } from './components/ui/Primitives';
import { useLiveStore } from './store/useLiveStore';
import { useOpsStore } from './store/useOpsStore';

export const App: React.FC = () => {
  const appMode = useLiveStore((s) => s.appMode);
  const selectedLiveTicketId = useLiveStore((s) => s.selectedLiveTicketId);
  const selectedTicketId = useOpsStore((s) => s.selectedTicketId);
  const toggleSidebar = useOpsStore((s) => s.toggleSidebar);
  const toasts = useOpsStore((s) => s.toasts);
  const dismissToast = useOpsStore((s) => s.dismissToast);

  // Cmd/Ctrl + B toggles the retractable sidebar rail
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full max-w-[100vw] overflow-hidden flex bg-app text-primary">
      {/* Collapsed / Retractable Rail */}
      <SidebarRail />

      {/* Main Two-Step Workflow Container */}
      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {appMode === 'live' ? (
          selectedLiveTicketId === null ? (
            <LiveTicketPicker key="live-picker" />
          ) : (
            <LiveWorkspace key={`live-${selectedLiveTicketId}`} />
          )
        ) : (
          <LayoutGroup>
            <AnimatePresence mode="wait">
              {selectedTicketId === null ? (
                <TicketPicker key="picker" />
              ) : (
                <Workspace key={selectedTicketId} ticketId={selectedTicketId} />
              )}
            </AnimatePresence>
          </LayoutGroup>
        )}
      </main>

      {/* Insights & Escalation Queue Modal */}
      <InsightsModal />

      {/* Quiet Neutral Toast Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
