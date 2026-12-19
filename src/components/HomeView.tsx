import React from 'react';
import {
  Link2,
  ArrowLeftRight,
  Lock,
  AlertTriangle,
  BarChart3,
  ArrowRight,
  Clock,
  Shield,
} from 'lucide-react';
import { Ticket } from '../types/ticketmind';

interface HomeViewProps {
  tickets: Ticket[];
  onLaunchJourney: (journeyId: 'A' | 'B' | 'C' | 'D' | 'E') => void;
  onOpenTicket: (ticketId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ tickets, onLaunchJourney, onOpenTicket }) => {
  const atRiskOrBreached = tickets.filter((t) => t.agentOutputs.slaSentinel.state !== 'On Track').length;
  const linkedCases = tickets.filter((t) => t.agentOutputs.contextKeeper.linkedTicketIds.length > 0).length;
  const escalatedCases = tickets.filter((t) => t.status === 'Escalated').length;

  const journeys: {
    id: 'A' | 'B' | 'C' | 'D' | 'E';
    badge: string;
    title: string;
    problemSolved: string;
    script: string;
    icon: React.ReactNode;
  }[] = [
      {
        id: 'A',
        badge: 'Journey A · MVP-1',
        title: 'Context & First-Class TBOH Linkage',
        problemSolved: 'Resolves duplicate tickets on the same booking',
        script:
          'Open TBO-78421 (Global Travel Co. · TBOH-88421). Context Keeper links 2 prior tickets (TBO-77102, TBO-77890) and Intent Classifier outputs Refund Delay (0.96).',
        icon: <Link2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      },
      {
        id: 'B',
        badge: 'Journey B · MVP-2',
        title: 'Multi-Factor Routing & Audit Trail',
        problemSolved: 'Replaces static FIFO/LIFO triggers',
        script:
          'Inspect Routing Agent output on TBO-78421 or Triage case TBO-78440: routes by Region, Priority, Agent Load (2/5), and Specialty Rank (#1) with a recorded audit reason.',
        icon: <ArrowLeftRight className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      },
      {
        id: 'C',
        badge: 'Journey C · MVP-3',
        title: 'Supplier Side Conversations',
        problemSolved: 'Explicit recipients survive ticket transfers',
        script:
          'Open Side Conversations on TBO-78421 or TBO-78435, click "Assign / Transfer Ticket", and verify explicit supplier recipients stay locked.',
        icon: <Lock className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      },
      {
        id: 'D',
        badge: 'Journey D · MVP-4',
        title: 'Travel-Aware SLA & Direct EM Escalation',
        problemSolved: 'Check-in / LCD proximity SLA and EM Queue',
        script:
          'Open TBO-78435 (LCD in 2h 10m → SLA At-Risk) or TBO-78421, click "Escalate", and move ownership directly to Rajesh Mehta’s Escalation Manager queue.',
        icon: <AlertTriangle className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      },
      {
        id: 'E',
        badge: 'Journey E · MVP-5 & MVP-6',
        title: 'Insights Loop & Uncapped Data Export',
        problemSolved: 'Conversation themes to backlog + full data extract',
        script:
          'Open Insights to view weekly top themes (#RefundDelay → PROD-219, #InventorySync → BUG-402), inspect sample tickets, and export uncapped CSV/JSON.',
        icon: <BarChart3 className="w-4 h-4 text-secondary" strokeWidth={1.75} />,
      },
    ];

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-[1360px] mx-auto space-y-8 animate-page">
      {/* Top Header */}
      <div className="stagger-item stagger-1 rounded-card bg-surface border border-subtle p-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-secondary">TicketMind · TBO Operations Platform</div>
          <h1 className="text-xl sm:text-2xl font-semibold text-primary tracking-tight">
            Context-linked B2B travel operations
          </h1>
          <p className="text-sm text-secondary leading-relaxed">
            Six specialized agents write structured outputs to a shared context layer: linking historical{' '}
            <span className="font-mono text-primary">TBOH</span> bookings, classifying travel intent, routing by
            regional availability, calculating Check-in/LCD SLAs, and preserving supplier side threads across transfers.
          </p>
        </div>

        <button
          onClick={() => onOpenTicket('TBO-78421')}
          className="px-4 py-2.5 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium flex items-center gap-2 shrink-0"
        >
          <span>Open Case TBO-78421</span>
          <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stagger-item stagger-2 p-4 rounded-card bg-surface border border-subtle">
          <div className="text-xs text-secondary flex items-center justify-between">
            <span>Linked TBOH Cases</span>
            <Link2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-semibold text-primary mt-2">
            {linkedCases} / {tickets.length}
          </div>
          <div className="text-xs text-secondary mt-1">Native TBOH & intent linkage</div>
        </div>

        <div className="stagger-item stagger-3 p-4 rounded-card bg-surface border border-subtle">
          <div className="text-xs text-secondary flex items-center justify-between">
            <span>SLA At-Risk / Breached</span>
            <Clock className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-semibold text-warn-text mt-2">{atRiskOrBreached} Cases</div>
          <div className="text-xs text-secondary mt-1">Driven by Check-in & LCD proximity</div>
        </div>

        <div className="stagger-item stagger-4 p-4 rounded-card bg-surface border border-subtle">
          <div className="text-xs text-secondary flex items-center justify-between">
            <span>EM Escalation Queue</span>
            <AlertTriangle className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-semibold text-danger-text mt-2">{escalatedCases} Escalated</div>
          <div className="text-xs text-secondary mt-1">Direct owner handoff to EM</div>
        </div>

        <div className="stagger-item stagger-5 p-4 rounded-card bg-surface border border-subtle">
          <div className="text-xs text-secondary flex items-center justify-between">
            <span>Side-Thread Integrity</span>
            <Shield className="w-4 h-4 text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-2xl font-semibold text-success-text mt-2">100% Verified</div>
          <div className="text-xs text-secondary mt-1">Explicit recipients locked on transfer</div>
        </div>
      </div>

      {/* 5 Demo Journeys Grid */}
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-primary">Demo Journeys (A–E)</h2>
          <p className="text-xs text-secondary mt-0.5">
            Select a journey to inspect the corresponding ticket and agent outputs
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {journeys.map((j, idx) => (
            <div
              key={j.id}
              className={`stagger-item stagger-${Math.min(idx + 3, 8)} rounded-card bg-surface border border-subtle hover:border-strong p-5 flex flex-col justify-between gap-4`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium px-2 py-0.5 rounded bg-elevated text-secondary border border-subtle">
                    {j.badge}
                  </span>
                  {j.icon}
                </div>
                <h3 className="text-sm font-semibold text-primary pt-1">{j.title}</h3>
                <div className="text-xs font-medium text-secondary">{j.problemSolved}</div>
                <p className="text-xs text-secondary leading-relaxed">{j.script}</p>
              </div>

              <button
                onClick={() => onLaunchJourney(j.id)}
                className="w-full py-2 px-3 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium flex items-center justify-center gap-2"
              >
                <span>Open Journey {j.id}</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
