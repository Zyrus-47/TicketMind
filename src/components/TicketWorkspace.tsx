import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Tag,
  Calendar,
  CalendarClock,
  FileText,
  GitBranch,
  ArrowLeftRight,
  Clock,
  AlertTriangle,
  BarChart2,
  Link2,
  UserPlus,
  ArrowUp,
  MessageSquare,
  ChevronDown,
  Lock,
  Plus,
  Send,
  Filter,
  History,
  Check,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  IntentCode,
  OpsAgentProfile,
  RoleProfile,
  Ticket,
  TicketStatus,
} from '../types/ticketmind';
import { INTENT_TAXONOMY, OPS_AGENTS } from '../data/syntheticData';

export type QueueViewMode =
  | 'all'
  | 'triage'
  | 'my_queue'
  | 'by_region'
  | 'by_intent'
  | 'linked'
  | 'escalation';

interface TicketWorkspaceProps {
  tickets: Ticket[];
  selectedTicket: Ticket;
  onSelectTicket: (ticketId: string) => void;
  currentRole: RoleProfile;
  onUpdateStatus: (ticketId: string, status: TicketStatus) => void;
  onAssignOrTransfer: (ticketId: string, newAgent: OpsAgentProfile, note: string) => void;
  onEscalateToEM: (ticketId: string, reason: string) => void;
  onOverrideIntent: (ticketId: string, newIntent: IntentCode) => void;
  onAddTicketMessage: (ticketId: string, content: string, type: 'external' | 'internal') => void;
  onAddSideConversationMessage: (
    ticketId: string,
    sideConvoId: string,
    content: string,
    extraRecipient?: { name: string; email: string; role: 'Supplier' | 'Agency' | 'Finance / Ops' }
  ) => void;
  onCreateSideConversation: (
    ticketId: string,
    subject: string,
    partnerName: string,
    recipientName: string,
    recipientEmail: string,
    initialMessage: string
  ) => void;
  onOpenNewTicketModal: () => void;
  onNavigateToInsights: (themeTag?: string) => void;
}

