import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Lock,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useLiveStore } from '../store/useLiveStore';
import { THEME_TOKENS } from '../theme/tokens';
import { LiveAgentPanes } from './LiveAgentPanes';
import { ModeToggle } from './ui/ModeToggle';
import { SkeletonBlock } from './ui/Primitives';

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

export const LiveWorkspace: React.FC = () => {
  const selectedId = useLiveStore((s) => s.selectedLiveTicketId);
  const ticket = useLiveStore((s) => s.ticketDetail);
  const bookingDetail = useLiveStore((s) => s.bookingDetail);
  const customerDetail = useLiveStore((s) => s.customerDetail);
  const ticketLoading = useLiveStore((s) => s.ticketLoading);
  const ticketError = useLiveStore((s) => s.ticketError);
  const workflow = useLiveStore((s) => s.workflow);

  const selectLiveTicket = useLiveStore((s) => s.selectLiveTicket);
  const refreshSelectedTicket = useLiveStore((s) => s.refreshSelectedTicket);
  const startLiveWorkflow = useLiveStore((s) => s.startLiveWorkflow);

  const [sideThreadOpen, setSideThreadOpen] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(true);

  if (!selectedId) return null;

  const canRunNewWorkflow =
    !workflow.isStreaming && workflow.workflowStatus !== 'awaiting_approval';

  return (
    <div className="flex-1 h-full w-full bg-app flex flex-col overflow-hidden">
      {/* TOP BAR */}
      <header className="min-h-12 py-1.5 px-3 sm:px-4 border-b border-subtle bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => void selectLiveTicket(null)}
            className="px-2 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <ArrowLeft
              size={THEME_TOKENS.icon.size}
              strokeWidth={THEME_TOKENS.icon.strokeWidth}
            />
            <span>Back</span>
          </button>

          <span className="text-xs font-semibold text-primary tabular-nums shrink-0">
            {selectedId}
          </span>

          {ticket && (
            <span className="px-2 py-0.5 rounded-btn bg-elevated border border-subtle text-xs font-medium text-primary">
              {ticket.status}
            </span>
          )}

          {/* Run Live LangGraph Workflow via SSE */}
          <button
            type="button"
            disabled={!canRunNewWorkflow || !ticket}
            onClick={() =>
              void startLiveWorkflow(selectedId, {
                force_new:
                  workflow.workflowStatus === 'completed' ||
                  workflow.workflowStatus === 'partial_failure' ||
                  workflow.workflowStatus === 'failed' ||
                  workflow.workflowStatus === 'rejected',
              })
            }
            className="gemini-ring-btn shrink-0 disabled:opacity-50"
          >
            <span className="px-3 py-1 rounded-full bg-surface hover:bg-hover text-primary text-xs font-medium inline-flex items-center gap-1.5">
              <Play size={11} />
              <span>
                {workflow.isStreaming
                  ? 'Streaming...'
                  : workflow.workflowStatus === 'awaiting_approval'
                  ? 'Awaiting approval'
                  : 'Run AI Workflow'}
              </span>
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refreshSelectedTicket()}
            title="Refresh ticket details"
            className="w-7 h-7 rounded-btn bg-btn hover:bg-hover-strong text-secondary hover:text-primary border border-subtle flex items-center justify-center"
          >
            <RefreshCw size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
          </button>
          <ModeToggle compact />
        </div>
      </header>

      {/* BODY */}
      {ticketLoading && !ticket ? (
        <div className="p-6 max-w-2xl">
          <SkeletonBlock lines={6} />
        </div>
      ) : ticketError && !ticket ? (
        <div className="p-6">
          <div className="p-4 rounded-card bg-danger-bg border border-danger-border text-xs text-danger-text flex items-center gap-2">
            <AlertTriangle size={16} />
            <span>{ticketError}</span>
          </div>
        </div>
      ) : ticket ? (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden p-2.5 gap-2.5 bg-app">
          {/* LEFT 30% WINDOW: Real Ticket, Booking, Messages, Supplier Threads & Timeline */}
          <div className="flex flex-col min-h-0 rounded-card bg-surface border border-strong overflow-hidden w-full lg:w-[32%] lg:shrink-0">
            <div className="h-[38px] px-4 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold text-primary">
                Case details & threads
              </span>
              <span className="text-[11px] font-mono text-secondary tabular-nums">
                {ticket.booking?.id || 'No booking'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {/* Ticket Core Card */}
              <div className="rounded-card bg-app border border-subtle p-3.5 flex flex-col gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-secondary tabular-nums">
                    {ticket.priority} · {ticket.region} · {ticket.intent}
                  </div>
                  <h1 className="text-base font-semibold text-primary leading-snug">
                    {ticket.title}
                  </h1>
                  <p className="text-[11px] text-secondary leading-relaxed">
                    {ticket.description}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-subtle flex flex-col gap-1.5 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-secondary">Agency</span>
                    <span className="text-primary font-medium text-right">
                      {ticket.agency.name} ({ticket.agency.tier})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-secondary">Customer</span>
                    <span className="text-primary text-right">
                      {ticket.customer.full_name} ({ticket.customer.vip_tier})
                      {customerDetail ? ` · ${customerDetail.bookings.length} bookings` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-secondary">Owner</span>
                    <span className="text-primary font-medium">
                      {ticket.owner ? ticket.owner.name : 'Unassigned'}
                    </span>
                  </div>
                  {ticket.booking && (
                    <>
                      <div className="flex justify-between gap-2">
                        <span className="text-secondary">Booking status</span>
                        <span className="text-primary">{ticket.booking.status}</span>
                      </div>
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span className="text-secondary">Check-in</span>
                        <span className="text-primary">
                          {formatUtc(ticket.booking.check_in_date)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span className="text-secondary">LCD cutoff</span>
                        <span className="text-primary">
                          {formatUtc(ticket.booking.last_cancellation_date)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Verified Financial / Booking Context Card */}
              {(bookingDetail || ticket.booking) && (
                <div className="rounded-card bg-app border border-subtle p-3.5 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-primary">
                      Booking & payments
                    </span>
                    <span className="font-mono text-secondary tabular-nums">
                      {(bookingDetail || ticket.booking)!.total_amount}{' '}
                      {(bookingDetail || ticket.booking)!.currency}
                    </span>
                  </div>
                  <div className="text-secondary">
                    {(bookingDetail || ticket.booking)!.property_or_service_name}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-secondary">Confirmation</span>
                    <span className="font-mono text-primary">
                      {(bookingDetail || ticket.booking)!.confirmation_code || 'Missing'}
                    </span>
                  </div>
                  {(bookingDetail?.payments || ticket.booking?.payments || []).map((p) => (
                    <div
                      key={p.id}
                      className="p-2 rounded bg-surface border border-subtle flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-secondary">
                        {p.id} · {p.payment_type}
                      </span>
                      <span
                        className={
                          p.is_duplicate
                            ? 'text-danger-text font-medium'
                            : p.status === 'Pending'
                            ? 'text-warn-text'
                            : 'text-primary'
                        }
                      >
                        {p.status} ({p.amount} {p.currency})
                        {p.is_duplicate ? ' · DUPLICATE' : ''}
                      </span>
                    </div>
                  ))}
                  {(bookingDetail?.cancellations || ticket.booking?.cancellations || []).map(
                    (c) => (
                      <div
                        key={c.id}
                        className="p-2 rounded bg-surface border border-subtle flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-secondary">
                          {c.id} · {c.status}
                        </span>
                        <span className="text-primary">
                          {c.supplier_credit_note || 'No CN'} ·{' '}
                          {c.refund_settled ? 'Settled' : 'Unsettled'}
                        </span>
                      </div>
                    )
                  )}
                </div>
              )}

              {/* Conversation Thread (External vs Internal clearly marked) */}
              {ticket.messages.length > 0 && (
                <div className="rounded-card bg-app border border-subtle p-3.5 space-y-2.5">
                  <h2 className="text-xs font-semibold text-primary">
                    Conversation ({ticket.messages.length})
                  </h2>
                  <div className="space-y-2">
                    {ticket.messages.map((msg) => {
                      const isInternal = msg.visibility === 'internal';
                      return (
                        <div
                          key={msg.id}
                          className={`p-2.5 rounded-card bg-surface border border-subtle space-y-1 ${
                            isInternal ? 'border-l-2 border-l-strong' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-primary">{msg.sender_name}</span>
                            <span className="text-[10px] text-muted tabular-nums">
                              {formatUtc(msg.created_at)}
                            </span>
                          </div>
                          <div className="text-[10px] text-secondary">
                            {msg.sender_role} ·{' '}
                            {isInternal ? 'Internal note (hidden from agency)' : 'External'}
                          </div>
                          <p className="text-[11px] text-secondary leading-relaxed">
                            {msg.content}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Supplier Side Threads with Locked Recipients */}
              {ticket.side_threads.length > 0 && (
                <div className="rounded-card bg-app border border-subtle overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setSideThreadOpen((o) => !o)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-hover"
                  >
                    <span className="text-xs font-semibold text-primary">
                      Supplier & side threads ({ticket.side_threads.length})
                    </span>
                    {sideThreadOpen ? (
                      <ChevronUp size={14} className="text-secondary" />
                    ) : (
                      <ChevronDown size={14} className="text-secondary" />
                    )}
                  </button>

                  {sideThreadOpen && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-subtle space-y-3">
                      {ticket.side_threads.map((st) => (
                        <div key={st.id} className="space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-primary">{st.subject}</span>
                            <span className="px-1.5 py-0.5 rounded bg-surface border border-subtle text-[10px] text-secondary">
                              {st.thread_type}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {st.recipients.map((r) => (
                              <span
                                key={r.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-subtle font-mono text-[10px] text-secondary"
                              >
                                {r.is_locked && <Lock size={9} />}
                                <span>{r.email}</span>
                              </span>
                            ))}
                          </div>
                          {st.messages.map((m) => (
                            <div
                              key={m.id}
                              className="p-2 rounded bg-surface border border-subtle space-y-0.5 text-[11px]"
                            >
                              <div className="flex justify-between">
                                <span className="font-medium text-primary">{m.sender_name}</span>
                                <span className="text-[10px] text-muted">{m.sender_role}</span>
                              </div>
                              <p className="text-secondary leading-relaxed">{m.content}</p>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Activity Timeline */}
              <div className="rounded-card bg-app border border-subtle overflow-hidden">
                <button
                  type="button"
                  onClick={() => setTimelineOpen((o) => !o)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-hover"
                >
                  <span className="text-xs font-semibold text-primary">
                    Activity timeline ({ticket.timeline_events.length})
                  </span>
                  {timelineOpen ? (
                    <ChevronUp size={14} className="text-secondary" />
                  ) : (
                    <ChevronDown size={14} className="text-secondary" />
                  )}
                </button>

                {timelineOpen && (
                  <div className="px-3.5 pb-3.5 pt-2.5 border-t border-subtle">
                    <div className="relative pl-3.5 border-l border-subtle space-y-2.5">
                      {ticket.timeline_events.map((ev) => (
                        <div key={ev.id} className="relative space-y-0.5">
                          <span className="absolute -left-[18px] top-1.5 w-2 h-2 rounded-full bg-secondary border border-app" />
                          <div className="flex justify-between gap-2 text-[11px]">
                            <span className="font-medium text-primary">
                              {ev.actor_name} · {ev.event_type}
                            </span>
                            <span className="text-[10px] text-muted tabular-nums shrink-0">
                              {formatUtc(ev.created_at)}
                            </span>
                          </div>
                          <p className="text-[11px] text-secondary leading-snug">{ev.summary}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT 68% WINDOW: 5 Live LangGraph Agent Panes + Approval Panel */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <LiveAgentPanes animateText={workflow.isStreaming} />
          </div>
        </div>
      ) : null}
    </div>
  );
};
