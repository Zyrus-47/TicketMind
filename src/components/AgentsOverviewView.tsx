import React from 'react';
import {
  FileText,
  GitBranch,
  ArrowLeftRight,
  Clock,
  BarChart2,
  ShieldCheck,
  Check,
  Users,
  ExternalLink,
} from 'lucide-react';
import { OPS_AGENTS } from '../data/syntheticData';
import { Ticket } from '../types/ticketmind';

interface AgentsOverviewViewProps {
  tickets: Ticket[];
  onOpenTicket: (ticketId: string) => void;
}

export const AgentsOverviewView: React.FC<AgentsOverviewViewProps> = ({ onOpenTicket }) => {
  const agents = [
    {
      name: 'Context Keeper Agent',
      mvp: 'MVP-1 · Problem 1',
      icon: <FileText className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Extracts Agency ID, TBOH booking reference, Check-in, and LCD; links historical tickets sharing the same TBOH or repeat agency intent.',
      latestOutput: 'Linked TBO-77102 & TBO-77890 onto TBO-78421 (TBOH-88421 · 3rd contact in 14d)',
      sampleTicketId: 'TBO-78421',
    },
    {
      name: 'Intent Classifier Agent',
      mvp: 'MVP-1 · Problem 1',
      icon: <GitBranch className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Hybrid high-frequency B2B travel pattern rules and fallback classification with manual human override support.',
      latestOutput: 'Classified TBO-78421 → Refund Delay (0.96) & TBO-78419 → Inventory Sync (0.99)',
      sampleTicketId: 'TBO-78421',
    },
    {
      name: 'Routing & Ownership Agent',
      mvp: 'MVP-2 · Problem 2',
      icon: <ArrowLeftRight className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Replaces static FIFO/LIFO by scoring Region, Priority, Agent Load, Shift Window, and Specialty Ranking with a clear audit reason.',
      latestOutput: 'Routed TBO-78421 to Sarah Jenkins (MENA · P1 · Load 2/5 · Rank #1)',
      sampleTicketId: 'TBO-78421',
    },
    {
      name: 'Side-Thread Guard Agent',
      mvp: 'MVP-3 · Problem 3',
      icon: <ShieldCheck className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Decouples side-conversation recipients from ticket group defaults and preserves explicit supplier/agency recipients across transfers.',
      latestOutput: 'Verified Hilton Dubai & Atlantis VIP explicit recipient lists across owner handovers',
      sampleTicketId: 'TBO-78435',
    },
    {
      name: 'SLA Sentinel Agent',
      mvp: 'MVP-4 · Problem 4',
      icon: <Clock className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Computes travel-aware deadlines: min(Std_SLA, CheckIn - 6h, LCD - 4h) and flags At-Risk (≥70% elapsed) and Breached cases.',
      latestOutput: 'Flagged TBO-78435 At-Risk (2h 10m to LCD) & TBO-78419 Breached (Live Check-in)',
      sampleTicketId: 'TBO-78435',
    },
    {
      name: 'Escalation & Insight Miner Agents',
      mvp: 'MVP-4 & MVP-5 · Problems 4 & 5',
      icon: <BarChart2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      responsibility:
        'Executes first-class escalation to Escalation Manager queue and aggregates recurring conversation themes into Product/Bug backlog items.',
      latestOutput: 'Escalated TBO-78419 to Rajesh Mehta (EM) · Linked #RefundDelay → PROD-219',
      sampleTicketId: 'TBO-78419',
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-[1360px] mx-auto space-y-8 animate-page">
      <div>
        <h1 className="text-xl font-semibold text-primary">Specialized Agent Outputs & Shared Context Layer</h1>
        <p className="text-xs text-secondary mt-1">
          All six agents read and write structured outputs to a shared case context layer with full human override
          control.
        </p>
      </div>

      {/* 6 Specialized Agents Output Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {agents.map((ag, idx) => (
          <div
            key={ag.name}
            className={`stagger-item stagger-${Math.min(idx + 1, 8)} rounded-card bg-surface border border-subtle p-5 flex flex-col justify-between gap-4`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium px-2 py-0.5 rounded bg-elevated text-secondary border border-subtle">
                  {ag.mvp}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-success-text font-medium">
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Output Ready</span>
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                {ag.icon}
                <h3 className="text-sm font-semibold text-primary">{ag.name}</h3>
              </div>
              <p className="text-xs text-secondary leading-relaxed">{ag.responsibility}</p>
            </div>

            <div className="p-3 rounded-card bg-app border border-subtle space-y-2">
              <div className="text-[11px] font-medium text-secondary">Latest Verified Output</div>
              <div className="text-xs text-primary">{ag.latestOutput}</div>
              <button
                onClick={() => onOpenTicket(ag.sampleTicketId)}
                className="text-xs text-secondary hover:text-primary font-medium inline-flex items-center gap-1"
              >
                <span>Inspect on {ag.sampleTicketId}</span>
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Regional Agent Roster & Load Matrix */}
      <div className="stagger-item stagger-7 rounded-card bg-surface border border-subtle p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          <div>
            <h2 className="text-sm font-semibold text-primary">
              Regional Agent Roster & Availability Matrix (MVP-2 Routing Inputs)
            </h2>
            <p className="text-xs text-secondary">
              Used by the Routing Agent to assign tickets by Region, Shift Window, Specialty Ranking, and Current Load
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-subtle text-secondary">
                <th className="py-2.5 px-3 font-medium">Agent Name</th>
                <th className="py-2.5 px-3 font-medium">Role</th>
                <th className="py-2.5 px-3 font-medium">Region</th>
                <th className="py-2.5 px-3 font-medium">Regional Rank</th>
                <th className="py-2.5 px-3 font-medium">Active Load</th>
                <th className="py-2.5 px-3 font-medium">Shift Window</th>
                <th className="py-2.5 px-3 font-medium">Specialties</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2A2A]">
              {OPS_AGENTS.map((a) => (
                <tr key={a.id} className="hover:bg-hover">
                  <td className="py-3 px-3 font-medium text-primary">{a.name}</td>
                  <td className="py-3 px-3 text-secondary">{a.role}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded bg-elevated text-primary border border-subtle font-medium">
                      {a.region}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-primary font-medium">Rank #{a.ranking}</td>
                  <td className="py-3 px-3 text-secondary">
                    {a.currentLoad} / {a.maxLoad} active
                  </td>
                  <td className="py-3 px-3 text-secondary">{a.shiftWindow}</td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1">
                      {a.specialties.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded bg-app border border-subtle text-secondary text-[11px]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