export const TicketWorkspace: React.FC<TicketWorkspaceProps> = ({
  tickets,
  selectedTicket,
  onSelectTicket,
  currentRole,
  onUpdateStatus,
  onAssignOrTransfer,
  onEscalateToEM,
  onOverrideIntent,
  onAddTicketMessage,
  onAddSideConversationMessage,
  onCreateSideConversation,
  onOpenNewTicketModal,
  onNavigateToInsights,
}) => {
  const [queueMode, setQueueMode] = useState<QueueViewMode>('all');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [intentFilter, setIntentFilter] = useState<string>('ALL');
  const [showQueueDrawer, setShowQueueDrawer] = useState<boolean>(false);

  const [bottomTab, setBottomTab] = useState<'outputs' | 'side_convo' | 'thread' | 'timeline'>('outputs');
  const [selectedAgentCard, setSelectedAgentCard] = useState<
    'context' | 'intent' | 'routing' | 'sla' | 'escalation' | 'insight' | null
  >(null);

  // Modals & Popovers
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [intentMenuOpen, setIntentMenuOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  // Form states for modals
  const [selectedTargetAgentId, setSelectedTargetAgentId] = useState<string>(OPS_AGENTS[0].id);
  const [transferNote, setTransferNote] = useState<string>(
    'Balancing regional P1 queue load while preserving explicit supplier side-thread recipients.'
  );
  const [escalationReason, setEscalationReason] = useState<string>(
    'Check-in / LCD cutoff imminent — requires Escalation Manager override and immediate supplier/wallet guarantee.'
  );

  // Message & Side conversation composer state
  const [newMessageText, setNewMessageText] = useState('');
  const [newMessageType, setNewMessageType] = useState<'external' | 'internal'>('external');
  const [sideReplyText, setSideReplyText] = useState('');
  const [newRecipientEmail, setNewRecipientEmail] = useState('');
  const [newRecipientName, setNewRecipientName] = useState('');

  // New side conversation form
  const [creatingNewSideConvo, setCreatingNewSideConvo] = useState(false);
  const [newSideSubject, setNewSideSubject] = useState('');
  const [newSidePartner, setNewSidePartner] = useState('');
  const [newSideRecipName, setNewSideRecipName] = useState('');
  const [newSideRecipEmail, setNewSideRecipEmail] = useState('');
  const [newSideInitialMsg, setNewSideInitialMsg] = useState('');

  // Filter visible tickets by role (MVP-7 strict agency isolation for Requester)
  const roleVisibleTickets = tickets.filter((t) => {
    if (currentRole.id === 'requester') {
      return t.agencyId === currentRole.agencyId;
    }
    return true;
  });

  // Apply Queue View filter (MVP-2 views)
  const filteredQueueTickets = roleVisibleTickets.filter((t) => {
    if (queueMode === 'triage') return t.ownerId === null || t.status === 'New';
    if (queueMode === 'my_queue') {
      if (currentRole.id === 'escalation_manager') return t.status === 'Escalated' || t.ownerId === 'USR-RAJESH';
      return t.ownerId === 'USR-SARAH';
    }
    if (queueMode === 'by_region') return regionFilter === 'ALL' ? true : t.region === regionFilter;
    if (queueMode === 'by_intent') return intentFilter === 'ALL' ? true : t.intent === intentFilter;
    if (queueMode === 'linked') return t.agentOutputs.contextKeeper.linkedTicketIds.length > 0;
    if (queueMode === 'escalation')
      return t.status === 'Escalated' || t.agentOutputs.escalationAgent.isEscalated;
    return true;
  });

  const relatedTickets = selectedTicket.agentOutputs.contextKeeper.linkedTicketIds
    .map((id) => tickets.find((t) => t.id === id))
    .filter((t): t is Ticket => Boolean(t));

  const out = selectedTicket.agentOutputs;

  const statusColorMap: Record<TicketStatus, { dot: string; pill: string }> = {
    New: { dot: 'bg-[#ECECEC]', pill: 'text-primary border-subtle bg-surface' },
    Open: { dot: 'bg-[#ECECEC]', pill: 'text-primary border-subtle bg-surface' },
    Pending: { dot: 'bg-warn-text', pill: 'text-warn-text border-warn-border bg-warn-bg' },
    Escalated: { dot: 'bg-danger-text', pill: 'text-danger-text border-danger-border bg-danger-bg' },
    Resolved: { dot: 'bg-success-text', pill: 'text-success-text border-success-border bg-success-bg' },
    Closed: { dot: 'bg-secondary', pill: 'text-secondary border-subtle bg-surface' },
  };

  const priorityBadgeMap = {
    P1: {
      text: 'P1 · High',
      badge: 'bg-danger-bg text-danger-text border border-danger-border',
      percent: 100,
    },
    P2: {
      text: 'P2 · Medium',
      badge: 'bg-warn-bg text-warn-text border border-warn-border',
      percent: 50,
    },
    P3: {
      text: 'P3 · Low',
      badge: 'bg-surface text-secondary border border-subtle',
      percent: 15,
    },
  };

  const prioStyle = priorityBadgeMap[selectedTicket.priority];

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-app overflow-y-auto animate-page">
      {/* Top Breadcrumb + Queue Bar */}
      <header className="h-14 px-6 border-b border-subtle flex items-center justify-between gap-4 bg-app sticky top-0 z-30">
        {/* Left Breadcrumb */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowQueueDrawer((s) => !s)}
            className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary px-2 py-1.5 rounded-btn hover:bg-hover"
            title="Toggle Queue List"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>Tickets</span>
          </button>
          <span className="text-muted text-xs">/</span>
          <span className="text-xs font-medium text-primary">{selectedTicket.id}</span>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface text-secondary border border-subtle">
            {selectedTicket.tboh}
          </span>
        </div>

        {/* Center Quick Ticket Switcher Pills */}
        <div className="hidden lg:flex items-center gap-1.5 overflow-x-auto max-w-2xl py-1">
          {filteredQueueTickets.map((t) => {
            const active = t.id === selectedTicket.id;
            const isAtRisk = t.agentOutputs.slaSentinel.state === 'At-Risk';
            const isBreached = t.agentOutputs.slaSentinel.state === 'Breached';
            return (
              <button
                key={t.id}
                onClick={() => onSelectTicket(t.id)}
                className={`px-2.5 py-1 rounded-btn text-xs font-medium flex items-center gap-1.5 shrink-0 border ${
                  active
                    ? 'bg-elevated text-primary border-strong'
                    : 'bg-surface text-secondary border-subtle hover:text-primary hover:bg-hover'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isBreached
                      ? 'bg-danger-text'
                      : isAtRisk
                      ? 'bg-warn-text'
                      : t.status === 'Resolved'
                      ? 'bg-success-text'
                      : 'bg-secondary'
                  }`}
                />
                <span>{t.id}</span>
                {t.status === 'Escalated' && (
                  <span className="text-[10px] px-1 rounded bg-danger-bg text-danger-text border border-danger-border">
                    EM
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Queue Filter & + New Ticket */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowQueueDrawer((s) => !s)}
            className={`px-3 py-1.5 rounded-btn text-xs font-medium border flex items-center gap-1.5 ${
              showQueueDrawer
                ? 'bg-elevated text-primary border-strong'
                : 'bg-surface text-secondary border-subtle hover:text-primary hover:bg-hover'
            }`}
          >
            <Filter className="w-4 h-4" strokeWidth={1.75} />
            <span>Queues ({filteredQueueTickets.length})</span>
          </button>

          <button
            onClick={onOpenNewTicketModal}
            className="px-3 py-1.5 rounded-btn text-xs font-medium bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>New Ticket</span>
          </button>
        </div>
      </header>

      {/* Collapsible Queue Views Panel */}
      {showQueueDrawer && (
        <div className="mx-6 mt-4 p-4 rounded-card bg-surface border border-subtle space-y-3 animate-modal">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Cases' },
                  { id: 'triage', label: 'Triage (Unassigned)' },
                  { id: 'my_queue', label: 'My Queue' },
                  { id: 'by_region', label: 'By Region' },
                  { id: 'by_intent', label: 'By Intent' },
                  { id: 'linked', label: 'Linked Cases' },
                  { id: 'escalation', label: 'EM Queue' },
                ] as { id: QueueViewMode; label: string }[]
              ).map((q) => (
                <button
                  key={q.id}
                  onClick={() => setQueueMode(q.id)}
                  className={`px-2.5 py-1.5 rounded-btn text-xs font-medium ${
                    queueMode === q.id
                      ? 'bg-[#FFFFFF] text-[#0D0D0D]'
                      : 'bg-elevated text-secondary hover:text-primary hover:bg-hover-strong'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>

            {queueMode === 'by_region' && (
              <div className="flex items-center gap-1.5">
                {['ALL', 'MENA', 'APAC', 'EUR'].map((r) => (
                  <button
                    key={r}
                    onClick={() => setRegionFilter(r)}
                    className={`px-2.5 py-1 rounded-btn text-xs font-medium border ${
                      regionFilter === r
                        ? 'bg-elevated text-primary border-strong'
                        : 'bg-app text-secondary border-subtle hover:text-primary'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {queueMode === 'by_intent' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setIntentFilter('ALL')}
                  className={`px-2.5 py-1 rounded-btn text-xs border ${
                    intentFilter === 'ALL'
                      ? 'bg-elevated text-primary border-strong'
                      : 'bg-app text-secondary border-subtle'
                  }`}
                >
                  All Intents
                </button>
                {(Object.keys(INTENT_TAXONOMY) as IntentCode[]).map((code) => (
                  <button
                    key={code}
                    onClick={() => setIntentFilter(code)}
                    className={`px-2.5 py-1 rounded-btn text-xs border ${
                      intentFilter === code
                        ? 'bg-elevated text-primary border-strong'
                        : 'bg-app text-secondary border-subtle'
                    }`}
                  >
                    {INTENT_TAXONOMY[code].label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
            {filteredQueueTickets.map((t, index) => {
              const isSelected = t.id === selectedTicket.id;
              const sla = t.agentOutputs.slaSentinel;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelectTicket(t.id);
                    setShowQueueDrawer(false);
                  }}
                  className={`stagger-item stagger-${Math.min(index + 1, 8)} p-3 rounded-card border text-left flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-elevated border-strong'
                      : 'bg-app border-subtle hover:bg-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-primary">{t.id}</span>
                      <span className="text-[11px] font-mono text-secondary bg-surface px-1.5 py-0.5 rounded border border-subtle">
                        {t.tboh}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface text-secondary border border-subtle">
                        {t.region}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                        sla.state === 'Breached'
                          ? 'bg-danger-bg text-danger-text border-danger-border'
                          : sla.state === 'At-Risk'
                          ? 'bg-warn-bg text-warn-text border-warn-border'
                          : 'bg-success-bg text-success-text border-success-border'
                      }`}
                    >
                      {sla.state}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-primary truncate">{t.title}</div>
                  <div className="flex items-center justify-between text-xs text-secondary">
                    <span>{t.agencyName}</span>
                    <span>{t.ownerName}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MAIN TWO-COLUMN WORKSPACE */}
      <div className="p-6 grid grid-cols-12 gap-6 max-w-[1440px] w-full mx-auto">
        {/* LEFT / CENTER WORKSPACE (8 COLUMNS) */}
        <div className="col-span-12 xl:col-span-8 space-y-6">
          {/* 1. TICKET HEADER BAR */}
          <div className="flex flex-wrap items-start justify-between gap-4 stagger-item stagger-1">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-card bg-surface border border-subtle flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4 text-secondary" strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight text-primary">{selectedTicket.id}</h1>
                  <span className={`text-xs font-medium px-2.5 py-0.5 rounded-btn ${prioStyle.badge}`}>
                    {prioStyle.text}
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-btn bg-surface text-secondary border border-subtle">
                    {selectedTicket.tboh}
                  </span>
                  {out.slaSentinel.state !== 'On Track' && (
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-btn flex items-center gap-1.5 border ${
                        out.slaSentinel.state === 'Breached'
                          ? 'bg-danger-bg text-danger-text border-danger-border'
                          : 'bg-warn-bg text-warn-text border-warn-border'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>
                        SLA {out.slaSentinel.state}: {out.slaSentinel.remainingText}
                      </span>
                    </span>
                  )}
                </div>
                <p className="text-sm text-secondary mt-1">
                  {selectedTicket.title} · <span className="text-primary">{selectedTicket.agencyName}</span> ·{' '}
                  <span>{selectedTicket.hotelOrSupplier}</span>
                </p>
              </div>
            </div>

            {/* Status Dropdown */}
            <div className="relative">
              <button
                onClick={() => setStatusMenuOpen((o) => !o)}
                className={`px-3 py-1.5 rounded-btn border text-xs font-medium flex items-center gap-2 hover:bg-hover ${
                  statusColorMap[selectedTicket.status].pill
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${statusColorMap[selectedTicket.status].dot}`} />
                <span>{selectedTicket.status}</span>
                <ChevronDown className="w-4 h-4 text-secondary" strokeWidth={1.75} />
              </button>

              {statusMenuOpen && (
                <div className="animate-modal absolute right-0 mt-1.5 w-44 rounded-card bg-elevated border border-subtle py-1 z-40">
                  <div className="px-3 py-1.5 text-[11px] font-medium text-secondary">
                    Status Flow
                  </div>
                  {(['New', 'Open', 'Pending', 'Escalated', 'Resolved', 'Closed'] as TicketStatus[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => {
                        onUpdateStatus(selectedTicket.id, st);
                        setStatusMenuOpen(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs text-primary hover:bg-hover-strong flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${statusColorMap[st].dot}`} />
                        <span>{st}</span>
                      </span>
                      {selectedTicket.status === st && <Check className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. 4-COLUMN STRUCTURED METADATA CARD */}
          <div className="stagger-item stagger-2 rounded-card bg-surface border border-subtle p-4 grid grid-cols-2 md:grid-cols-4 gap-4 divide-y md:divide-y-0 md:divide-x divide-[#2A2A2A]">
            {/* Col 1: Agency */}
            <div className="pt-2 md:pt-0">
              <div className="flex items-center gap-1.5 text-xs text-secondary mb-1">
                <Building2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                <span>Agency</span>
              </div>
              <div className="text-sm font-medium text-primary">{selectedTicket.agencyName}</div>
              <div className="text-xs text-secondary mt-0.5">
                {selectedTicket.region} · {selectedTicket.tboh}
              </div>
            </div>

            {/* Col 2: Intent */}
            <div className="pt-2 md:pt-0 md:pl-4 relative">
              <div className="flex items-center justify-between text-xs text-secondary mb-1">
                <span className="flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <span>Intent</span>
                </span>
                {currentRole.id !== 'requester' && (
                  <button
                    onClick={() => setIntentMenuOpen((o) => !o)}
                    className="text-xs text-secondary hover:text-primary underline"
                  >
                    Edit
                  </button>
                )}
              </div>
              <div>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-btn text-xs font-medium bg-elevated text-primary border border-subtle">
                  {selectedTicket.intentLabel}
                </span>
              </div>
              {intentMenuOpen && (
                <div className="animate-modal absolute left-4 top-14 w-52 rounded-card bg-elevated border border-subtle p-1 z-40">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-secondary">
                    Select Intent
                  </div>
                  {(Object.keys(INTENT_TAXONOMY) as IntentCode[]).map((code) => (
                    <button
                      key={code}
                      onClick={() => {
                        onOverrideIntent(selectedTicket.id, code);
                        setIntentMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs text-primary hover:bg-hover-strong rounded-btn flex items-center justify-between"
                    >
                      <span>{INTENT_TAXONOMY[code].label}</span>
                      {selectedTicket.intent === code && (
                        <Check className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Col 3: Check-in */}
            <div className="pt-2 md:pt-0 md:pl-4">
              <div className="flex items-center gap-1.5 text-xs text-secondary mb-1">
                <Calendar className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                <span>Check-in</span>
              </div>
              <div className="text-sm font-medium text-primary">{selectedTicket.checkInDate}</div>
              <div className="text-xs text-secondary mt-0.5">
                ${selectedTicket.bookingAmountUsd.toLocaleString()} booking
              </div>
            </div>

            {/* Col 4: LCD */}
            <div className="pt-2 md:pt-0 md:pl-4">
              <div className="flex items-center gap-1.5 text-xs text-secondary mb-1">
                <CalendarClock className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                <span>LCD</span>
              </div>
              <div className="text-sm font-medium text-primary">{selectedTicket.lcdDate}</div>
              <div className="text-xs text-secondary mt-0.5">{out.slaSentinel.drivingFactor}</div>
            </div>
          </div>

          {/* 3. 6-CARD HORIZONTAL AGENT OUTPUTS PANEL */}
          <div className="stagger-item stagger-3 rounded-card bg-surface border border-subtle p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium text-primary">Agent Outputs</h2>
                <span className="text-xs text-secondary">Shared Context Layer</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-secondary">
                <span className="w-1.5 h-1.5 rounded-full bg-success-text" />
                <span>6 completed</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {/* Card 1: Context Keeper */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'context' ? null : 'context'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'context'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <FileText className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <Check className="w-3.5 h-3.5 text-success-text" strokeWidth={1.75} />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">Context Keeper</div>
                  <div className="text-xs text-secondary mt-1 leading-snug">
                    {out.contextKeeper.linkedTicketIds.length > 0
                      ? `Linked ${out.contextKeeper.linkedTicketIds.length} past tickets`
                      : 'First TBOH ticket'}
                  </div>
                </div>
              </button>

              {/* Card 2: Intent Classifier */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'intent' ? null : 'intent'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'intent'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <GitBranch className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <Check className="w-3.5 h-3.5 text-success-text" strokeWidth={1.75} />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">Intent Classifier</div>
                  <div className="text-xs text-secondary mt-1 leading-snug">
                    {out.intentClassifier.label}
                  </div>
                </div>
              </button>

              {/* Card 3: Routing Agent */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'routing' ? null : 'routing'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'routing'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <ArrowLeftRight className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <Check className="w-3.5 h-3.5 text-success-text" strokeWidth={1.75} />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">Routing Agent</div>
                  <div className="text-xs text-secondary mt-1 leading-snug">
                    {selectedTicket.ownerId
                      ? `${selectedTicket.ownerName.split(' ')[0]} · ${selectedTicket.region}`
                      : out.routingAgent.assignedAgentName}
                  </div>
                </div>
              </button>

              {/* Card 4: SLA Sentinel */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'sla' ? null : 'sla'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'sla'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <Clock className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <span
                    className={`w-2 h-2 rounded-full ${
                      out.slaSentinel.state === 'Breached'
                        ? 'bg-danger-text'
                        : out.slaSentinel.state === 'At-Risk'
                        ? 'bg-warn-text'
                        : 'bg-success-text'
                    }`}
                  />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">SLA Sentinel</div>
                  <div
                    className={`text-xs mt-1 leading-snug ${
                      out.slaSentinel.state === 'Breached'
                        ? 'text-danger-text'
                        : out.slaSentinel.state === 'At-Risk'
                        ? 'text-warn-text'
                        : 'text-secondary'
                    }`}
                  >
                    {out.slaSentinel.state} · {out.slaSentinel.drivingFactor.replace(' Proximity', '')}
                  </div>
                </div>
              </button>

              {/* Card 5: Escalation Agent */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'escalation' ? null : 'escalation'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'escalation'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <AlertTriangle className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <Check className="w-3.5 h-3.5 text-success-text" strokeWidth={1.75} />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">Escalation Agent</div>
                  <div className="text-xs text-secondary mt-1 leading-snug">
                    {out.escalationAgent.isEscalated
                      ? 'Escalated to EM'
                      : out.escalationAgent.recommended
                      ? 'EM Recommended'
                      : 'No escalation'}
                  </div>
                </div>
              </button>

              {/* Card 6: Insight Miner */}
              <button
                onClick={() => setSelectedAgentCard((c) => (c === 'insight' ? null : 'insight'))}
                className={`relative rounded-card p-3 text-left border flex flex-col justify-between min-h-[120px] ${
                  selectedAgentCard === 'insight'
                    ? 'bg-elevated border-strong'
                    : 'bg-app border-subtle hover:bg-hover'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <BarChart2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                  <Check className="w-3.5 h-3.5 text-success-text" strokeWidth={1.75} />
                </div>
                <div className="mt-3">
                  <div className="text-xs font-medium text-primary">Insight Miner</div>
                  <div className="text-xs text-secondary mt-1 leading-snug font-mono">
                    {out.insightMiner.primaryTheme}
                  </div>
                </div>
              </button>
            </div>

            {/* Expanded Detail Banner when any of the 6 cards is clicked */}
            {selectedAgentCard && (
              <div className="animate-modal mt-3 p-3 rounded-card bg-app border border-subtle text-xs text-primary flex items-center justify-between gap-4">
                <div>
                  {selectedAgentCard === 'context' && (
                    <div>
                      <span className="font-medium text-primary">Context Keeper: </span>
                      <span className="text-secondary">
                        {out.contextKeeper.summaryCardText} ({out.contextKeeper.matchBasis})
                      </span>
                    </div>
                  )}
                  {selectedAgentCard === 'intent' && (
                    <div>
                      <span className="font-medium text-primary">Intent Classifier: </span>
                      <span className="text-secondary">
                        {out.intentClassifier.label} ({(out.intentClassifier.confidence * 100).toFixed(0)}% confidence
                        via {out.intentClassifier.method}). Signals: {out.intentClassifier.matchedSignals.join(', ')}
                      </span>
                    </div>
                  )}
                  {selectedAgentCard === 'routing' && (
                    <div>
                      <span className="font-medium text-primary">Routing Audit: </span>
                      <span className="text-secondary">{out.routingAgent.auditReason}</span>
                    </div>
                  )}
                  {selectedAgentCard === 'sla' && (
                    <div>
                      <span className="font-medium text-primary">SLA Calculation: </span>
                      <span className="text-secondary">{out.slaSentinel.formulaExplanation}</span>
                    </div>
                  )}
                  {selectedAgentCard === 'escalation' && (
                    <div>
                      <span className="font-medium text-primary">
                        Escalation Assessment (Risk {out.escalationAgent.riskScore}/100):{' '}
                      </span>
                      <span className="text-secondary">
                        {out.escalationAgent.reason} — {out.escalationAgent.recommendedAction}
                      </span>
                    </div>
                  )}
                  {selectedAgentCard === 'insight' && (
                    <div>
                      <span className="font-medium text-primary">Insight Miner: </span>
                      <span className="text-secondary">
                        {out.insightMiner.insightSummary} ({out.insightMiner.suggestedBacklogId}:{' '}
                        {out.insightMiner.suggestedBacklogTitle})
                      </span>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setSelectedAgentCard(null)}
                  className="text-xs text-secondary hover:text-primary shrink-0"
                >
                  Close
                </button>
              </div>
            )}
          </div>

          {/* 4. BOTTOM OUTPUT SUMMARY & THREAD TABS */}
          <div className="stagger-item stagger-4 rounded-card bg-surface border border-subtle p-4">
            {/* Tab Navigation Header */}
            <div className="flex flex-wrap items-center gap-1 pb-3 mb-4 border-b border-subtle">
              <button
                onClick={() => setBottomTab('outputs')}
                className={`px-3 py-1.5 rounded-btn text-xs font-medium ${
                  bottomTab === 'outputs'
                    ? 'bg-elevated text-primary border border-subtle'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                Output Summary
              </button>

              {currentRole.id !== 'requester' && (
                <button
                  onClick={() => setBottomTab('side_convo')}
                  className={`px-3 py-1.5 rounded-btn text-xs font-medium ${
                    bottomTab === 'side_convo'
                      ? 'bg-elevated text-primary border border-subtle'
                      : 'text-secondary hover:text-primary hover:bg-hover'
                  }`}
                >
                  Side Conversations ({selectedTicket.sideConversations.length})
                </button>
              )}

              <button
                onClick={() => setBottomTab('thread')}
                className={`px-3 py-1.5 rounded-btn text-xs font-medium ${
                  bottomTab === 'thread'
                    ? 'bg-elevated text-primary border border-subtle'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                Ticket Thread ({selectedTicket.messages.length})
              </button>

              <button
                onClick={() => setBottomTab('timeline')}
                className={`px-3 py-1.5 rounded-btn text-xs font-medium ${
                  bottomTab === 'timeline'
                    ? 'bg-elevated text-primary border border-subtle'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                Timeline ({selectedTicket.timeline.length})
              </button>
            </div>

            {/* TAB 1: OUTPUT SUMMARY */}
            {bottomTab === 'outputs' && (
              <div className="space-y-3">
                <div className="flex items-start gap-3 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-success-text mt-1.5 shrink-0" />
                  <span className="w-36 shrink-0 font-medium text-primary">Context Keeper</span>
                  <span className="text-secondary">
                    {out.contextKeeper.linkedTicketIds.length > 0
                      ? `Linked ${out.contextKeeper.linkedTicketIds.length} related tickets (${out.contextKeeper.linkedTicketIds.join(
                          ', '
                        )}) — ${out.contextKeeper.matchBasis}`
                      : out.contextKeeper.summaryCardText}
                  </span>
                </div>

                <div className="flex items-start gap-3 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-success-text mt-1.5 shrink-0" />
                  <span className="w-36 shrink-0 font-medium text-primary">Intent Classifier</span>
                  <span className="text-secondary">
                    Classified intent: <span className="text-primary font-medium">{out.intentClassifier.label}</span> (
                    {out.intentClassifier.confidence.toFixed(2)}) · {out.intentClassifier.method}
                  </span>
                </div>

                <div className="flex items-start gap-3 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary mt-1.5 shrink-0" />
                  <span className="w-36 shrink-0 font-medium text-primary">Routing Agent</span>
                  <span className="text-secondary">{out.routingAgent.auditReason}</span>
                </div>

                <div className="flex items-start gap-3 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                      out.slaSentinel.state === 'Breached'
                        ? 'bg-danger-text'
                        : out.slaSentinel.state === 'At-Risk'
                        ? 'bg-warn-text'
                        : 'bg-success-text'
                    }`}
                  />
                  <span className="w-36 shrink-0 font-medium text-primary">SLA Sentinel</span>
                  <span className="text-secondary">
                    SLA <span className="text-primary font-medium">{out.slaSentinel.state}</span> (
                    {out.slaSentinel.remainingText}) — Check-in: {selectedTicket.checkInDate}, LCD:{' '}
                    {selectedTicket.lcdDate}
                  </span>
                </div>

                <div className="flex items-start gap-3 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-success-text mt-1.5 shrink-0" />
                  <span className="w-36 shrink-0 font-medium text-primary">Side-Thread Guard</span>
                  <span className="text-secondary">
                    {selectedTicket.sideConversations.length > 0
                      ? `${selectedTicket.sideConversations[0].guardStatus}: ${selectedTicket.sideConversations[0].recipients
                          .map((r) => r.email)
                          .join(', ')}`
                      : 'Explicit recipient lock active for supplier and agency side threads.'}
                  </span>
                </div>

                <div className="flex items-start gap-3 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                      out.escalationAgent.isEscalated ? 'bg-danger-text' : 'bg-secondary'
                    }`}
                  />
                  <span className="w-36 shrink-0 font-medium text-primary">Escalation & Insights</span>
                  <span className="text-secondary">
                    {out.escalationAgent.summaryText} · Theme{' '}
                    <button
                      onClick={() => onNavigateToInsights(out.insightMiner.primaryTheme)}
                      className="text-primary hover:underline font-mono"
                    >
                      {out.insightMiner.primaryTheme}
                    </button>{' '}
                    linked to <span className="font-mono text-primary">{out.insightMiner.suggestedBacklogId}</span>
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-subtle">
                  <div className="text-xs font-medium text-secondary mb-1">Request Summary</div>
                  <p className="text-xs text-primary leading-relaxed">{selectedTicket.description}</p>
                </div>
              </div>
            )}

            {/* TAB 2: SIDE CONVERSATIONS (MVP-3) */}
            {bottomTab === 'side_convo' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-app p-3 rounded-card border border-subtle">
                  <div className="flex items-center gap-2 text-xs text-secondary">
                    <Lock className="w-4 h-4 text-secondary shrink-0" strokeWidth={1.75} />
                    <span>
                      <strong className="text-primary">Side-Thread Guard:</strong> Recipients are explicitly bound to
                      the thread and preserved across ticket transfers.
                    </span>
                  </div>
                  <button
                    onClick={() => setCreatingNewSideConvo((c) => !c)}
                    className="px-3 py-1 rounded-btn bg-btn hover:bg-hover-strong text-primary border border-subtle text-xs font-medium shrink-0"
                  >
                    New Side Thread
                  </button>
                </div>

                {creatingNewSideConvo && (
                  <div className="animate-modal p-4 rounded-card bg-app border border-subtle space-y-3">
                    <div className="text-xs font-medium text-primary">
                      New Side Conversation (Explicit Recipients)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input
                        value={newSideSubject}
                        onChange={(e) => setNewSideSubject(e.target.value)}
                        placeholder="Thread subject"
                        className="px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                      />
                      <input
                        value={newSidePartner}
                        onChange={(e) => setNewSidePartner(e.target.value)}
                        placeholder="Supplier / Partner name"
                        className="px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                      />
                      <input
                        value={newSideRecipName}
                        onChange={(e) => setNewSideRecipName(e.target.value)}
                        placeholder="Recipient name"
                        className="px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                      />
                      <input
                        value={newSideRecipEmail}
                        onChange={(e) => setNewSideRecipEmail(e.target.value)}
                        placeholder="Recipient email"
                        className="px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                      />
                    </div>
                    <textarea
                      value={newSideInitialMsg}
                      onChange={(e) => setNewSideInitialMsg(e.target.value)}
                      placeholder="Write message to explicit recipients..."
                      rows={2}
                      className="w-full px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setCreatingNewSideConvo(false)}
                        className="px-3 py-1.5 rounded-btn text-xs text-secondary hover:text-primary"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          if (!newSideSubject.trim() || !newSideRecipEmail.trim()) return;
                          onCreateSideConversation(
                            selectedTicket.id,
                            newSideSubject,
                            newSidePartner || 'Supplier Partner',
                            newSideRecipName || 'Supplier Desk',
                            newSideRecipEmail,
                            newSideInitialMsg || 'Requesting urgent update on booking.'
                          );
                          setCreatingNewSideConvo(false);
                          setNewSideSubject('');
                          setNewSidePartner('');
                          setNewSideRecipName('');
                          setNewSideRecipEmail('');
                          setNewSideInitialMsg('');
                        }}
                        className="px-3 py-1.5 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium"
                      >
                        Create Thread
                      </button>
                    </div>
                  </div>
                )}

                {selectedTicket.sideConversations.length === 0 ? (
                  <div className="text-center py-6 text-xs text-secondary">
                    No active side conversations on this ticket.
                  </div>
                ) : (
                  selectedTicket.sideConversations.map((sc) => (
                    <div key={sc.id} className="rounded-card bg-app border border-subtle p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-primary">{sc.subject}</div>
                          <div className="text-xs text-secondary">
                            Partner: {sc.partnerName} · Transfers Survived: {sc.transferCount}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-btn text-[11px] font-medium bg-success-bg text-success-text border border-success-border flex items-center gap-1">
                          <Lock className="w-3 h-3" strokeWidth={1.75} />
                          <span>{sc.guardStatus}</span>
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-secondary">
                          Explicit Recipients (Decoupled from Ticket Group)
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {sc.recipients.map((r, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-btn bg-surface border border-subtle text-xs text-primary flex items-center gap-1.5"
                            >
                              <span className="font-medium">{r.name}</span>
                              <span className="text-secondary">&lt;{r.email}&gt;</span>
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-elevated text-secondary">
                                {r.role}
                              </span>
                            </span>
                          ))}
                        </div>
                        <div className="text-xs text-secondary">{sc.guardAuditNote}</div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-subtle">
                        {sc.messages.map((m) => (
                          <div key={m.id} className="p-3 rounded-card bg-surface border border-subtle text-xs">
                            <div className="flex items-center justify-between text-xs text-secondary mb-1">
                              <span className="font-medium text-primary">
                                {m.senderName} <span className="text-secondary font-normal">({m.senderRole})</span>
                              </span>
                              <span>{m.timestamp}</span>
                            </div>
                            <p className="text-secondary leading-relaxed">{m.content}</p>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            value={newRecipientName}
                            onChange={(e) => setNewRecipientName(e.target.value)}
                            placeholder="Optional: Add recipient name"
                            className="px-3 py-1.5 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                          />
                          <input
                            value={newRecipientEmail}
                            onChange={(e) => setNewRecipientEmail(e.target.value)}
                            placeholder="Optional: Add recipient email"
                            className="px-3 py-1.5 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                          />
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={sideReplyText}
                            onChange={(e) => setSideReplyText(e.target.value)}
                            placeholder="Reply to explicit side-thread recipients..."
                            className="flex-1 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
                          />
                          <button
                            onClick={() => {
                              if (!sideReplyText.trim() && !newRecipientEmail.trim()) return;
                              onAddSideConversationMessage(
                                selectedTicket.id,
                                sc.id,
                                sideReplyText || `Added explicit recipient ${newRecipientEmail} to thread.`,
                                newRecipientEmail.trim()
                                  ? {
                                      name: newRecipientName.trim() || newRecipientEmail.split('@')[0],
                                      email: newRecipientEmail.trim(),
                                      role: 'Finance / Ops',
                                    }
                                  : undefined
                              );
                              setSideReplyText('');
                              setNewRecipientName('');
                              setNewRecipientEmail('');
                            }}
                            className="px-3 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Send</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: TICKET THREAD & INTERNAL NOTES */}
            {bottomTab === 'thread' && (
              <div className="space-y-3">
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {selectedTicket.messages
                    .filter((m) => (currentRole.id === 'requester' ? m.type === 'external' : true))
                    .map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-card border text-xs ${
                          m.type === 'internal'
                            ? 'bg-warn-bg border-warn-border text-primary'
                            : 'bg-app border-subtle text-primary'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{m.authorName}</span>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded border font-medium ${
                                m.type === 'internal'
                                  ? 'bg-warn-bg text-warn-text border-warn-border'
                                  : 'bg-surface text-secondary border-subtle'
                              }`}
                            >
                              {m.type === 'internal' ? 'Internal Note' : 'External Reply'}
                            </span>
                          </div>
                          <span className="text-xs text-secondary">{m.timestamp}</span>
                        </div>
                        <p className="text-secondary leading-relaxed">{m.content}</p>
                      </div>
                    ))}
                </div>

                <div className="pt-2 border-t border-subtle space-y-2">
                  {currentRole.id !== 'requester' && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setNewMessageType('external')}
                        className={`px-2.5 py-1 rounded-btn text-xs font-medium border ${
                          newMessageType === 'external'
                            ? 'bg-elevated text-primary border-strong'
                            : 'bg-app text-secondary border-subtle'
                        }`}
                      >
                        External Reply
                      </button>
                      <button
                        onClick={() => setNewMessageType('internal')}
                        className={`px-2.5 py-1 rounded-btn text-xs font-medium border ${
                          newMessageType === 'internal'
                            ? 'bg-warn-bg text-warn-text border-warn-border'
                            : 'bg-app text-secondary border-subtle'
                        }`}
                      >
                        Internal Note
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={newMessageText}
                      onChange={(e) => setNewMessageText(e.target.value)}
                      placeholder={
                        newMessageType === 'internal'
                          ? 'Add internal note (hidden from agency)...'
                          : 'Write external update to agency...'
                      }
                      className="flex-1 px-3 py-2 rounded-card bg-app border border-subtle text-xs text-primary placeholder:text-muted"
                    />
                    <button
                      onClick={() => {
                        if (!newMessageText.trim()) return;
                        onAddTicketMessage(
                          selectedTicket.id,
                          newMessageText,
                          currentRole.id === 'requester' ? 'external' : newMessageType
                        );
                        setNewMessageText('');
                      }}
                      className="px-3.5 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Post</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: ACTIVITY TIMELINE */}
            {bottomTab === 'timeline' && (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {selectedTicket.timeline.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start gap-3 p-3 rounded-card bg-app border border-subtle text-xs"
                  >
                    <History className="w-4 h-4 text-secondary mt-0.5 shrink-0" strokeWidth={1.75} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-primary">{ev.title}</span>
                        <span className="text-xs text-secondary shrink-0">{ev.timestamp}</span>
                      </div>
                      <div className="text-secondary mt-0.5">{ev.detail}</div>
                      <div className="text-[11px] text-muted mt-0.5">Actor: {ev.actor}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (4 COLUMNS) */}
        <div className="col-span-12 xl:col-span-4 space-y-6">
          {/* RIGHT CARD 1: Ticket Priority & SLA */}
          <div className="stagger-item stagger-2 rounded-card bg-surface border border-subtle p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-primary">Ticket Priority</h3>
              <span className={`text-xs font-medium px-2.5 py-0.5 rounded-btn ${prioStyle.badge}`}>
                {prioStyle.text}
              </span>
            </div>

            {/* Minimal Flat Neutral Progress Track */}
            <div className="relative h-1.5 rounded-full bg-app border border-subtle overflow-hidden my-3">
              <div
                className={`h-full ${
                  selectedTicket.priority === 'P1'
                    ? 'bg-danger-text w-full'
                    : selectedTicket.priority === 'P2'
                    ? 'bg-warn-text w-1/2'
                    : 'bg-secondary w-1/4'
                }`}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-secondary mt-2">
              <span>Low</span>
              <span>Medium</span>
              <span className={selectedTicket.priority === 'P1' ? 'text-primary font-medium' : ''}>High</span>
            </div>

            <div className="mt-4 pt-3 border-t border-subtle flex items-center justify-between text-xs">
              <span className="text-secondary">Assignee & SLA</span>
              <span className="text-primary font-medium">
                {selectedTicket.ownerName} ·{' '}
                <span
                  className={
                    out.slaSentinel.state === 'Breached'
                      ? 'text-danger-text'
                      : out.slaSentinel.state === 'At-Risk'
                      ? 'text-warn-text'
                      : 'text-success-text'
                  }
                >
                  {out.slaSentinel.remainingText}
                </span>
              </span>
            </div>
          </div>

          {/* RIGHT CARD 2: Related Tickets */}
          <div className="stagger-item stagger-3 rounded-card bg-surface border border-subtle p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-secondary" strokeWidth={1.75} />
                <h3 className="text-sm font-medium text-primary">Related Tickets ({relatedTickets.length})</h3>
              </div>
              <span className="text-xs text-secondary font-mono">{selectedTicket.tboh}</span>
            </div>

            {relatedTickets.length === 0 ? (
              <div className="p-3 rounded-card bg-app border border-subtle text-xs text-secondary text-center">
                No prior linked tickets for {selectedTicket.tboh}.
              </div>
            ) : (
              <div className="space-y-2">
                {relatedTickets.map((rel) => (
                  <button
                    key={rel.id}
                    onClick={() => onSelectTicket(rel.id)}
                    className="w-full p-3 rounded-card bg-app hover:bg-hover border border-subtle flex items-center justify-between text-left group"
                  >
                    <div>
                      <div className="text-xs font-medium text-primary flex items-center gap-1.5">
                        <span>{rel.id}</span>
                        <ExternalLink
                          className="w-3.5 h-3.5 text-secondary opacity-0 group-hover:opacity-100 transition-opacity"
                          strokeWidth={1.75}
                        />
                      </div>
                      <div className="text-xs text-secondary mt-0.5">{rel.title}</div>
                    </div>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-btn border ${
                        rel.status === 'Resolved'
                          ? 'bg-success-bg text-success-text border-success-border'
                          : 'bg-surface text-secondary border-subtle'
                      }`}
                    >
                      {rel.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT CARD 3: Next Actions */}
          <div className="stagger-item stagger-4 rounded-card bg-surface border border-subtle p-4">
            <h3 className="text-sm font-medium text-primary mb-3">Next Actions</h3>

            <div className="space-y-2">
              {currentRole.id !== 'requester' && (
                <button
                  onClick={() => setAssignModalOpen(true)}
                  className="w-full py-2.5 px-4 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium flex items-center justify-center gap-2"
                >
                  <UserPlus className="w-4 h-4" strokeWidth={1.75} />
                  <span>{selectedTicket.ownerId ? 'Assign / Transfer Ticket' : 'Assign Ticket'}</span>
                </button>
              )}

              {currentRole.id !== 'requester' && (
                <button
                  onClick={() => setEscalateModalOpen(true)}
                  disabled={selectedTicket.status === 'Escalated'}
                  className={`w-full py-2.5 px-4 rounded-btn border text-xs font-medium flex items-center justify-center gap-2 ${
                    selectedTicket.status === 'Escalated'
                      ? 'bg-danger-bg border-danger-border text-danger-text opacity-70 cursor-not-allowed'
                      : 'bg-btn hover:bg-hover-strong border-subtle text-primary'
                  }`}
                >
                  <ArrowUp className="w-4 h-4" strokeWidth={1.75} />
                  <span>
                    {selectedTicket.status === 'Escalated' ? 'Escalated to Rajesh Mehta (EM)' : 'Escalate'}
                  </span>
                </button>
              )}

              <button
                onClick={() => setUpdateModalOpen(true)}
                className="w-full py-2.5 px-4 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-primary text-xs font-medium flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
                <span>Add Update</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL 1: ASSIGN / TRANSFER TICKET */}
      {assignModalOpen && (
        <div className="animate-backdrop fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="animate-modal w-full max-w-lg rounded-card bg-elevated border border-subtle p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-primary">Assign / Transfer Ticket ({selectedTicket.id})</h3>
                <p className="text-xs text-secondary mt-0.5">
                  Routing by Region, Priority, Agent Availability, and Ranking
                </p>
              </div>
              <button
                onClick={() => setAssignModalOpen(false)}
                className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-secondary">Select Target Owner</div>
              {OPS_AGENTS.map((ag) => {
                const isRegionMatch = ag.region === selectedTicket.region;
                const isSelected = ag.id === selectedTargetAgentId;
                return (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedTargetAgentId(ag.id)}
                    className={`w-full p-3 rounded-card border text-left flex items-center justify-between ${
                      isSelected
                        ? 'bg-hover-strong border-strong text-primary'
                        : 'bg-surface border-subtle text-secondary hover:bg-hover hover:text-primary'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium text-primary flex items-center gap-2">
                        <span>{ag.name}</span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-elevated text-secondary border border-subtle">
                          {ag.region}
                        </span>
                        {isRegionMatch && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-success-bg text-success-text border border-success-border">
                            Region Match
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-secondary mt-0.5">
                        Rank #{ag.ranking} · {ag.shiftWindow}
                      </div>
                    </div>
                    <div className="text-xs font-medium text-primary">
                      Load {ag.currentLoad}/{ag.maxLoad}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedTicket.sideConversations.length > 0 && (
              <div className="p-3 rounded-card bg-surface border border-subtle text-xs text-secondary flex items-start gap-2">
                <Lock className="w-4 h-4 text-secondary shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <strong className="text-primary">Side-Thread Guard:</strong> Transferring this ticket preserves
                  explicit supplier recipients (
                  {selectedTicket.sideConversations[0].recipients.map((r) => r.email).join(', ')}) and adds the new
                  owner.
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-secondary">Routing Audit Note</label>
              <input
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setAssignModalOpen(false)}
                className="px-3 py-2 rounded-btn text-xs text-secondary hover:text-primary"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const target = OPS_AGENTS.find((a) => a.id === selectedTargetAgentId) || OPS_AGENTS[0];
                  onAssignOrTransfer(selectedTicket.id, target, transferNote);
                  setAssignModalOpen(false);
                }}
                className="px-4 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium"
              >
                Confirm Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: FIRST-CLASS ESCALATE TO ESCALATION MANAGER */}
      {escalateModalOpen && (
        <div className="animate-backdrop fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="animate-modal w-full max-w-lg rounded-card bg-elevated border border-subtle p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-card bg-danger-bg border border-danger-border flex items-center justify-center text-danger-text">
                  <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-primary">Escalate to Escalation Manager</h3>
                  <p className="text-xs text-secondary">
                    Directly transfers ownership and queue to Rajesh Mehta (EM)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEscalateModalOpen(false)}
                className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-3 rounded-card bg-surface border border-subtle text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-secondary">Booking / Check-in / LCD</span>
                <span className="text-primary font-medium">
                  {selectedTicket.tboh} · Check-in {selectedTicket.checkInDate} · LCD {selectedTicket.lcdDate}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">SLA Status</span>
                <span className="text-warn-text font-medium">
                  {out.slaSentinel.state} ({out.slaSentinel.remainingText})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-secondary">Target Queue</span>
                <span className="text-primary font-medium">Rajesh Mehta · Escalation Manager Queue</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-secondary">Escalation Reason</label>
              <textarea
                value={escalationReason}
                onChange={(e) => setEscalationReason(e.target.value)}
                rows={3}
                className="w-full mt-1.5 px-3 py-2 rounded-card bg-surface border border-subtle text-xs text-primary"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEscalateModalOpen(false)}
                className="px-3 py-2 rounded-btn text-xs text-secondary hover:text-primary"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onEscalateToEM(selectedTicket.id, escalationReason);
                  setEscalateModalOpen(false);
                }}
                className="px-4 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium"
              >
                Escalate to EM Queue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD UPDATE */}
      {updateModalOpen && (
        <div className="animate-backdrop fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="animate-modal w-full max-w-lg rounded-card bg-elevated border border-subtle p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-primary">Add Update to {selectedTicket.id}</h3>
              <button
                onClick={() => setUpdateModalOpen(false)}
                className="w-7 h-7 rounded-btn flex items-center justify-center text-secondary hover:text-primary hover:bg-hover"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {currentRole.id !== 'requester' && (
              <div className="flex gap-2">
                <button
                  onClick={() => setNewMessageType('external')}
                  className={`flex-1 py-2 rounded-btn text-xs font-medium border ${
                    newMessageType === 'external'
                      ? 'bg-hover-strong text-primary border-strong'
                      : 'bg-surface text-secondary border-subtle'
                  }`}
                >
                  External Agency Reply
                </button>
                <button
                  onClick={() => setNewMessageType('internal')}
                  className={`flex-1 py-2 rounded-btn text-xs font-medium border ${
                    newMessageType === 'internal'
                      ? 'bg-warn-bg text-warn-text border-warn-border'
                      : 'bg-surface text-secondary border-subtle'
                  }`}
                >
                  Internal Note
                </button>
              </div>
            )}

            <textarea
              value={newMessageText}
              onChange={(e) => setNewMessageText(e.target.value)}
              rows={4}
              placeholder={
                newMessageType === 'internal'
                  ? 'Write internal ops note...'
                  : 'Write external reply to agency...'
              }
              className="w-full px-3 py-2.5 rounded-card bg-surface border border-subtle text-xs text-primary placeholder:text-muted"
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setUpdateModalOpen(false)}
                className="px-3 py-2 rounded-btn text-xs text-secondary hover:text-primary"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (!newMessageText.trim()) return;
                  onAddTicketMessage(
                    selectedTicket.id,
                    newMessageText,
                    currentRole.id === 'requester' ? 'external' : newMessageType
                  );
                  setNewMessageText('');
                  setUpdateModalOpen(false);
                  setBottomTab('thread');
                }}
                className="px-4 py-2 rounded-btn bg-[#FFFFFF] text-[#0D0D0D] hover:bg-[#E5E5E5] text-xs font-medium"
              >
                Post Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
