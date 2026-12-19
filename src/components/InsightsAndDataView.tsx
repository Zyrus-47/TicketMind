import React, { useState } from 'react';
import {
  BarChart3,
  Database,
  ExternalLink,
  Bug,
  Check,
  TrendingUp,
  FileJson,
  FileSpreadsheet,
} from 'lucide-react';
import { THEME_AGGREGATES } from '../data/syntheticData';
import { Ticket } from '../types/ticketmind';

interface InsightsAndDataViewProps {
  tickets: Ticket[];
  highlightedTheme?: string;
  onOpenTicket: (ticketId: string) => void;
}

export const InsightsAndDataView: React.FC<InsightsAndDataViewProps> = ({
  tickets,
  highlightedTheme,
  onOpenTicket,
}) => {
  const [selectedThemeTag, setSelectedThemeTag] = useState<string>(
    highlightedTheme || THEME_AGGREGATES[0].tag
  );
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [simulatedScaleRows] = useState<number>(50000);

  const selectedTheme =
    THEME_AGGREGATES.find((t) => t.tag === selectedThemeTag) || THEME_AGGREGATES[0];

  const handleExport = (format: 'json' | 'csv') => {
    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        paginationMode: 'cursor_stream_uncapped',
        simulatedCommitmentScale: simulatedScaleRows,
        recordCount: tickets.length,
        records: tickets,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ticketmind-tbo-uncapped-export-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(
        `Exported structured JSON (${tickets.length} live cases · cursor-paginated schema for 50K+ rows)`
      );
    } else {
      const headers = [
        'TicketID',
        'TBOH',
        'Agency',
        'Region',
        'Priority',
        'Status',
        'Intent',
        'CheckInDate',
        'LCDDate',
        'SLAState',
        'Owner',
        'LinkedTickets',
        'PrimaryTheme',
        'BacklogLink',
      ];
      const rows = tickets.map((t) => [
        t.id,
        t.tboh,
        `"${t.agencyName}"`,
        t.region,
        t.priority,
        t.status,
        t.intent,
        `"${t.checkInDate}"`,
        `"${t.lcdDate}"`,
        t.agentOutputs.slaSentinel.state,
        `"${t.ownerName}"`,
        `"${t.agentOutputs.contextKeeper.linkedTicketIds.join(';')}"`,
        t.agentOutputs.insightMiner.primaryTheme,
        t.agentOutputs.insightMiner.suggestedBacklogId,
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ticketmind-tbo-ops-extract-${Date.now()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(`Exported CSV extract (${tickets.length} live cases · no 3K row cap)`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-[1360px] mx-auto space-y-8 animate-page">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-primary">
          Conversation Insights & Uncapped Ops Data (MVP-5 & MVP-6)
        </h1>
        <p className="text-xs text-secondary mt-1">
          Aggregates recurring B2B conversation themes into Product/Engineering backlog items and provides uncapped data
          extraction.
        </p>
      </div>

      {/* SECTION 1: MVP-5 WEEKLY TOP THEMES + SAMPLE TICKETS + BACKLOG LINKAGE */}
      <div className="grid grid-cols-12 gap-6">
        {/* Left 7 Cols: Top Weekly Themes List */}
        <div className="stagger-item stagger-1 col-span-12 lg:col-span-7 rounded-card bg-surface border border-subtle p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold text-primary">Top Themes This Week (Insight Miner)</h2>
            </div>
            <span className="text-xs text-secondary">Select a theme to inspect sample cases</span>
          </div>

          <div className="space-y-2">
            {THEME_AGGREGATES.map((th, idx) => {
              const active = th.tag === selectedTheme.tag;
              return (
                <button
                  key={th.tag}
                  onClick={() => setSelectedThemeTag(th.tag)}
                  className={`stagger-item stagger-${Math.min(idx + 2, 8)} w-full p-3.5 rounded-card border text-left flex items-center justify-between gap-4 ${
                    active
                      ? 'bg-elevated border-strong'
                      : 'bg-app border-subtle hover:bg-hover'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-primary font-mono">{th.tag}</span>
                      <span className="text-xs font-medium text-primary">{th.label}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded border font-medium ${
                          th.severity === 'Critical'
                            ? 'bg-danger-bg text-danger-text border-danger-border'
                            : th.severity === 'High'
                            ? 'bg-warn-bg text-warn-text border-warn-border'
                            : 'bg-surface text-secondary border-subtle'
                        }`}
                      >
                        {th.severity}
                      </span>
                    </div>
                    <div className="text-xs text-secondary">
                      Backlog: <span className="text-primary font-medium">{th.backlogId}</span> ({th.backlogStatus})
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold text-primary">{th.weeklyCount} cases</div>
                    <div className="text-xs text-secondary flex items-center justify-end gap-1 mt-0.5">
                      <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{th.trendText}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 5 Cols: Drill-down Panel for Selected Theme */}
        <div className="stagger-item stagger-2 col-span-12 lg:col-span-5 rounded-card bg-surface border border-subtle p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="px-2.5 py-0.5 rounded-btn bg-elevated text-primary border border-subtle text-xs font-mono font-medium">
              {selectedTheme.tag}
            </span>
            <span className="text-xs text-secondary">{selectedTheme.weeklyCount} Tickets This Week</span>
          </div>

          <div>
            <h3 className="text-base font-semibold text-primary">{selectedTheme.label}</h3>
            <p className="text-xs text-secondary leading-relaxed mt-1.5">{selectedTheme.rootCauseSummary}</p>
          </div>

          {/* Product / Bug Backlog Linkage Box */}
          <div className="p-3.5 rounded-card bg-app border border-subtle space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-secondary">
                <Bug className="w-4 h-4" strokeWidth={1.75} />
                <span>Linked Product / Engineering Backlog</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-success-bg text-success-text border border-success-border text-[11px] font-medium">
                {selectedTheme.backlogStatus}
              </span>
            </div>
            <div className="text-xs font-medium text-primary">
              {selectedTheme.backlogId}: {selectedTheme.backlogTitle}
            </div>
          </div>

          {/* Sample Tickets Drill-Down */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-secondary">
              Sample Tickets ({selectedTheme.tag})
            </div>
            {selectedTheme.sampleTicketIds.map((id) => {
              const t = tickets.find((tk) => tk.id === id);
              if (!t) return null;
              return (
                <button
                  key={id}
                  onClick={() => onOpenTicket(id)}
                  className="w-full p-3 rounded-card bg-app hover:bg-hover border border-subtle flex items-center justify-between text-left"
                >
                  <div>
                    <div className="text-xs font-medium text-primary flex items-center gap-2">
                      <span>{t.id}</span>
                      <span className="text-[11px] font-mono text-secondary">{t.tboh}</span>
                    </div>
                    <div className="text-xs text-secondary mt-0.5">
                      {t.title} · {t.agencyName}
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-secondary shrink-0" strokeWidth={1.75} />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SECTION 2: MVP-6 DATA ACCESS, UNCAPPED EXPORT & ARCHIVAL ARCHITECTURE */}
      <div className="stagger-item stagger-3 rounded-card bg-surface border border-subtle p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-card bg-app border border-subtle flex items-center justify-center text-secondary">
              <Database className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-primary">
                Uncapped Ops Data Extract & Near-Realtime Sync (MVP-6 · Problem 6)
              </h2>
              <p className="text-xs text-secondary">
                Replaces 3,000-row synchronous export limits with cursor-paginated extracts and event streaming
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleExport('csv')}
              className="px-3.5 py-2 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-primary text-xs font-medium flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4 text-secondary" strokeWidth={1.75} />
              <span>Export Uncapped CSV</span>
            </button>
            <button
              onClick={() => handleExport('json')}
              className="px-3.5 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium flex items-center gap-2"
            >
              <FileJson className="w-4 h-4" strokeWidth={1.75} />
              <span>Export Full JSON (50K+ Schema)</span>
            </button>
          </div>
        </div>

        {exportStatus && (
          <div className="animate-modal p-3 rounded-card bg-success-bg border border-success-border text-xs text-success-text flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{exportStatus}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-card bg-app border border-subtle space-y-1.5">
            <div className="text-xs font-medium text-primary">1. Cursor-Paginated & Async Bulk Extract</div>
            <p className="text-xs text-secondary leading-relaxed">
              Exposes keyset cursor pagination (<code className="text-primary">?after_id=TBO-78421&amp;limit=5000</code>
              ) and async worker jobs that stream 50K–500K rows directly to signed Parquet and CSV URLs.
            </p>
          </div>

          <div className="p-4 rounded-card bg-app border border-subtle space-y-1.5">
            <div className="text-xs font-medium text-primary">2. Near-Realtime Sync Stream</div>
            <p className="text-xs text-secondary leading-relaxed">
              Every state transition on the Shared Context Layer emits a structured event (
              <code className="text-primary">ticket.linked</code>, <code className="text-primary">sla.at_risk</code>,{' '}
              <code className="text-primary">ticket.escalated</code>) over Webhooks / CDC into TBO analytics.
            </p>
          </div>

          <div className="p-4 rounded-card bg-app border border-subtle space-y-1.5">
            <div className="text-xs font-medium text-primary">3. Hot / Cold Tiered Archival</div>
            <p className="text-xs text-secondary leading-relaxed">
              Active and recent bookings (&lt;180 days post Check-in) remain in hot indexed operational storage for
              sub-10ms <code className="text-primary">TBOH</code> linkage; older closed cases tier to columnar storage.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
