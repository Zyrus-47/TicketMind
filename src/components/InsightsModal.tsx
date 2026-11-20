import React, { useState } from 'react';
import { useOpsStore } from '../store/useOpsStore';
import { ModalShell } from './ui/Primitives';

export const InsightsModal: React.FC = () => {
  const insightsOpen = useOpsStore((s) => s.insightsOpen);
  const setInsightsOpen = useOpsStore((s) => s.setInsightsOpen);
  const themes = useOpsStore((s) => s.themes);
  const emQueue = useOpsStore((s) => s.emQueue);
  const agencies = useOpsStore((s) => s.agencies);
  const tickets = useOpsStore((s) => s.tickets);
  const selectTicket = useOpsStore((s) => s.selectTicket);

  const [tab, setTab] = useState<'themes' | 'em_queue' | 'agencies'>('themes');

  return (
    <ModalShell
      open={insightsOpen}
      title="Operational insights & escalation queue"
      subtitle="Aggregated conversation themes, Escalation Manager queue, and agency accounts."
      onClose={() => setInsightsOpen(false)}
    >
      <div className="space-y-3">
        <div className="flex items-center gap-1 border-b border-subtle pb-2">
          {(
            [
              { id: 'themes', label: `Themes (${themes.length})` },
              { id: 'em_queue', label: `EM queue (${emQueue.length})` },
              { id: 'agencies', label: `Agencies (${agencies.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded-btn text-xs font-medium ${
                tab === t.id
                  ? 'bg-hover-strong text-primary border border-subtle'
                  : 'text-secondary hover:text-primary hover:bg-hover'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'themes' && (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {themes.map((th) => (
              <div
                key={th.id}
                className="p-3 rounded-card bg-surface border border-subtle space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-primary">#{th.tag}</span>
                  <span className="tabular-nums text-secondary">
                    {th.count} tickets · {th.backlogRef}
                  </span>
                </div>
                <p className="text-secondary">{th.label}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {th.sampleTicketIds.map((tId) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => {
                        if (tickets[tId]) {
                          selectTicket(tId);
                          setInsightsOpen(false);
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-app hover:bg-hover border border-subtle text-[11px] text-primary tabular-nums"
                    >
                      {tId}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'em_queue' && (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {emQueue.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-card bg-surface border border-subtle space-y-1 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-primary tabular-nums">
                    {item.id} · {item.tboh}
                  </span>
                  <span className="text-warn-text tabular-nums">
                    Check-in: {item.checkInIn}
                  </span>
                </div>
                <div className="text-primary font-medium">{item.title}</div>
                <div className="text-secondary">
                  {item.agency} · Escalated by {item.escalatedBy} · Owner: {item.owner}
                </div>
                <div className="text-secondary">Reason: {item.reason}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'agencies' && (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {agencies.map((ag) => (
              <div
                key={ag.id}
                className="p-3 rounded-card bg-surface border border-subtle flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-medium text-primary">{ag.name}</div>
                  <div className="text-secondary tabular-nums">{ag.id}</div>
                </div>
                <div className="text-right text-secondary">
                  <div className="text-primary">{ag.region}</div>
                  <div>{ag.tier}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
