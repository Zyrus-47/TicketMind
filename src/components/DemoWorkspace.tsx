import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Lock,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useDemoWorkflowStore } from '../store/useDemoWorkflowStore';
import { THEME_TOKENS } from '../theme/tokens';
import { LiveAgentPanes } from './LiveAgentPanes';
import { ModeToggle } from './ui/ModeToggle';

function formatUtc(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  } catch {
    return iso;
  }
}

export const DemoWorkspace: React.FC = () => {
  const selectedId = useDemoWorkflowStore((s) => s.selectedDemoTicketId);
  const demoCase = useDemoWorkflowStore((s) =>
    s.selectedDemoTicketId ? s.cases[s.selectedDemoTicketId] : null
  );
  const selectDemoTicket = useDemoWorkflowStore((s) => s.selectDemoTicket);
  const startDemoStream = useDemoWorkflowStore((s) => s.startDemoStream);
  const completeDemoStreamImmediately = useDemoWorkflowStore(
    (s) => s.completeDemoStreamImmediately
  );
  const applyDemoDecision = useDemoWorkflowStore((s) => s.applyDemoDecision);
  const resetDemoCase = useDemoWorkflowStore((s) => s.resetDemoCase);

  const [sideThreadOpen, setSideThreadOpen] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(true);

  if (!selectedId || !demoCase) return null;

  const { ticket, workflow, scenarioTag } = demoCase;

  return (
    <div className="flex-1 h-full w-full bg-app flex flex-col overflow-hidden">
      {/* TOP BAR */}
      <header className="min-h-12 py-1.5 px-3 sm:px-4 border-b border-subtle bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <button
            type="button"
            onClick={() => selectDemoTicket(null)}
            className="px-2 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <ArrowLeft
              size={THEME_TOKENS.icon.size}
              strokeWidth={THEME_TOKENS.icon.strokeWidth}
            />
            <span>Back</span>
          </button>

          <span className="text-xs font-semibold text-primary tabular-nums shrink-0">
            {ticket.id}
          </span>

          <span className="px-2 py-0.5 rounded-btn bg-elevated border border-subtle text-xs font-medium text-primary">
            {ticket.status}
          </span>

          <span className="px-2 py-0.5 rounded-btn bg-warn-bg border border-warn-border text-[10px] font-medium text-warn-text shrink-0">
            Demo Mode · Static Precomputed
          </span>

          {/* Replay Animated 5-Agent Demo Stream */}
          <button
            type="button"
            disabled={workflow.isStreaming}
            onClick={() => startDemoStream(ticket.id)}
            className="gemini-ring-btn shrink-0 disabled:opacity-70"
          >
            <span className="px-3 py-1 rounded-full bg-surface hover:bg-hover text-primary text-xs font-medium inline-flex items-center gap-1.5">
              {workflow.isStreaming ? (
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot" />
              ) : (
                <Play size={11} />
              )}
              <span>{workflow.isStreaming ? 'Streaming Demo...' : 'Replay Demo Stream'}</span>
            </span>
          </button>

          <span className="hidden lg:inline text-[11px] text-secondary truncate">
            {scenarioTag}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => resetDemoCase(ticket.id)}
            title="Reset demo case to initial precomputed state"
            className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-secondary hover:text-primary border border-subtle text-xs inline-flex items-center gap-1.5"
          >
            <RotateCcw size={12} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span className="hidden sm:inline">Reset Demo</span>
          </button>
          <ModeToggle compact />
        </div>
      </header>

      {/* SPLIT WORKSPACE (32% Left Case Context / 68% Right 5 Precomputed Agents) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden p-2.5 gap-2.5 bg-app">
        {/* LEFT COLUMN */}
        <section className="flex flex-col min-h-0 rounded-card bg-surface border border-strong overflow-hidden w-full lg:w-[32%] lg:shrink-0">
          <div className="h-[38px] px-3.5 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-primary">
              Case details &amp; threads
            </span>
            <span className="text-[11px] font-mono text-secondary tabular-nums">
              {ticket.booking?.id || 'No booking'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-muted">
              Demo mode (static data)
            </div>
            <h1 className="text-sm sm:text-base font-semibold text-primary leading-snug">
              {ticket.title}
            </h1>
            <p className="text-xs text-secondary leading-relaxed">{ticket.description}</p>
          </div>

          {/* Core Ticket Metadata */}
          <div className="grid grid-cols-2 gap-2 p-3 rounded-card bg-surface border border-subtle text-xs">
            <div>
              <div className="text-[10px] text-muted">Agency</div>
              <div className="font-medium text-primary">
                {ticket.agency.name} ({ticket.agency.tier})
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted">Customer</div>
              <div className="font-medium text-primary">
                {ticket.customer.full_name} ({ticket.customer.vip_tier})
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted">Assigned owner</div>
              <div className="font-medium text-primary" data-testid="demo-ticket-owner">
                {ticket.owner ? `${ticket.owner.name} (${ticket.owner.region})` : 'Unassigned'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted">Priority / Region</div>
              <div className="font-medium text-primary">
                {ticket.priority} · {ticket.region}
              </div>
            </div>
          </div>

          {/* Booking, Payments & Cancellations */}
          {ticket.booking && (
            <div className="p-3.5 rounded-card bg-surface border border-subtle space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-primary">Booking {ticket.booking.id}</span>
                <span className="px-2 py-0.5 rounded bg-app border border-subtle text-[10px] text-secondary">
                  {ticket.booking.status}
                </span>
              </div>
              <div className="text-secondary">{ticket.booking.property_or_service_name}</div>
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-subtle">
                <div>
                  <span className="text-muted">Amount: </span>
                  <span className="font-mono text-primary">
                    {ticket.booking.currency} {ticket.booking.total_amount}
                  </span>
                </div>
                <div>
                  <span className="text-muted">Supplier: </span>
                  <span className="text-primary">{ticket.booking.supplier.name}</span>
                </div>
                <div>
                  <span className="text-muted">Check-in: </span>
                  <span className="font-mono text-secondary">
                    {formatUtc(ticket.booking.check_in_date)}
                  </span>
                </div>
                <div>
                  <span className="text-muted">LCD: </span>
                  <span className="font-mono text-secondary">
                    {formatUtc(ticket.booking.last_cancellation_date)}
                  </span>
                </div>
                <div>
                  <span className="text-muted">Confirmation: </span>
                  <span className="font-mono text-primary">
                    {ticket.booking.confirmation_code || 'Missing'}
                  </span>
                </div>
                <div>
                  <span className="text-muted">PNR Synced: </span>
                  <span className="font-mono text-primary">
                    {ticket.booking.pnr_synced ? 'Yes' : 'No'}
                  </span>
                </div>
              </div>

              {ticket.booking.payments.length > 0 && (
                <div className="pt-2 border-t border-subtle space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted">
                    Payments &amp; Refunds
                  </div>
                  {ticket.booking.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 text-[11px] p-2 rounded bg-app border border-subtle"
                    >
                      <span className="font-mono text-primary">
                        {p.id} · {p.payment_type}
                        {p.is_duplicate ? ' [DUPLICATE]' : ''}
                      </span>
                      <span className="font-mono text-secondary">
                        {p.currency} {p.amount} · {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {ticket.booking.cancellations.length > 0 && (
                <div className="pt-2 border-t border-subtle space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted">
                    Cancellations
                  </div>
                  {ticket.booking.cancellations.map((c) => (
                    <div
                      key={c.id}
                      className="p-2 rounded bg-app border border-subtle text-[11px] space-y-0.5"
                    >
                      <div className="flex justify-between">
                        <span className="font-mono text-primary">
                          {c.id} · {c.status}
                        </span>
                        <span className="font-mono text-secondary">
                          CN: {c.supplier_credit_note || 'Pending'}
                        </span>
                      </div>
                      <div className="text-secondary">
                        Penalty: {c.cancellation_penalty} · Refund: {c.refund_amount} · Settled:{' '}
                        {c.refund_settled ? 'Yes' : 'No'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Conversation Messages (External vs Internal clearly distinguished) */}
          <div className="rounded-card bg-surface border border-subtle overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-subtle flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">
                Conversation ({ticket.messages.length})
              </span>
              <span className="text-[10px] text-muted">External vs Internal visibility</span>
            </div>
            <div className="p-3 space-y-2.5">
              {ticket.messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-2.5 rounded-card border text-xs space-y-1 ${
                    m.visibility === 'internal'
                      ? 'bg-warn-bg border-warn-border'
                      : 'bg-app border-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-primary">
                      {m.sender_name}{' '}
                      <span className="font-normal text-secondary">({m.sender_role})</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-surface border border-subtle text-[10px] uppercase">
                      {m.visibility}
                    </span>
                  </div>
                  <p className="text-secondary leading-relaxed">{m.content}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Supplier Side Threads with Locked Recipients */}
          {ticket.side_threads.length > 0 && (
            <div className="rounded-card bg-surface border border-subtle overflow-hidden">
              <button
                type="button"
                onClick={() => setSideThreadOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 border-b border-subtle flex items-center justify-between text-xs font-semibold text-primary"
              >
                <span>Supplier Side Threads ({ticket.side_threads.length})</span>
                {sideThreadOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {sideThreadOpen && (
                <div className="p-3 space-y-3">
                  {ticket.side_threads.map((st) => (
                    <div
                      key={st.id}
                      className="p-2.5 rounded-card bg-app border border-subtle space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-primary">{st.subject}</span>
                        <span className="text-[10px] text-secondary">{st.status}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {st.recipients.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-subtle text-[10px] text-primary font-mono"
                          >
                            {r.is_locked && <Lock size={10} className="text-warn-text" />}
                            <span>{r.email}</span>
                          </span>
                        ))}
                      </div>
                      {st.messages.map((sm) => (
                        <div
                          key={sm.id}
                          className="p-2 rounded bg-surface border border-subtle text-[11px] space-y-0.5"
                        >
                          <div className="font-medium text-primary">{sm.sender_name}</div>
                          <div className="text-secondary">{sm.content}</div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Audit Timeline */}
          <div className="rounded-card bg-surface border border-subtle overflow-hidden">
            <button
              type="button"
              onClick={() => setTimelineOpen((v) => !v)}
              className="w-full px-3.5 py-2.5 border-b border-subtle flex items-center justify-between text-xs font-semibold text-primary"
            >
              <span>Audit Timeline ({ticket.timeline_events.length})</span>
              {timelineOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {timelineOpen && (
              <div className="p-3 space-y-2 text-[11px]">
                {ticket.timeline_events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2 rounded bg-app border border-subtle space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-primary">{ev.actor_name}</span>
                      <span className="font-mono text-[10px] text-muted">
                        {formatUtc(ev.created_at)}
                      </span>
                    </div>
                    <div className="text-secondary">{ev.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </section>

        {/* RIGHT COLUMN — All 5 Precomputed Agent Panels + Simulated Human Approval */}
        <section className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <LiveAgentPanes
            mode="demo"
            workflowOverride={workflow}
            onResumeOverride={(payload) => applyDemoDecision(ticket.id, payload)}
            onSkipStream={() => completeDemoStreamImmediately(ticket.id)}
            animateText={!demoCase.instantReveal}
            streamRunId={demoCase.streamRunId}
          />
        </section>
      </div>
    </div>
  );
};
