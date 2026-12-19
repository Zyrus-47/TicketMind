import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  INTENT_LABELS,
  INTENT_MACROS,
  ROLE_META,
} from '../data/seed';
import { RoleId } from '../data/types';
import { useAgentOrchestrator } from '../hooks/useAgentOrchestrator';
import { useStream, useThinkingPhases } from '../hooks/useStream';
import { useOpsStore } from '../store/useOpsStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import { AgentPanes } from './AgentPanes';
import { AnimatedCheckmark } from './ui/AnimatedCheckmark';
import { ModeToggle } from './ui/ModeToggle';
import { ModalShell, SkeletonBlock, StatusPill } from './ui/Primitives';

interface WorkspaceProps {
  ticketId: string;
}

type ModalMode =
  | 'none'
  | 'ai_action'
  | 'reassign'
  | 'override'
  | 'transfer'
  | 'escalate'
  | 'resolve';

const AI_ACTION_THINKING_STAGES = [
  'Thinking...',
  'Aggregating Context Keeper, Routing Agent & SLA Sentinel outputs...',
  'Synthesizing recommended resolution...',
] as const;

export const Workspace: React.FC<WorkspaceProps> = ({ ticketId }) => {
  const ticket = useOpsStore((s) => s.tickets[ticketId]);
  const output = useOpsStore((s) => s.agentOutputs[ticketId]);
  const sideThread = useOpsStore((s) => s.sideThreads[ticketId]);
  const conversation = useOpsStore((s) => s.conversations[ticketId] || []);
  const timeline = useOpsStore((s) => s.timelines[ticketId] || []);
  const roster = useOpsStore((s) => s.roster);
  const role = useOpsStore((s) => s.role);
  const runNonce = useOpsStore((s) => s.runNonce);

  const selectTicket = useOpsStore((s) => s.selectTicket);
  const setRole = useOpsStore((s) => s.setRole);
  const executeAiAction = useOpsStore((s) => s.executeAiAction);
  const reassignTicket = useOpsStore((s) => s.reassignTicket);
  const overrideRouting = useOpsStore((s) => s.overrideRouting);
  const transferTicket = useOpsStore((s) => s.transferTicket);
  const escalateTicket = useOpsStore((s) => s.escalateTicket);
  const takeOverTicket = useOpsStore((s) => s.takeOverTicket);
  const deEscalateTicket = useOpsStore((s) => s.deEscalateTicket);
  const resolveTicket = useOpsStore((s) => s.resolveTicket);
  const addSideRecipient = useOpsStore((s) => s.addSideRecipient);
  const removeSideRecipient = useOpsStore((s) => s.removeSideRecipient);
  const sendMessage = useOpsStore((s) => s.sendMessage);
  const replayAgents = useOpsStore((s) => s.replayAgents);
  const paneStatuses = useOpsStore((s) => s.paneStatuses);

  // Mobile / Narrow screen tab selector (< lg)
  const [mobileViewTab, setMobileViewTab] = useState<'agents' | 'case' | 'both'>('agents');
  const [mobileActionsOpen, setMobileActionsOpen] = useState<boolean>(false);

  const isAnyAgentStreaming =
    paneStatuses.context === 'running' ||
    paneStatuses.routing === 'running' ||
    paneStatuses.sla === 'running';

  // Trigger simulated staggered parallel agent streaming
  useAgentOrchestrator(ticketId, runNonce);

  // Collapsible sections on left panel (timeline & composer start collapsed for a clean vertical view)
  const [sideThreadOpen, setSideThreadOpen] = useState<boolean>(true);
  const [timelineOpen, setTimelineOpen] = useState<boolean>(false);
  const [composerOpen, setComposerOpen] = useState<boolean>(false);

  // Side thread recipient editing state
  const [editingRecipients, setEditingRecipients] = useState<boolean>(false);
  const [addingRecipient, setAddingRecipient] = useState<boolean>(false);
  const [newRecipientInput, setNewRecipientInput] = useState<string>('');

  // Composer state
  const [composerTab, setComposerTab] = useState<'agency' | 'internal' | 'supplier'>('agency');
  const [composerText, setComposerText] = useState<string>('');
  const [macroMenuOpen, setMacroMenuOpen] = useState<boolean>(false);

  // Action Modals state
  const [activeModal, setActiveModal] = useState<ModalMode>('none');
  const agentCandidates = roster.filter((r) => r.role === 'agent');
  const emCandidates = roster.filter((r) => r.role === 'escalation_manager');

  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    agentCandidates[0]?.id || 'AGT-SARAH'
  );
  const [selectedEmId, setSelectedEmId] = useState<string>(
    emCandidates[0]?.id || 'EM-RAJESH'
  );
  const [modalReason, setModalReason] = useState<string>('');

  // AI Action Modal streaming & resolved animation state
  const [aiResolvedState, setAiResolvedState] = useState<boolean>(false);
  const isAiModalOpen = activeModal === 'ai_action';
  const {
    currentPhaseLabel: aiThinkingLabel,
    isThinking: isAiThinking,
    isThinkingComplete: isAiThinkingDone,
  } = useThinkingPhases(AI_ACTION_THINKING_STAGES, isAiModalOpen && !aiResolvedState);

  const {
    displayedText: streamedAiSummary,
    isStreaming: isAiStreaming,
  } = useStream(
    output?.aiActionProposal?.summary || '',
    isAiModalOpen && isAiThinkingDone && !aiResolvedState
  );

  if (!ticket || !output) return null;

  const openModal = (mode: ModalMode) => {
    if (mode === 'reassign') {
      setSelectedAgentId(agentCandidates[0]?.id || 'AGT-SARAH');
      setModalReason('Rebalancing regional queue workload');
    } else if (mode === 'override') {
      setSelectedAgentId(agentCandidates[1]?.id || 'AGT-OMAR');
      setModalReason('Specialist familiarity with agency account');
    } else if (mode === 'transfer') {
      const eurOrOtherAgent =
        agentCandidates.find((a) => a.id === 'AGT-LUCAS' && a.id !== ticket.ownerId) ||
        agentCandidates.find((a) => a.id !== ticket.ownerId) ||
        agentCandidates[0];
      setSelectedAgentId(eurOrOtherAgent?.id || 'AGT-LUCAS');
      setModalReason('Regional handoff to EUR property desk while preserving supplier side thread');
    } else if (mode === 'escalate') {
      setSelectedEmId(emCandidates[0]?.id || 'EM-RAJESH');
      setModalReason('Check-in / LCD cutoff approaching — requires EM sign-off authority');
    } else if (mode === 'resolve') {
      setModalReason('Confirmed supplier settlement and updated agency.');
    }
    setActiveModal(mode);
  };

  const macros = INTENT_MACROS[ticket.intent] || [];
  const visibleMessages = conversation.filter((m) =>
    role === 'requester' ? m.visibility === 'agency' : true
  );

  return (
    <motion.div
      layoutId={`ticket-card-${ticket.id}`}
      transition={MOTION_TRANSITIONS.layout}
      className="flex-1 h-full w-full bg-app flex flex-col overflow-hidden"
    >
      {/* TOP BAR */}
      <header className="min-h-12 py-1.5 px-3 sm:px-4 border-b border-subtle bg-surface flex items-center justify-between gap-2 shrink-0">
        {/* Left: Back button, Ticket ID, Status Pill, AI Action Button */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => selectTicket(null)}
            className="px-2 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <ArrowLeft
              size={THEME_TOKENS.icon.size}
              strokeWidth={THEME_TOKENS.icon.strokeWidth}
            />
            <span className="hidden xs:inline">Back</span>
          </button>

          <span className="text-xs font-semibold text-primary tabular-nums shrink-0">
            {ticket.id}
          </span>

          <div className="hidden xs:block">
            <StatusPill status={ticket.status} />
          </div>

          {role !== 'requester' && (
            <button
              type="button"
              onClick={() => {
                setAiResolvedState(false);
                setActiveModal('ai_action');
              }}
              className="gemini-ring-btn shrink-0"
            >
              <span className="px-2.5 sm:px-3.5 py-1 rounded-full bg-surface hover:bg-hover text-primary text-xs font-medium inline-flex items-center gap-1">
                <span>AI Action</span>
              </span>
            </button>
          )}
        </div>

        {/* Right: Mode Toggle, Replay Button, Role Selector + Role Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <ModeToggle compact />
          {/* Replay Streams Button */}
          <button
            type="button"
            onClick={replayAgents}
            title="Replay agent streams"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-btn bg-btn hover:bg-hover-strong text-secondary hover:text-primary border border-subtle flex items-center justify-center shrink-0"
          >
            <RotateCcw size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
          </button>

          {/* Role selector dropdown */}
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-btn bg-app border border-subtle text-xs text-secondary">
            <User size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
            <label htmlFor="workspace-role-select" className="sr-only">
              Active role
            </label>
            <select
              id="workspace-role-select"
              value={role}
              onChange={(e) => setRole(e.target.value as RoleId)}
              className="bg-transparent text-primary text-xs font-medium focus:outline-none cursor-pointer max-w-[85px] sm:max-w-none truncate"
            >
              {(Object.keys(ROLE_META) as RoleId[]).map((rKey) => (
                <option key={rKey} value={rKey} className="bg-elevated text-primary">
                  {ROLE_META[rKey].label}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop Role Buttons (sm+) */}
          <div className="hidden sm:flex items-center gap-1.5">
            {role === 'escalation_manager' && (
              <>
                <button
                  type="button"
                  onClick={() => takeOverTicket(ticket.id)}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
                >
                  Take over
                </button>
                <button
                  type="button"
                  onClick={() => deEscalateTicket(ticket.id)}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
                >
                  De-escalate
                </button>
                <button
                  type="button"
                  onClick={() => openModal('resolve')}
                  className="px-2.5 py-1 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
                >
                  Resolve
                </button>
              </>
            )}

            {(role === 'agent' || role === 'lead') && (
              <>
                <button
                  type="button"
                  onClick={() => openModal('reassign')}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
                >
                  Reassign
                </button>
                <button
                  type="button"
                  onClick={() => openModal('transfer')}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
                >
                  Transfer
                </button>
                <button
                  type="button"
                  onClick={() => openModal('escalate')}
                  className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium"
                >
                  Escalate
                </button>
                <button
                  type="button"
                  onClick={() => openModal('resolve')}
                  className="px-2.5 py-1 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
                >
                  Resolve
                </button>
              </>
            )}
          </div>

          {/* Mobile Actions Dropdown (< sm) */}
          {role !== 'requester' && (
            <div className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setMobileActionsOpen((o) => !o)}
                className="w-7 h-7 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle flex items-center justify-center"
                title="More actions"
              >
                <MoreHorizontal size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              </button>

              <AnimatePresence>
                {mobileActionsOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={MOTION_TRANSITIONS.micro}
                    className="absolute right-0 top-8 z-40 w-40 rounded-card bg-elevated border border-strong p-1 space-y-0.5 shadow-lg"
                  >
                    {role === 'escalation_manager' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            takeOverTicket(ticket.id);
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Take over
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deEscalateTicket(ticket.id);
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          De-escalate
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openModal('resolve');
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Resolve
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            openModal('reassign');
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Reassign
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openModal('transfer');
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Transfer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openModal('escalate');
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Escalate
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openModal('resolve');
                            setMobileActionsOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-btn text-left text-xs text-primary hover:bg-hover"
                        >
                          Resolve
                        </button>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </header>

      {/* MOBILE SEGMENTED CONTROL (< lg) */}
      {role !== 'requester' && (
        <div className="lg:hidden px-3 pt-2 pb-0 shrink-0">
          <div className="p-1 rounded-card bg-surface border border-subtle flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setMobileViewTab('agents')}
              className={`flex-1 py-1.5 px-2 rounded-btn text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                mobileViewTab === 'agents'
                  ? 'bg-hover-strong text-primary border border-subtle shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Bot size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              <span>AI Copilots (3)</span>
              {isAnyAgentStreaming && (
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileViewTab('case')}
              className={`flex-1 py-1.5 px-2 rounded-btn text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                mobileViewTab === 'case'
                  ? 'bg-hover-strong text-primary border border-subtle shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <MessageSquare size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              <span>Case & Chat</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileViewTab('both')}
              className={`py-1.5 px-2.5 rounded-btn text-xs font-medium transition-colors ${
                mobileViewTab === 'both'
                  ? 'bg-hover-strong text-primary border border-subtle shadow-sm'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <span>All</span>
            </button>
          </div>
        </div>
      )}

      {/* MAIN SPLIT BODY: 4 Segmented Windows with Clear Borders & Gap */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MOTION_TRANSITIONS.panel}
        className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden p-3 gap-3 bg-app"
      >
        {/* WINDOW 1 (LEFT 30%): THE TICKET WINDOW */}
        <div
          className={`flex flex-col min-h-0 rounded-card bg-surface border border-strong overflow-hidden ${
            role === 'requester'
              ? 'w-full max-w-3xl mx-auto'
              : 'w-full lg:w-[30%] lg:shrink-0'
          } ${
            role !== 'requester' && mobileViewTab === 'agents' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Left Window Header Bar */}
          <div className="h-[38px] px-4 border-b border-subtle bg-elevated flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-primary">
              Case details & threads
            </span>
            <span className="text-[11px] font-mono text-secondary tabular-nums">
              {ticket.tboh}
            </span>
          </div>

          {/* Scrollable Vertical Stack */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {/* VERTICAL CARD 1: Large Ticket Title, Small Description & Vertical Details List */}
            <div className="rounded-card bg-app border border-subtle p-4 flex flex-col gap-3.5">
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-secondary tabular-nums">
                  {ticket.tboh} · {ticket.priority} · {ticket.region}
                </div>
                <h1 className="text-xl font-semibold text-primary tracking-tight leading-snug">
                  {ticket.title}
                </h1>
                <p className="text-[11px] text-secondary leading-relaxed">
                  {ticket.description}
                </p>
              </div>

              {/* Clean Vertical Key-Value List */}
              <div className="pt-3 border-t border-subtle flex flex-col gap-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-secondary">Agency</span>
                  <span className="text-primary font-medium">{ticket.agency}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-secondary">Intent</span>
                  <span className="text-primary font-medium">
                    {INTENT_LABELS[ticket.intent]}
                  </span>
                </div>
                <div className="flex items-center justify-between tabular-nums">
                  <span className="text-secondary">Check-in</span>
                  <span className="text-primary">{ticket.checkInDate}</span>
                </div>
                <div className="flex items-center justify-between tabular-nums">
                  <span className="text-secondary">LCD cutoff</span>
                  <span className="text-primary">{ticket.lcd}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-secondary">Owner</span>
                  <span className="text-primary">{ticket.owner}</span>
                </div>
              </div>
            </div>

            {/* VERTICAL CARD 2: Conversation Messages (Stacked vertically) */}
            {visibleMessages.length > 0 && (
              <div className="rounded-card bg-app border border-subtle p-4 flex flex-col gap-3">
                <h2 className="text-sm font-semibold text-primary">Conversation</h2>
                <div className="flex flex-col gap-2.5">
                  {visibleMessages.map((msg) => {
                    const isInternal = msg.visibility === 'internal';
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={MOTION_TRANSITIONS.micro}
                        className={`p-3 rounded-card bg-surface border border-subtle flex flex-col gap-1.5 ${isInternal ? 'border-l-2 border-l-strong' : ''
                          }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-primary">{msg.author}</span>
                          <span className="text-[10px] text-muted tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>
                        <div className="text-[10px] text-secondary">
                          {msg.authorRole}
                          {isInternal ? ' · Not visible to agency' : ''}
                        </div>
                        <p className="text-[11px] text-secondary leading-relaxed pt-0.5">
                          {msg.content}
                        </p>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VERTICAL CARD 3: Supplier Side Thread (Collapsible) */}
            {role !== 'requester' && sideThread && (
              <div className="rounded-card bg-app border border-subtle overflow-hidden">
                <div className="px-5 py-3.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSideThreadOpen((o) => !o)}
                    className="text-left flex flex-col gap-0.5"
                  >
                    <span className="text-sm font-semibold text-primary">
                      Side thread: Supplier
                    </span>
                    <span className="text-[11px] text-secondary">
                      {sideThread.supplierName} · {sideThread.recipients.length} recipients
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {sideThreadOpen && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingRecipients((e) => !e)}
                          className="px-2 py-1 rounded-btn bg-app hover:bg-hover text-secondary hover:text-primary border border-subtle text-[11px]"
                        >
                          {editingRecipients ? 'Done' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingRecipient((a) => !a)}
                          className="px-2 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Plus size={12} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                          <span>Add</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setSideThreadOpen((o) => !o)}
                      aria-label="Toggle supplier side thread"
                      className="text-secondary hover:text-primary p-1"
                    >
                      {sideThreadOpen ? (
                        <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                      ) : (
                        <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                      )}
                    </button>
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {sideThreadOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={MOTION_TRANSITIONS.panel}
                      className="px-5 pb-4 pt-3 border-t border-subtle flex flex-col gap-3"
                    >
                      {/* Vertical Recipient List */}
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] text-muted uppercase tracking-wider">
                          Recipients
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AnimatePresence initial={false}>
                            {sideThread.recipients.map((email) => (
                              <motion.span
                                key={email}
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={MOTION_TRANSITIONS.micro}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-btn bg-app border border-subtle text-[11px] text-secondary"
                              >
                                <span className="font-mono">{email}</span>
                                {editingRecipients && (
                                  <button
                                    type="button"
                                    onClick={() => removeSideRecipient(ticket.id, email)}
                                    aria-label={`Remove ${email}`}
                                    className="text-secondary hover:text-primary"
                                  >
                                    <X size={11} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                                  </button>
                                )}
                              </motion.span>
                            ))}
                          </AnimatePresence>
                        </div>
                      </div>

                      {/* Inline Add Recipient Input */}
                      <AnimatePresence>
                        {addingRecipient && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={MOTION_TRANSITIONS.micro}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="email"
                              value={newRecipientInput}
                              onChange={(e) => setNewRecipientInput(e.target.value)}
                              placeholder="recipient@supplier.com"
                              className="flex-1 px-2.5 py-1.5 rounded-card bg-app border border-subtle text-[11px] text-primary placeholder:text-muted"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newRecipientInput.trim()) return;
                                addSideRecipient(ticket.id, newRecipientInput);
                                setNewRecipientInput('');
                                setAddingRecipient(false);
                              }}
                              className="px-2.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-[11px] font-medium"
                            >
                              Save
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Supplier Side-Thread Messages Stacked Vertically */}
                      <div className="flex flex-col gap-2 pt-1">
                        {sideThread.messages.map((sMsg) => (
                          <div
                            key={sMsg.id}
                            className="p-3 rounded-card bg-app border border-subtle flex flex-col gap-1"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-primary">
                                {sMsg.author}
                              </span>
                              <span className="text-[10px] text-muted tabular-nums">
                                {sMsg.timestamp}
                              </span>
                            </div>
                            <p className="text-[11px] text-secondary leading-relaxed">
                              {sMsg.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* VERTICAL CARD 4: Collapsible Activity Timeline */}
            <div className="rounded-card bg-app border border-subtle overflow-hidden">
              <button
                type="button"
                onClick={() => setTimelineOpen((o) => !o)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-hover"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-primary">
                    Activity timeline
                  </span>
                  <span className="text-[11px] text-secondary">
                    {timeline.length} recorded events
                  </span>
                </div>
                {timelineOpen ? (
                  <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} className="text-secondary" />
                ) : (
                  <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} className="text-secondary" />
                )}
              </button>

              <AnimatePresence initial={false}>
                {timelineOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={MOTION_TRANSITIONS.panel}
                    className="px-5 pb-4 pt-3 border-t border-subtle"
                  >
                    <div className="relative pl-4 border-l border-subtle flex flex-col gap-3">
                      <AnimatePresence initial={false}>
                        {timeline.map((ev) => (
                          <motion.div
                            key={ev.id}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={MOTION_TRANSITIONS.micro}
                            className="relative flex flex-col gap-0.5"
                          >
                            <span className="absolute -left-[20px] top-1.5 w-2 h-2 rounded-full bg-secondary border border-app" />
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-medium text-primary">
                                {ev.actor}
                              </span>
                              <span className="text-[10px] text-muted tabular-nums shrink-0">
                                {ev.timestamp}
                              </span>
                            </div>
                            <div className="text-[11px] text-secondary leading-snug">
                              {ev.text}
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* COLLAPSIBLE COMPOSER PINNED AT THE BOTTOM OF LEFT HALF */}
          <div className="border-t border-subtle bg-surface shrink-0">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'agency', label: 'Reply to agency' },
                    ...(role !== 'requester'
                      ? [
                        { id: 'internal', label: 'Internal note' },
                        { id: 'supplier', label: 'Supplier thread' },
                      ]
                      : []),
                  ] as { id: 'agency' | 'internal' | 'supplier'; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setComposerTab(t.id);
                      if (!composerOpen) setComposerOpen(true);
                    }}
                    className={`px-2.5 py-1 rounded-btn text-xs font-medium ${composerTab === t.id && composerOpen
                      ? 'bg-elevated text-primary border border-subtle'
                      : 'text-secondary hover:text-primary hover:bg-hover'
                      }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setComposerOpen((o) => !o)}
                aria-label={composerOpen ? 'Collapse reply panel' : 'Expand reply panel'}
                className="px-2 py-1 rounded-btn text-[11px] text-secondary hover:text-primary hover:bg-hover inline-flex items-center gap-1"
              >
                <span>{composerOpen ? 'Collapse' : 'Reply'}</span>
                {composerOpen ? (
                  <ChevronDown size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                ) : (
                  <ChevronUp size={13} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                )}
              </button>
            </div>

            <AnimatePresence initial={false}>
              {composerOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={MOTION_TRANSITIONS.panel}
                  className="px-4 pb-3.5 space-y-2.5"
                >
                  {composerTab === 'internal' && (
                    <div className="text-[10px] text-secondary">
                      Internal note · Not visible to agency
                    </div>
                  )}

                  <div
                    className={
                      composerTab === 'internal' ? 'border-l-2 border-l-strong pl-2.5' : ''
                    }
                  >
                    <textarea
                      rows={2}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      placeholder={
                        composerTab === 'internal'
                          ? 'Write an internal note...'
                          : composerTab === 'supplier'
                            ? `Message supplier thread...`
                            : 'Write a reply to the agency...'
                      }
                      className="w-full px-3 py-2 rounded-card bg-app border border-subtle text-[11px] text-primary placeholder:text-muted resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="relative">
                      {role !== 'requester' && (
                        <button
                          type="button"
                          onClick={() => setMacroMenuOpen((o) => !o)}
                          className="px-2.5 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-[11px] font-medium"
                        >
                          Insert macro
                        </button>
                      )}

                      <AnimatePresence>
                        {macroMenuOpen && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.97 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.97 }}
                            transition={MOTION_TRANSITIONS.micro}
                            className="absolute bottom-9 left-0 z-40 w-72 rounded-card bg-elevated border border-subtle p-1.5 space-y-1"
                          >
                            <div className="px-2 py-1 text-[10px] text-secondary">
                              Macros for {INTENT_LABELS[ticket.intent]}
                            </div>
                            {macros.map((m, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setComposerText(m.body);
                                  setMacroMenuOpen(false);
                                }}
                                className="w-full p-2 rounded-btn text-left hover:bg-hover-strong space-y-0.5"
                              >
                                <div className="text-xs font-medium text-primary">{m.label}</div>
                                <div className="text-[11px] text-secondary line-clamp-2">
                                  {m.body}
                                </div>
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* SINGLE PRIMARY WHITE BUTTON ON WORKSPACE SCREEN */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!composerText.trim()) return;
                        sendMessage(ticket.id, composerTab, composerText);
                        setComposerText('');
                      }}
                      className="px-3.5 py-1.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 text-xs font-medium"
                    >
                      Send reply
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* RIGHT SECTION: 70% width (Hidden for Agency Requester) */}
        {role !== 'requester' && (
          <div
            className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
              mobileViewTab === 'case' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <AgentPanes
              ticketId={ticket.id}
              onOpenOverrideModal={() => openModal('override')}
              onOpenEscalateModal={() => openModal('escalate')}
            />
          </div>
        )}
      </motion.div>

      {/* MODAL: REASSIGN / OVERRIDE / TRANSFER */}
      <ModalShell
        open={
          activeModal === 'reassign' ||
          activeModal === 'override' ||
          activeModal === 'transfer'
        }
        title={
          activeModal === 'reassign'
            ? 'Reassign ticket'
            : activeModal === 'override'
              ? 'Override routing decision'
              : 'Transfer ticket & preserve side thread'
        }
        subtitle={
          activeModal === 'transfer'
            ? 'Existing supplier side-thread recipients will remain intact and the new owner will be added.'
            : `Select an available agent and provide a reason for ${ticket.id}.`
        }
        onClose={() => setActiveModal('none')}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-secondary">Select agent</label>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {agentCandidates.map((ag) => (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => setSelectedAgentId(ag.id)}
                  className={`w-full p-2.5 rounded-card border text-left flex items-center justify-between text-xs ${selectedAgentId === ag.id
                    ? 'bg-hover-strong border-strong text-primary'
                    : 'bg-surface border-subtle text-secondary hover:text-primary hover:bg-hover'
                    }`}
                >
                  <div>
                    <div className="font-medium text-primary">
                      {ag.name} · {ag.region}
                    </div>
                    <div className="text-[11px] text-secondary tabular-nums">
                      Rank #{ag.ranking} · {ag.availability}
                    </div>
                  </div>
                  <span className="tabular-nums text-xs text-primary">
                    Load {ag.load}/{ag.maxLoad}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-secondary">Reason (required)</label>
            <input
              type="text"
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              placeholder="Enter audit reason..."
              className="w-full px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-3 py-1.5 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!modalReason.trim()}
              onClick={() => {
                if (!modalReason.trim()) return;
                if (activeModal === 'reassign') {
                  reassignTicket(ticket.id, selectedAgentId, modalReason.trim());
                } else if (activeModal === 'override') {
                  overrideRouting(ticket.id, selectedAgentId, modalReason.trim());
                } else if (activeModal === 'transfer') {
                  transferTicket(ticket.id, selectedAgentId, modalReason.trim());
                }
                setActiveModal('none');
              }}
              className="px-3.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium disabled:opacity-40"
            >
              Apply
            </button>
          </div>
        </div>
      </ModalShell>

      {/* MODAL: ESCALATE TO ESCALATION MANAGER */}
      <ModalShell
        open={activeModal === 'escalate'}
        title="Escalate to Escalation Manager"
        subtitle="Changes status to Escalated and transfers ownership to the Escalation Manager queue."
        onClose={() => setActiveModal('none')}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs text-secondary">Escalation Manager</label>
            {emCandidates.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => setSelectedEmId(em.id)}
                className={`w-full p-2.5 rounded-card border text-left flex items-center justify-between text-xs ${selectedEmId === em.id
                  ? 'bg-hover-strong border-strong text-primary'
                  : 'bg-surface border-subtle text-secondary hover:text-primary'
                  }`}
              >
                <div>
                  <div className="font-medium text-primary">{em.name}</div>
                  <div className="text-[11px] text-secondary">
                    {em.region} duty bridge · {em.availability}
                  </div>
                </div>
                <span className="tabular-nums text-xs text-primary">
                  Queue {em.load}/{em.maxLoad}
                </span>
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <label className="text-xs text-secondary">Escalation reason (required)</label>
            <textarea
              rows={2}
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              placeholder="Explain check-in / LCD urgency..."
              className="w-full px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-3 py-1.5 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!modalReason.trim()}
              onClick={() => {
                if (!modalReason.trim()) return;
                escalateTicket(ticket.id, selectedEmId, modalReason.trim());
                setActiveModal('none');
              }}
              className="px-3.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium disabled:opacity-40"
            >
              Confirm escalation
            </button>
          </div>
        </div>
      </ModalShell>

      {/* MODAL: RESOLVE CONFIRMATION */}
      <ModalShell
        open={activeModal === 'resolve'}
        title={`Resolve ${ticket.id}`}
        subtitle="Confirm resolution note before marking this case Resolved."
        onClose={() => setActiveModal('none')}
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs text-secondary">Resolution summary</label>
            <textarea
              rows={2}
              value={modalReason}
              onChange={(e) => setModalReason(e.target.value)}
              className="w-full px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-3 py-1.5 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!modalReason.trim()}
              onClick={() => {
                if (!modalReason.trim()) return;
                resolveTicket(ticket.id, modalReason.trim());
                setActiveModal('none');
              }}
              className="px-3.5 py-1.5 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium disabled:opacity-40"
            >
              Confirm resolve
            </button>
          </div>
        </div>
      </ModalShell>

      {/* MODAL: AI ACTION (Tall & narrow card with blurred backdrop & tick completion state) */}
      <AnimatePresence>
        {isAiModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Blurred Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MOTION_TRANSITIONS.layout}
              onClick={() => {
                setAiResolvedState(false);
                setActiveModal('none');
              }}
              className="absolute inset-0 bg-app/75 backdrop-blur-md"
            />

            {/* Larger Portrait AI Action Card (max-w-[420px] responsive height) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={MOTION_TRANSITIONS.layout}
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-[420px] max-h-[92dvh] min-h-[460px] sm:min-h-[540px] rounded-card bg-elevated border border-strong p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-y-auto"
            >
              {aiResolvedState ? (
                <div className="flex-1 flex flex-col justify-between">
                  <AnimatedCheckmark subtitle={output.aiActionProposal.title} />
                  <button
                    type="button"
                    onClick={() => {
                      setAiResolvedState(false);
                      setActiveModal('none');
                    }}
                    className="w-full py-2.5 rounded-btn bg-surface hover:bg-hover text-primary border border-subtle text-xs font-medium"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  {/* Top Header */}
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-primary">
                          AI Action
                        </h3>
                        <p className="text-xs text-secondary mt-0.5">
                          Synthesized across all 3 agents · {ticket.id}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveModal('none')}
                        aria-label="Close AI Action card"
                        className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover shrink-0"
                      >
                        <X
                          size={THEME_TOKENS.icon.size}
                          strokeWidth={THEME_TOKENS.icon.strokeWidth}
                        />
                      </button>
                    </div>

                    {/* Action Title Box */}
                    <div className="p-3.5 rounded-card bg-surface border border-subtle space-y-1">
                      <div className="text-[10px] text-secondary uppercase tracking-wider">
                        Recommended action
                      </div>
                      <div className="text-xs font-semibold text-primary leading-snug">
                        {output.aiActionProposal.title}
                      </div>
                    </div>
                  </div>

                  {/* Top-Aligned Streaming 50-60 Word Summary (starts from top, not middle) */}
                  <div className="flex-1 min-h-[140px] sm:min-h-[180px] p-3 sm:p-4 rounded-card bg-app border border-subtle flex flex-col justify-start items-start overflow-y-auto">
                    {isAiThinking && aiThinkingLabel ? (
                      <div className="w-full space-y-3">
                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-btn bg-surface border border-subtle text-[11px] text-secondary">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot shrink-0" />
                          <span className="truncate">{aiThinkingLabel}</span>
                        </div>
                        <SkeletonBlock lines={4} />
                      </div>
                    ) : (
                      <p className="text-xs text-primary leading-relaxed text-left">
                        <span>{streamedAiSummary}</span>
                        {isAiStreaming && (
                          <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-primary animate-stream-cursor" />
                        )}
                      </p>
                    )}
                  </div>

                  {/* Bottom Buttons: Manual action & Proceed */}
                  <div className="flex items-center gap-2 sm:gap-2.5 pt-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveModal('none')}
                      className="flex-1 py-2 sm:py-2.5 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium"
                    >
                      Manual action
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAiResolvedState(true);
                        executeAiAction(ticket.id);
                        window.setTimeout(() => {
                          setAiResolvedState(false);
                          setActiveModal('none');
                        }, 3400);
                      }}
                      className="flex-1 py-2 sm:py-2.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 text-xs font-medium"
                    >
                      Proceed
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
