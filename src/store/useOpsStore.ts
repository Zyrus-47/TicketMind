import { create } from 'zustand';
import {
  AgencyRecord,
  AgentOutput,
  AgentRosterMember,
  EMQueueItem,
  IntentId,
  LinkedTicket,
  PaneRunStatus,
  RoleId,
  SideThread,
  ThemeInsight,
  ThreadMessage,
  Ticket,
  TimelineEvent,
  ToastItem,
} from '../data/types';
import {
  INTENT_LABELS,
  ROLE_META,
  SEED_AGENCIES,
  SEED_AGENT_OUTPUTS,
  SEED_CONVERSATIONS,
  SEED_EM_QUEUE,
  SEED_LINKED_TICKETS,
  SEED_ROSTER,
  SEED_SIDE_THREADS,
  SEED_THEMES,
  SEED_TICKETS,
  SEED_TIMELINES,
} from '../data/seed';

export type AgentPaneKey = 'context' | 'routing' | 'sla';

interface OpsStoreState {
  tickets: Record<string, Ticket>;
  ticketIds: string[];
  linkedTicketsPool: LinkedTicket[];
  roster: AgentRosterMember[];
  agencies: AgencyRecord[];
  emQueue: EMQueueItem[];
  themes: ThemeInsight[];
  selectedTicketId: string | null;
  role: RoleId;
  timelines: Record<string, TimelineEvent[]>;
  sideThreads: Record<string, SideThread>;
  conversations: Record<string, ThreadMessage[]>;
  agentOutputs: Record<string, AgentOutput>;
  paneStatuses: Record<AgentPaneKey, PaneRunStatus>;
  runNonce: number;
  toasts: ToastItem[];
  sidebarCollapsed: boolean;
  insightsOpen: boolean;

  // Navigation & view actions
  selectTicket: (id: string | null) => void;
  setRole: (role: RoleId) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setInsightsOpen: (open: boolean) => void;

  // Agent streaming actions
  setPaneStatus: (pane: AgentPaneKey, status: PaneRunStatus) => void;
  replayAgents: () => void;

  // Toast management
  pushToast: (text: string, onUndo?: () => void) => void;
  dismissToast: (id: string) => void;

  // Ticket & Agent Pane Actions
  reassignTicket: (ticketId: string, agentId: string, reason: string) => void;
  overrideRouting: (ticketId: string, agentId: string, reason: string) => void;
  acceptRouting: (ticketId: string) => void;
  unassignTicket: (ticketId: string) => void;
  transferTicket: (ticketId: string, targetAgentId: string, reason: string) => void;
  escalateTicket: (ticketId: string, emId: string, reason: string) => void;
  takeOverTicket: (ticketId: string) => void;
  deEscalateTicket: (ticketId: string) => void;
  resolveTicket: (ticketId: string, note: string) => void;
  setPendingTicket: (ticketId: string) => void;
  changeIntent: (ticketId: string, intent: IntentId) => void;
  linkTicket: (ticketId: string, linkedTicketId: string) => void;
  flagProductIssue: (ticketId: string, themeTag: string) => void;
  executeAiAction: (ticketId: string) => void;

  // Side thread & composer actions
  addSideRecipient: (ticketId: string, email: string) => void;
  removeSideRecipient: (ticketId: string, email: string) => void;
  sendMessage: (
    ticketId: string,
    tab: 'agency' | 'internal' | 'supplier',
    content: string
  ) => void;
}

const initialTicketsMap: Record<string, Ticket> = {};
SEED_TICKETS.forEach((t) => {
  initialTicketsMap[t.id] = { ...t, themes: [...t.themes] };
});

function formatNow(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 5);
}

