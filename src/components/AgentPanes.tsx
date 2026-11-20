import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  Flag,
  Link2,
  RotateCcw,
  Tag,
} from 'lucide-react';
import {
  AGENT_PANE_META,
  INTENT_LABELS,
  INTENT_OPTIONS,
} from '../data/seed';
import {
  useSequentialReveal,
  useStream,
  useThinkingPhases,
} from '../hooks/useStream';
import { useOpsStore } from '../store/useOpsStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import {
  AgentStatusDot,
  ModalShell,
  SkeletonBlock,
  SlaIndicator,
  StatusPill,
} from './ui/Primitives';

interface AgentPanesProps {
  ticketId: string;
  onOpenOverrideModal: () => void;
  onOpenEscalateModal: () => void;
}

const ThinkingStageBanner: React.FC<{ label: string }> = ({ label }) => (
  <div className="space-y-3 py-1">
    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-btn bg-app border border-subtle text-xs text-secondary">
      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot shrink-0" />
      <motion.span
        key={label}
        initial={{ opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MOTION_TRANSITIONS.micro}
      >
        {label}
      </motion.span>
    </div>
    <SkeletonBlock lines={3} />
  </div>
);

export const AgentPanes: React.FC<AgentPanesProps> = ({
  ticketId,
  onOpenOverrideModal,
  onOpenEscalateModal,
}) => {
  const ticket = useOpsStore((s) => s.tickets[ticketId]);
  const output = useOpsStore((s) => s.agentOutputs[ticketId]);
  const linkedPool = useOpsStore((s) => s.linkedTicketsPool);
  const paneStatuses = useOpsStore((s) => s.paneStatuses);
  const setPaneStatus = useOpsStore((s) => s.setPaneStatus);

  const changeIntent = useOpsStore((s) => s.changeIntent);
  const linkTicket = useOpsStore((s) => s.linkTicket);
  const flagProductIssue = useOpsStore((s) => s.flagProductIssue);
  const acceptRouting = useOpsStore((s) => s.acceptRouting);
  const unassignTicket = useOpsStore((s) => s.unassignTicket);
  const setPendingTicket = useOpsStore((s) => s.setPendingTicket);
  const replayAgents = useOpsStore((s) => s.replayAgents);

  // Collapsible states for each pane
  const [collapsed, setCollapsed] = useState<{
    context: boolean;
    routing: boolean;
    sla: boolean;
  }>({
    context: false,
    routing: false,
    sla: false,
  });

  // Mobile/Tablet active tab (< lg screens): 'all' (stacked parallel view) or individual focus
  const [mobileTab, setMobileTab] = useState<'all' | 'context' | 'routing' | 'sla'>('all');

  const containerRef = useRef<HTMLDivElement | null>(null);

  // Sub-modals & popovers for Pane 1 actions
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [intentDropdownOpen, setIntentDropdownOpen] = useState(false);
  const [flagDropdownOpen, setFlagDropdownOpen] = useState(false);

  // PANE 1: Context Keeper Thinking Phases → Word Stream → Linked Tickets Reveal
  const contextStarted = paneStatuses.context !== 'idle';
  const {
    currentPhaseLabel: contextThinkingLabel,
    isThinking: isContextThinking,
    isThinkingComplete: isContextThinkingDone,
  } = useThinkingPhases(AGENT_PANE_META.context.thinkingStages, contextStarted);

  const {
    displayedText: streamedContext,
    isStreaming: isContextStreaming,
    isComplete: isContextStreamDone,
  } = useStream(output?.contextSummary || '', isContextThinkingDone);

  const linkedItems = (output?.linkedTicketIds || [])
    .map((id) => linkedPool.find((lt) => lt.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const { visibleCount: visibleLinkedCount } = useSequentialReveal(
    linkedItems.length,
    isContextStreamDone,
    () => {
      if (paneStatuses.context === 'running') {
        setPaneStatus('context', 'done');
      }
    }
  );

  // PANE 2: Routing Agent Thinking Phases → Sequential Audit Trail Reveal
  const routingStarted = paneStatuses.routing !== 'idle';
  const {
    currentPhaseLabel: routingThinkingLabel,
    isThinking: isRoutingThinking,
    isThinkingComplete: isRoutingThinkingDone,
  } = useThinkingPhases(AGENT_PANE_META.routing.thinkingStages, routingStarted);

  const routingSteps = output?.routingSteps || [];
  const { visibleCount: visibleRoutingCount, isDone: isRoutingStepsDone } =
    useSequentialReveal(routingSteps.length, isRoutingThinkingDone, () => {
      if (paneStatuses.routing === 'running') {
        setPaneStatus('routing', 'done');
      }
    });

  // PANE 3: SLA Sentinel Thinking Phases → SLA Reveal & Animated Progress Bar
  const slaStarted = paneStatuses.sla !== 'idle';
  const {
    currentPhaseLabel: slaThinkingLabel,
    isThinking: isSlaThinking,
    isThinkingComplete: isSlaThinkingDone,
  } = useThinkingPhases(AGENT_PANE_META.sla.thinkingStages, slaStarted, () => {
    if (paneStatuses.sla === 'running') {
      setPaneStatus('sla', 'done');
    }
  });

  if (!ticket || !output) return null;

  const unlinkedCandidates = linkedPool.filter(
    (lt) => !output.linkedTicketIds.includes(lt.id)
  );

  const renderContextBody = () => (
    <div className="flex-1 flex flex-col justify-between min-h-0">
      <div className="p-4 overflow-y-auto space-y-3 flex-1">
        {!contextStarted ? (
          <SkeletonBlock lines={4} />
        ) : isContextThinking && contextThinkingLabel ? (
          <ThinkingStageBanner label={contextThinkingLabel} />
        ) : (
          <>
            <p className="text-xs text-primary leading-relaxed">
              <span>{streamedContext}</span>
              {isContextStreaming && (
                <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-primary animate-stream-cursor" />
              )}
            </p>

            {/* Linked Tickets List (Fades in item by item after stream completes) */}
            {isContextStreamDone && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] text-secondary">
                  <span>Linked tickets ({linkedItems.length})</span>
                  <span className="font-mono tabular-nums">{ticket.tboh}</span>
                </div>

                {linkedItems.length === 0 ? (
                  <div className="p-2.5 rounded-card bg-app border border-subtle text-xs text-secondary">
                    No linked tickets yet.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <AnimatePresence initial={false}>
                      {linkedItems.slice(0, visibleLinkedCount).map((lt) => (
                        <motion.div
                          key={lt.id}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={MOTION_TRANSITIONS.micro}
                          className="p-2.5 rounded-card bg-app border border-subtle flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-primary tabular-nums">
                                {lt.id}
                              </span>
                              <span className="text-[11px] text-secondary truncate">
                                {lt.matchReason}
                              </span>
                            </div>
                            <div className="text-secondary truncate mt-0.5">{lt.title}</div>
                          </div>
                          <StatusPill status={lt.status} />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Pane 1 Action Footer */}
      <div className="px-4 py-2.5 border-t border-subtle bg-elevated/50 flex flex-wrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setLinkModalOpen(true)}
          className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
        >
          <Link2 size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
          <span>Link tickets</span>
        </button>

        {/* Change Intent Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setIntentDropdownOpen((o) => !o);
              setFlagDropdownOpen(false);
            }}
            className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Tag size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span>Change intent</span>
          </button>

          <AnimatePresence>
            {intentDropdownOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={MOTION_TRANSITIONS.micro}
                className="absolute bottom-9 left-0 z-40 w-48 rounded-card bg-elevated border border-strong p-1"
              >
                {INTENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      changeIntent(ticket.id, opt.id);
                      setIntentDropdownOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-btn text-left text-xs flex items-center justify-between ${
                      ticket.intent === opt.id
                        ? 'bg-hover-strong text-primary font-medium'
                        : 'text-secondary hover:text-primary hover:bg-hover'
                    }`}
                  >
                    <span>{opt.label}</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Flag as Product Issue Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setFlagDropdownOpen((o) => !o);
              setIntentDropdownOpen(false);
            }}
            className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Flag size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span>Flag as product issue</span>
          </button>

          <AnimatePresence>
            {flagDropdownOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={MOTION_TRANSITIONS.micro}
                className="absolute bottom-9 left-0 z-40 w-48 rounded-card bg-elevated border border-strong p-1"
              >
                {['refund delay', 'inventory sync', 'special request'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      flagProductIssue(ticket.id, tag);
                      setFlagDropdownOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-secondary hover:text-primary hover:bg-hover flex items-center justify-between"
                  >
                    <span>{tag}</span>
                    {ticket.themes.includes(tag) && (
                      <span className="text-[10px] text-primary">Added</span>
                    )}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );

  const renderRoutingBody = () => (
    <div className="flex-1 flex flex-col justify-between min-h-0">
      <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
        {!routingStarted ? (
          <SkeletonBlock lines={4} />
        ) : isRoutingThinking && routingThinkingLabel ? (
          <ThinkingStageBanner label={routingThinkingLabel} />
        ) : (
          <>
            <div className="space-y-1.5">
              {routingSteps.slice(0, visibleRoutingCount).map((step, idx) => (
                <motion.div
                  key={`${step.label}-${idx}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={MOTION_TRANSITIONS.micro}
                  className="flex items-baseline justify-between gap-3 text-xs py-1 border-b border-subtle last:border-b-0"
                >
                  <span className="text-secondary shrink-0">{step.label}</span>
                  <span className="text-primary text-right tabular-nums">{step.value}</span>
                </motion.div>
              ))}
            </div>

            {isRoutingStepsDone && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={MOTION_TRANSITIONS.micro}
                className="p-3 rounded-card bg-app border border-subtle space-y-1"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-secondary">Assigned to</span>
                  <span className="font-semibold text-primary">{output.assignee}</span>
                </div>
                <p className="text-[11px] text-secondary leading-relaxed">
                  {output.routingReason}
                </p>
              </motion.div>
            )}
          </>
        )}
      </div>

      {/* Pane 2 Action Footer */}
      <div className="px-4 py-2.5 border-t border-subtle bg-elevated/50 flex flex-wrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => acceptRouting(ticket.id)}
          className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
        >
          Accept routing
        </button>
        <button
          type="button"
          onClick={onOpenOverrideModal}
          className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
        >
          Override
        </button>
        <button
          type="button"
          onClick={() => unassignTicket(ticket.id)}
          className="px-2.5 py-1 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
        >
          Unassign
        </button>
      </div>
    </div>
  );

  const renderSlaBody = () => {
    const sla = output.slaData;
    const barColor =
      sla.slaState === 'Breached'
        ? 'bg-danger-text'
        : sla.slaState === 'At risk'
        ? 'bg-warn-text'
        : 'bg-success-text';

    return (
      <div className="flex-1 flex flex-col justify-between min-h-0">
        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {!slaStarted ? (
            <SkeletonBlock lines={3} />
          ) : isSlaThinking && slaThinkingLabel ? (
            <ThinkingStageBanner label={slaThinkingLabel} />
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={MOTION_TRANSITIONS.micro}
              className="space-y-3"
            >
              {/* Status & Proximity Row */}
              <div className="flex items-center justify-between gap-2">
                <SlaIndicator state={sla.slaState} text={sla.hoursLeft} />
                {(sla.ownedByEM || ticket.status === 'Escalated') && (
                  <span className="px-2 py-0.5 rounded bg-danger-bg text-danger-text border border-danger-border text-[11px] font-medium">
                    Owned by Escalation Manager
                  </span>
                )}
              </div>

              {/* Animated SLA Progress Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-secondary tabular-nums">
                  <span>SLA window used</span>
                  <span>{sla.percentUsed}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-app border border-subtle overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: isSlaThinkingDone ? `${Math.min(100, sla.percentUsed)}%` : 0 }}
                    transition={MOTION_TRANSITIONS.layout}
                    className={`h-full ${barColor}`}
                  />
                </div>
              </div>

              {/* Check-in & LCD Proximity */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-card bg-app border border-subtle">
                  <div className="text-[11px] text-secondary">Check-in proximity</div>
                  <div className="text-xs font-semibold text-primary tabular-nums mt-0.5">
                    In {sla.checkInIn} ({ticket.checkInDate})
                  </div>
                </div>
                <div className="p-2.5 rounded-card bg-app border border-subtle">
                  <div className="text-[11px] text-secondary">LCD cutoff</div>
                  <div className="text-xs font-semibold text-primary tabular-nums mt-0.5">
                    In {sla.lcdIn} ({ticket.lcd})
                  </div>
                </div>
              </div>

              {sla.standardSlaComparison && (
                <div className="text-[11px] text-secondary">
                  {sla.standardSlaComparison}
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Pane 3 Action Footer */}
        <div className="px-4 py-2.5 border-t border-subtle bg-elevated/50 flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenEscalateModal}
            className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
          >
            Escalate to manager
          </button>
          <button
            type="button"
            onClick={() => setPendingTicket(ticket.id)}
            className="px-2.5 py-1 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
          >
            Set pending
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Segmented Right Section:
          - Top Window (50% height): Context Keeper (distinct bordered window)
          - Bottom Row (50% height): Routing Agent (left 50% bordered window) & SLA Sentinel (right 50% bordered window) */}
      <div
        ref={containerRef}
        className="hidden lg:flex flex-col h-full w-full gap-3 bg-app overflow-hidden select-none"
      >
        {/* WINDOW 2 (TOP 50% OF RIGHT SECTION): Context Keeper */}
        <div
          className={`flex flex-col min-h-[38px] rounded-card bg-surface border border-strong overflow-hidden ${
            collapsed.context
              ? 'h-[38px] shrink-0'
              : collapsed.routing && collapsed.sla
              ? 'flex-1'
              : 'h-1/2 shrink-0'
          }`}
        >
          <div className="h-[38px] px-4 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AgentStatusDot status={paneStatuses.context} />
              <span className="text-xs font-semibold text-primary">
                {AGENT_PANE_META.context.name}
              </span>
              <span className="text-xs text-secondary truncate">
                ·{' '}
                {isContextThinking && contextThinkingLabel
                  ? contextThinkingLabel
                  : isContextStreaming
                  ? 'Streaming summary...'
                  : AGENT_PANE_META.context.shortLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                setCollapsed((c) => ({ ...c, context: !c.context }))
              }
              aria-label="Toggle Context Keeper pane"
              className="text-secondary hover:text-primary p-1"
            >
              {collapsed.context ? (
                <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              ) : (
                <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              )}
            </button>
          </div>
          {!collapsed.context && renderContextBody()}
        </div>

        {/* BOTTOM 50% ROW OF RIGHT SECTION: 2 Segmented Windows Side-by-Side */}
        <div className="flex-1 min-h-0 flex flex-row gap-3 overflow-hidden">
          {/* WINDOW 3 (BOTTOM-LEFT 50%): Routing Agent */}
          <div className="w-1/2 h-full flex flex-col rounded-card bg-surface border border-strong overflow-hidden">
            <div className="h-[38px] px-4 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AgentStatusDot status={paneStatuses.routing} />
                <span className="text-xs font-semibold text-primary">
                  {AGENT_PANE_META.routing.name}
                </span>
                <span className="text-xs text-secondary truncate">
                  ·{' '}
                  {isRoutingThinking && routingThinkingLabel
                    ? routingThinkingLabel
                    : paneStatuses.routing === 'running'
                    ? 'Evaluating routing audit...'
                    : AGENT_PANE_META.routing.shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((c) => ({ ...c, routing: !c.routing }))
                }
                aria-label="Toggle Routing Agent pane"
                className="text-secondary hover:text-primary p-1"
              >
                {collapsed.routing ? (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>
            {!collapsed.routing && renderRoutingBody()}
          </div>

          {/* WINDOW 4 (BOTTOM-RIGHT 50%): SLA Sentinel */}
          <div className="w-1/2 h-full flex flex-col rounded-card bg-surface border border-strong overflow-hidden">
            <div className="h-[38px] px-4 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AgentStatusDot status={paneStatuses.sla} />
                <span className="text-xs font-semibold text-primary">
                  {AGENT_PANE_META.sla.name}
                </span>
                <span className="text-xs text-secondary truncate">
                  ·{' '}
                  {isSlaThinking && slaThinkingLabel
                    ? slaThinkingLabel
                    : AGENT_PANE_META.sla.shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed((c) => ({ ...c, sla: !c.sla }))}
                aria-label="Toggle SLA Sentinel pane"
                className="text-secondary hover:text-primary p-1"
              >
                {collapsed.sla ? (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>
            {!collapsed.sla && renderSlaBody()}
          </div>
        </div>
      </div>

      {/* Narrow Screen Stack / Tabs (< lg) — All 3 agent animations stream in parallel */}
      <div className="lg:hidden flex flex-col gap-3 min-h-[340px]">
        {/* Mobile Filter Bar & Quick Replay */}
        <div className="p-1.5 rounded-card bg-surface border border-subtle flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            <button
              type="button"
              onClick={() => setMobileTab('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-btn transition-colors shrink-0 ${
                mobileTab === 'all'
                  ? 'bg-hover-strong text-primary border border-subtle'
                  : 'text-secondary hover:text-primary hover:bg-hover'
              }`}
            >
              <span>All 3 Copilots</span>
            </button>

            {(
              [
                { key: 'context', label: 'Context', status: paneStatuses.context },
                { key: 'routing', label: 'Routing', status: paneStatuses.routing },
                { key: 'sla', label: 'SLA', status: paneStatuses.sla },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMobileTab(tab.key)}
                className={`px-2 py-1 text-xs font-medium rounded-btn flex items-center gap-1.5 transition-colors shrink-0 ${
                  mobileTab === tab.key
                    ? 'bg-hover-strong text-primary border border-subtle'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                <AgentStatusDot status={tab.status} />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={replayAgents}
            title="Replay agent streams"
            className="px-2 py-1 text-[11px] font-medium rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle inline-flex items-center gap-1 shrink-0 ml-auto"
          >
            <RotateCcw size={12} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <span className="hidden xs:inline">Replay</span>
          </button>
        </div>

        {/* Mobile Pane 1: Context Keeper (Mounted if 'all' or 'context') */}
        {(mobileTab === 'all' || mobileTab === 'context') && (
          <div className="flex flex-col rounded-card bg-surface border border-strong overflow-hidden min-h-[220px]">
            <div className="h-[38px] px-3.5 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AgentStatusDot status={paneStatuses.context} />
                <span className="text-xs font-semibold text-primary">
                  {AGENT_PANE_META.context.name}
                </span>
                <span className="text-xs text-secondary truncate">
                  ·{' '}
                  {isContextThinking && contextThinkingLabel
                    ? contextThinkingLabel
                    : isContextStreaming
                    ? 'Streaming summary...'
                    : AGENT_PANE_META.context.shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((c) => ({ ...c, context: !c.context }))
                }
                aria-label="Toggle Context Keeper pane"
                className="text-secondary hover:text-primary p-1"
              >
                {collapsed.context ? (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>
            {!collapsed.context && renderContextBody()}
          </div>
        )}

        {/* Mobile Pane 2: Routing Agent (Mounted if 'all' or 'routing') */}
        {(mobileTab === 'all' || mobileTab === 'routing') && (
          <div className="flex flex-col rounded-card bg-surface border border-strong overflow-hidden min-h-[220px]">
            <div className="h-[38px] px-3.5 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AgentStatusDot status={paneStatuses.routing} />
                <span className="text-xs font-semibold text-primary">
                  {AGENT_PANE_META.routing.name}
                </span>
                <span className="text-xs text-secondary truncate">
                  ·{' '}
                  {isRoutingThinking && routingThinkingLabel
                    ? routingThinkingLabel
                    : paneStatuses.routing === 'running'
                    ? 'Evaluating routing audit...'
                    : AGENT_PANE_META.routing.shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((c) => ({ ...c, routing: !c.routing }))
                }
                aria-label="Toggle Routing Agent pane"
                className="text-secondary hover:text-primary p-1"
              >
                {collapsed.routing ? (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>
            {!collapsed.routing && renderRoutingBody()}
          </div>
        )}

        {/* Mobile Pane 3: SLA Sentinel (Mounted if 'all' or 'sla') */}
        {(mobileTab === 'all' || mobileTab === 'sla') && (
          <div className="flex flex-col rounded-card bg-surface border border-strong overflow-hidden min-h-[220px]">
            <div className="h-[38px] px-3.5 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AgentStatusDot status={paneStatuses.sla} />
                <span className="text-xs font-semibold text-primary">
                  {AGENT_PANE_META.sla.name}
                </span>
                <span className="text-xs text-secondary truncate">
                  ·{' '}
                  {isSlaThinking && slaThinkingLabel
                    ? slaThinkingLabel
                    : AGENT_PANE_META.sla.shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCollapsed((c) => ({ ...c, sla: !c.sla }))}
                aria-label="Toggle SLA Sentinel pane"
                className="text-secondary hover:text-primary p-1"
              >
                {collapsed.sla ? (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>
            {!collapsed.sla && renderSlaBody()}
          </div>
        )}
      </div>

      {/* Link Tickets Picker Modal */}
      <ModalShell
        open={linkModalOpen}
        title="Link related ticket"
        subtitle={`Attach historical TBOH or agency cases to ${ticket.id}`}
        onClose={() => setLinkModalOpen(false)}
      >
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {unlinkedCandidates.length === 0 ? (
            <div className="p-4 rounded-card bg-surface border border-subtle text-xs text-secondary text-center">
              All available historical tickets in the pool are already linked.
            </div>
          ) : (
            unlinkedCandidates.map((cand) => (
              <div
                key={cand.id}
                className="p-3 rounded-card bg-surface border border-subtle flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-primary tabular-nums">
                      {cand.id}
                    </span>
                    <span className="font-mono text-secondary tabular-nums">
                      {cand.tboh}
                    </span>
                    <span className="text-secondary">
                      · {INTENT_LABELS[cand.intent]}
                    </span>
                  </div>
                  <div className="text-xs text-secondary truncate mt-0.5">
                    {cand.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    linkTicket(ticket.id, cand.id);
                    setLinkModalOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium shrink-0"
                >
                  Link
                </button>
              </div>
            ))
          )}
        </div>
      </ModalShell>
    </>
  );
};