export const useOpsStore = create<OpsStoreState>((set, get) => ({
  tickets: initialTicketsMap,
  ticketIds: SEED_TICKETS.map((t) => t.id),
  linkedTicketsPool: [...SEED_LINKED_TICKETS],
  roster: [...SEED_ROSTER],
  agencies: [...SEED_AGENCIES],
  emQueue: [...SEED_EM_QUEUE],
  themes: SEED_THEMES.map((th) => ({ ...th, sampleTicketIds: [...th.sampleTicketIds] })),
  selectedTicketId: null,
  role: 'agent',
  timelines: JSON.parse(JSON.stringify(SEED_TIMELINES)) as Record<string, TimelineEvent[]>,
  sideThreads: JSON.parse(JSON.stringify(SEED_SIDE_THREADS)) as Record<string, SideThread>,
  conversations: JSON.parse(JSON.stringify(SEED_CONVERSATIONS)) as Record<string, ThreadMessage[]>,
  agentOutputs: JSON.parse(JSON.stringify(SEED_AGENT_OUTPUTS)) as Record<string, AgentOutput>,
  paneStatuses: {
    context: 'idle',
    routing: 'idle',
    sla: 'idle',
  },
  runNonce: 0,
  toasts: [],
  sidebarCollapsed: true,
  insightsOpen: false,

  selectTicket: (id) => {
    set((state) => ({
      selectedTicketId: id,
      paneStatuses: { context: 'idle', routing: 'idle', sla: 'idle' },
      runNonce: id ? state.runNonce + 1 : state.runNonce,
    }));
  },

  setRole: (role) => {
    set({ role });
    get().pushToast(`Role switched to ${ROLE_META[role].label}`);
  },

  toggleSidebar: () => {
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));
  },

  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed });
  },

  setInsightsOpen: (open) => {
    set({ insightsOpen: open });
  },

  setPaneStatus: (pane, status) => {
    set((state) => ({
      paneStatuses: {
        ...state.paneStatuses,
        [pane]: status,
      },
    }));
  },

  replayAgents: () => {
    set((state) => ({
      paneStatuses: { context: 'idle', routing: 'idle', sla: 'idle' },
      runNonce: state.runNonce + 1,
    }));
    get().pushToast('Agent streams restarted');
  },

  pushToast: (text, onUndo) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { id, text, undoLabel: onUndo ? 'Undo' : undefined, onUndo }],
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  reassignTicket: (ticketId, agentId, reason) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    const target = state.roster.find((r) => r.id === agentId);
    if (!ticket || !output || !target) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Reassigned to ${target.name} (${target.region}), reason: ${reason}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          owner: target.name,
          ownerId: target.id,
          status: ticket.status === 'New' ? 'Open' : ticket.status,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: target.name,
          assigneeId: target.id,
          routingReason: `Reassigned to ${target.name} (${target.region}, load ${target.load}/${target.maxLoad}): ${reason}`,
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Reassigned to ${target.name}`, () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  overrideRouting: (ticketId, agentId, reason) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    const target = state.roster.find((r) => r.id === agentId);
    if (!ticket || !output || !target) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Routing overridden to ${target.name}, reason: ${reason}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          owner: target.name,
          ownerId: target.id,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: target.name,
          assigneeId: target.id,
          routingReason: `Human override to ${target.name} (${target.region}): ${reason}`,
          routingSteps: [
            ...output.routingSteps.slice(0, 3),
            { label: 'Human override', value: `${target.name} · ${reason}` },
          ],
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Routing overridden', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  acceptRouting: (ticketId) => {
    const state = get();
    const output = state.agentOutputs[ticketId];
    if (!output) return;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Accepted routing to ${output.assignee}`,
    };

    set({
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Routing accepted', () => {
      set((s) => ({
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  unassignTicket: (ticketId) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    if (!ticket || !output) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: 'Ticket unassigned and returned to triage queue',
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          owner: 'Unassigned',
          ownerId: null,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: 'Unassigned',
          assigneeId: null,
          routingReason: 'Unassigned by operator; awaiting triage dispatch.',
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Ticket unassigned', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  transferTicket: (ticketId, targetAgentId, reason) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    const sideThread = state.sideThreads[ticketId];
    const target = state.roster.find((r) => r.id === targetAgentId);
    if (!ticket || !output || !sideThread || !target) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevSideThread = JSON.parse(JSON.stringify(sideThread)) as SideThread;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    // Preserve all existing recipients and add the new owner automatically
    const updatedRecipients = sideThread.recipients.includes(target.email)
      ? [...sideThread.recipients]
      : [...sideThread.recipients, target.email];

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Transferred to ${target.name} (${target.region}), reason: ${reason}. Side-thread recipients preserved + added ${target.email}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          owner: target.name,
          ownerId: target.id,
          region: target.region,
        },
      },
      sideThreads: {
        ...state.sideThreads,
        [ticketId]: {
          ...sideThread,
          recipients: updatedRecipients,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: target.name,
          assigneeId: target.id,
          routingReason: `Transferred to ${target.name} (${target.region}): ${reason}. Side-thread recipients preserved.`,
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Ticket transferred · recipients preserved', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        sideThreads: { ...s.sideThreads, [ticketId]: prevSideThread },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  escalateTicket: (ticketId, emId, reason) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    const em =
      state.roster.find((r) => r.id === emId) ||
      state.roster.find((r) => r.role === 'escalation_manager') ||
      SEED_ROSTER[4];
    if (!ticket || !output) return;

    const actor = ROLE_META[state.role].userName;
    const prevTimeline = [...(state.timelines[ticketId] || [])];

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Escalated by ${actor}, reason: ${reason}`,
    };

    const newEmQueueItem: EMQueueItem = {
      id: ticket.id,
      title: ticket.title,
      agency: ticket.agency,
      tboh: ticket.tboh,
      checkInIn: output.slaData.checkInIn,
      escalatedBy: actor,
      reason,
      owner: em.name,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Escalated',
          owner: em.name,
          ownerId: em.id,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: em.name,
          assigneeId: em.id,
          routingReason: `Escalated to ${em.name} (Escalation Manager): ${reason}`,
          slaData: {
            ...output.slaData,
            ownedByEM: true,
          },
        },
      },
      emQueue: [
        newEmQueueItem,
        ...state.emQueue.filter((item) => item.id !== ticket.id),
      ],
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Ticket escalated');
  },

  takeOverTicket: (ticketId) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    if (!ticket || !output) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Escalation Manager ${actor} took direct ownership`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Escalated',
          owner: actor,
          ownerId: 'EM-RAJESH',
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: actor,
          assigneeId: 'EM-RAJESH',
          routingReason: `Owned directly by Escalation Manager ${actor}.`,
          slaData: {
            ...output.slaData,
            ownedByEM: true,
          },
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Taken over by Escalation Manager', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  deEscalateTicket: (ticketId) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    if (!ticket || !output) return;

    const prevTicket = { ...ticket };
    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;
    const regionalAgent =
      state.roster.find((r) => r.role === 'agent' && r.region === ticket.region) ||
      SEED_ROSTER[0];

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `De-escalated by ${actor} back to ${regionalAgent.name} (${regionalAgent.region})`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Open',
          owner: regionalAgent.name,
          ownerId: regionalAgent.id,
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: regionalAgent.name,
          assigneeId: regionalAgent.id,
          routingReason: `De-escalated from EM queue to ${regionalAgent.name}.`,
          slaData: {
            ...output.slaData,
            ownedByEM: false,
          },
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Ticket de-escalated', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  resolveTicket: (ticketId, note) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    if (!ticket || !output) return;

    const actor = ROLE_META[state.role].userName;
    const prevTimeline = [...(state.timelines[ticketId] || [])];

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Resolved by ${actor}: ${note}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Resolved',
        },
      },
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          slaData: {
            ...output.slaData,
            slaState: 'Healthy',
            hoursLeft: 'Resolved',
          },
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Ticket resolved');
  },

  setPendingTicket: (ticketId) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    if (!ticket) return;

    const prevTicket = { ...ticket };
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: 'Status set to Pending (awaiting external response)',
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Pending',
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast('Status set to Pending', () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  changeIntent: (ticketId, intent) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    if (!ticket) return;

    const prevTicket = { ...ticket };
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Changed intent to ${INTENT_LABELS[intent]}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          intent,
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Intent updated to ${INTENT_LABELS[intent]}`, () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  linkTicket: (ticketId, linkedTicketId) => {
    const state = get();
    const output = state.agentOutputs[ticketId];
    if (!output || output.linkedTicketIds.includes(linkedTicketId)) return;

    const prevOutput = JSON.parse(JSON.stringify(output)) as AgentOutput;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Linked historical case ${linkedTicketId}`,
    };

    set({
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          linkedTicketIds: [...output.linkedTicketIds, linkedTicketId],
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Linked ${linkedTicketId}`, () => {
      set((s) => ({
        agentOutputs: { ...s.agentOutputs, [ticketId]: prevOutput },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  flagProductIssue: (ticketId, themeTag) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    if (!ticket) return;

    const prevTicket = { ...ticket, themes: [...ticket.themes] };
    const prevThemes = state.themes.map((th) => ({
      ...th,
      sampleTicketIds: [...th.sampleTicketIds],
    }));
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const nextTicketThemes = ticket.themes.includes(themeTag)
      ? ticket.themes
      : [...ticket.themes, themeTag];

    const updatedThemes = state.themes.map((th) => {
      if (th.tag !== themeTag) return th;
      return {
        ...th,
        count: th.count + 1,
        sampleTicketIds: th.sampleTicketIds.includes(ticketId)
          ? th.sampleTicketIds
          : [...th.sampleTicketIds, ticketId],
      };
    });

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Flagged product insight theme: ${themeTag}`,
    };

    set({
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          themes: nextTicketThemes,
        },
      },
      themes: updatedThemes,
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Flagged theme: ${themeTag}`, () => {
      set((s) => ({
        tickets: { ...s.tickets, [ticketId]: prevTicket },
        themes: prevThemes,
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  executeAiAction: (ticketId) => {
    const state = get();
    const ticket = state.tickets[ticketId];
    const output = state.agentOutputs[ticketId];
    if (!ticket || !output || !output.aiActionProposal) return;

    const proposal = output.aiActionProposal;
    const actor = ROLE_META[state.role].userName;
    const actorRole = ROLE_META[state.role].label;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const prevConv = [...(state.conversations[ticketId] || [])];

    const newMsg: ThreadMessage = {
      id: `msg-${Date.now()}`,
      author: actor,
      authorRole: actorRole,
      timestamp: formatNow(),
      content: proposal.replyMessage,
      visibility: 'agency',
    };

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor: 'AI Action',
      text: proposal.auditReason,
    };

    const nextThemes =
      proposal.themeTag && !ticket.themes.includes(proposal.themeTag)
        ? [...ticket.themes, proposal.themeTag]
        : ticket.themes;

    let nextOwner = ticket.owner;
    let nextOwnerId = ticket.ownerId;
    let nextRegion = ticket.region;
    let nextSideThread = state.sideThreads[ticketId];

    if (proposal.actionType === 'transfer_eur_preserve_thread') {
      const target =
        state.roster.find((r) => r.id === proposal.targetAgentId) ||
        state.roster.find((r) => r.id === 'AGT-LUCAS');
      if (target) {
        nextOwner = target.name;
        nextOwnerId = target.id;
        nextRegion = target.region;
        if (nextSideThread && !nextSideThread.recipients.includes(target.email)) {
          nextSideThread = {
            ...nextSideThread,
            recipients: [...nextSideThread.recipients, target.email],
          };
        }
      }
    } else if (proposal.actionType === 'escalate_to_em_queue') {
      const em =
        state.roster.find((r) => r.id === proposal.targetAgentId) ||
        state.roster.find((r) => r.role === 'escalation_manager');
      if (em) {
        nextOwner = em.name;
        nextOwnerId = em.id;
      }
    }

    // Clear any existing toasts so the centered tick animation card has full focus
    set({
      toasts: [],
      tickets: {
        ...state.tickets,
        [ticketId]: {
          ...ticket,
          status: 'Resolved',
          owner: nextOwner,
          ownerId: nextOwnerId,
          region: nextRegion,
          themes: nextThemes,
        },
      },
      sideThreads: nextSideThread
        ? {
            ...state.sideThreads,
            [ticketId]: nextSideThread,
          }
        : state.sideThreads,
      agentOutputs: {
        ...state.agentOutputs,
        [ticketId]: {
          ...output,
          assignee: nextOwner,
          assigneeId: nextOwnerId,
          slaData: {
            ...output.slaData,
            slaState: 'Healthy',
            hoursLeft: 'Resolved',
            ownedByEM:
              proposal.actionType === 'escalate_to_em_queue'
                ? true
                : output.slaData.ownedByEM,
          },
        },
      },
      conversations: {
        ...state.conversations,
        [ticketId]: [...prevConv, newMsg],
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });
  },

  addSideRecipient: (ticketId, email) => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    const state = get();
    const sideThread = state.sideThreads[ticketId];
    if (!sideThread || sideThread.recipients.includes(trimmed)) return;

    const prevSideThread = JSON.parse(JSON.stringify(sideThread)) as SideThread;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Added side-thread recipient ${trimmed}`,
    };

    set({
      sideThreads: {
        ...state.sideThreads,
        [ticketId]: {
          ...sideThread,
          recipients: [...sideThread.recipients, trimmed],
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Added ${trimmed}`, () => {
      set((s) => ({
        sideThreads: { ...s.sideThreads, [ticketId]: prevSideThread },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  removeSideRecipient: (ticketId, email) => {
    const state = get();
    const sideThread = state.sideThreads[ticketId];
    if (!sideThread) return;

    const prevSideThread = JSON.parse(JSON.stringify(sideThread)) as SideThread;
    const prevTimeline = [...(state.timelines[ticketId] || [])];
    const actor = ROLE_META[state.role].userName;

    const newEvent: TimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: formatNow(),
      actor,
      text: `Removed side-thread recipient ${email}`,
    };

    set({
      sideThreads: {
        ...state.sideThreads,
        [ticketId]: {
          ...sideThread,
          recipients: sideThread.recipients.filter((r) => r !== email),
        },
      },
      timelines: {
        ...state.timelines,
        [ticketId]: [newEvent, ...prevTimeline],
      },
    });

    get().pushToast(`Removed ${email}`, () => {
      set((s) => ({
        sideThreads: { ...s.sideThreads, [ticketId]: prevSideThread },
        timelines: { ...s.timelines, [ticketId]: prevTimeline },
      }));
    });
  },

  sendMessage: (ticketId, tab, content) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const state = get();
    const actor = ROLE_META[state.role].userName;
    const actorRole = ROLE_META[state.role].label;
    const prevTimeline = [...(state.timelines[ticketId] || [])];

    const newMsg: ThreadMessage = {
      id: `msg-${Date.now()}`,
      author: actor,
      authorRole: actorRole,
      timestamp: formatNow(),
      content: trimmed,
      visibility: tab,
    };

    if (tab === 'supplier') {
      const sideThread = state.sideThreads[ticketId];
      if (!sideThread) return;
      const newEvent: TimelineEvent = {
        id: `tl-${Date.now()}`,
        timestamp: formatNow(),
        actor,
        text: `Sent supplier side-thread message (${sideThread.recipients.length} recipients)`,
      };
      set({
        sideThreads: {
          ...state.sideThreads,
          [ticketId]: {
            ...sideThread,
            messages: [...sideThread.messages, newMsg],
          },
        },
        timelines: {
          ...state.timelines,
          [ticketId]: [newEvent, ...prevTimeline],
        },
      });
      get().pushToast('Supplier message sent');
    } else {
      const conv = state.conversations[ticketId] || [];
      const newEvent: TimelineEvent = {
        id: `tl-${Date.now()}`,
        timestamp: formatNow(),
        actor,
        text: tab === 'internal' ? 'Added internal note' : 'Sent reply to agency',
      };
      set({
        conversations: {
          ...state.conversations,
          [ticketId]: [...conv, newMsg],
        },
        timelines: {
          ...state.timelines,
          [ticketId]: [newEvent, ...prevTimeline],
        },
      });
      get().pushToast(tab === 'internal' ? 'Internal note added' : 'Reply sent');
    }
  },
}));
