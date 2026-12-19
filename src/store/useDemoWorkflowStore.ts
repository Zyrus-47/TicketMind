/**
 * Pure client-side Zustand store for Public Demo Mode (5 precomputed agents + simulated streaming & approvals).
 *
 * Guarantees:
 * - ZERO FastAPI requests
 * - ZERO Gemini API calls
 * - ZERO PostgreSQL dependency
 * - Genuine step-by-step client-side streaming & loading animations mirroring the 5-agent LangGraph topology:
 *   Context Keeper -> Intent Classifier -> Investigation -> Routing || SLA Sentinel (parallel) -> Approval Gate
 * - All simulated approve/reject actions mutate only local browser memory and can be reset anytime.
 */

import { create } from 'zustand';
import {
  ApiAppliedActionRecord,
  ApiRegion,
  ApiResumeWorkflowRequest,
  ApiTicketDetailResponse,
  ApiTicketPriority,
  ApiTicketStatus,
} from '../api/types';
import {
  DEMO_AGENTS_BY_ID,
  DemoPrecomputedCase,
  INITIAL_DEMO_CASES,
} from '../data/demoWorkflows';
import { createEmptyNodeStatuses, LiveWorkflowState } from './useLiveStore';
import { useOpsStore } from './useOpsStore';

export interface DemoCaseRuntime {
  scenarioTag: string;
  ticket: ApiTicketDetailResponse;
  workflow: LiveWorkflowState;
  hasStreamed: boolean;
  instantReveal: boolean;
  streamRunId: number;
}

export interface DemoFilters {
  status: ApiTicketStatus | '';
  priority: ApiTicketPriority | '';
  region: ApiRegion | '';
}

// Module-scoped timer tracking for clean cancellation on ticket switch / reset / skip
const activeStreamTimers = new Map<string, ReturnType<typeof setTimeout>[]>();
const streamGenerations = new Map<string, number>();

function cancelDemoStreamTimers(ticketId?: string): void {
  if (ticketId) {
    const timers = activeStreamTimers.get(ticketId);
    if (timers) {
      for (const t of timers) clearTimeout(t);
      activeStreamTimers.delete(ticketId);
    }
    streamGenerations.set(ticketId, (streamGenerations.get(ticketId) || 0) + 1);
    return;
  }

  for (const [id, timers] of activeStreamTimers.entries()) {
    for (const t of timers) clearTimeout(t);
    streamGenerations.set(id, (streamGenerations.get(id) || 0) + 1);
  }
  activeStreamTimers.clear();
}

function getSeedCase(ticketId: string): DemoPrecomputedCase | undefined {
  return INITIAL_DEMO_CASES.find((c) => c.ticket.id === ticketId);
}

function cloneCaseToRuntime(
  seed: DemoPrecomputedCase,
  options: { preloaded?: boolean } = {}
): DemoCaseRuntime {
  const preloaded = options.preloaded ?? true;
  const clonedTicket: ApiTicketDetailResponse = JSON.parse(JSON.stringify(seed.ticket));
  const pendingApprovals = preloaded ? JSON.parse(JSON.stringify(seed.pendingApprovals)) : [];
  const outputs = preloaded
    ? JSON.parse(JSON.stringify(seed.agentOutputs))
    : {
        context_keeper: null,
        intent_classifier: null,
        investigation: null,
        routing_agent: null,
        sla_sentinel: null,
      };
  const verifiedFacts = preloaded ? JSON.parse(JSON.stringify(seed.verifiedFacts)) : null;

  const workflow: LiveWorkflowState = {
    threadId: seed.threadId,
    workflowStatus: !preloaded
      ? 'idle'
      : pendingApprovals.length > 0
      ? 'awaiting_approval'
      : 'completed',
    duplicateReused: false,
    nodeStatuses: preloaded
      ? {
          context_keeper: 'completed',
          intent_classifier: 'completed',
          investigation: 'completed',
          routing_agent: 'completed',
          sla_sentinel: 'completed',
        }
      : createEmptyNodeStatuses('idle'),
    outputs,
    verifiedFacts,
    pendingApprovals,
    approvalDecisions: [],
    appliedActions: [],
    errors: [],
    retryCounts: {},
    consolidatedOutput: null,
    errorSummary: null,
    isStreaming: false,
    sseDisconnected: false,
    disconnectMessage: null,
    workflowNotice: preloaded
      ? 'Demo Mode (Precomputed Static Output) — All 5 agent outputs loaded locally with zero backend or Gemini API calls.'
      : 'Demo Mode (Precomputed Static Output) — Ready to stream 5-agent workflow locally.',
    workflowError: null,
    isResuming: false,
  };

  return {
    scenarioTag: seed.scenarioTag,
    ticket: clonedTicket,
    workflow,
    hasStreamed: false,
    instantReveal: preloaded,
    streamRunId: 0,
  };
}

function buildInitialCaseMap(): Record<string, DemoCaseRuntime> {
  const map: Record<string, DemoCaseRuntime> = {};
  for (const item of INITIAL_DEMO_CASES) {
    map[item.ticket.id] = cloneCaseToRuntime(item, { preloaded: true });
  }
  return map;
}

const DEFAULT_DEMO_FILTERS: DemoFilters = {
  status: '',
  priority: '',
  region: '',
};

interface DemoWorkflowStoreState {
  caseIds: string[];
  cases: Record<string, DemoCaseRuntime>;
  selectedDemoTicketId: string | null;
  filters: DemoFilters;

  selectDemoTicket: (ticketId: string | null, options?: { skipAutoStream?: boolean }) => void;
  setDemoFilters: (patch: Partial<DemoFilters>) => void;
  startDemoStream: (ticketId: string) => void;
  completeDemoStreamImmediately: (ticketId: string) => void;
  applyDemoDecision: (ticketId: string, payload: ApiResumeWorkflowRequest) => void;
  resetDemoCase: (ticketId: string, options?: { replayStream?: boolean }) => void;
  resetAllDemoCases: () => void;
}

export const useDemoWorkflowStore = create<DemoWorkflowStoreState>((set, get) => ({
  caseIds: INITIAL_DEMO_CASES.map((c) => c.ticket.id),
  cases: buildInitialCaseMap(),
  selectedDemoTicketId: null,
  filters: { ...DEFAULT_DEMO_FILTERS },

  selectDemoTicket: (ticketId, options) => {
    cancelDemoStreamTimers();
    set({ selectedDemoTicketId: ticketId });
    if (!ticketId) return;

    const current = get().cases[ticketId];
    if (current && !current.hasStreamed && !options?.skipAutoStream) {
      get().startDemoStream(ticketId);
    }
  },

  setDemoFilters: (patch) => {
    set((s) => ({ filters: { ...s.filters, ...patch } }));
  },

  startDemoStream: (ticketId) => {
    const seed = getSeedCase(ticketId);
    const current = get().cases[ticketId];
    if (!seed || !current) return;

    cancelDemoStreamTimers(ticketId);
    const gen = (streamGenerations.get(ticketId) || 0) + 1;
    streamGenerations.set(ticketId, gen);

    const isStale = () => streamGenerations.get(ticketId) !== gen;

    // Stage 0 (t=0ms): Workflow started -> Context Keeper running, remaining 4 pending
    set((s) => {
      const target = s.cases[ticketId];
      if (!target) return s;
      return {
        cases: {
          ...s.cases,
          [ticketId]: {
            ...target,
            hasStreamed: true,
            instantReveal: false,
            streamRunId: target.streamRunId + 1,
            workflow: {
              ...target.workflow,
              workflowStatus: 'running',
              isStreaming: true,
              isResuming: false,
              pendingApprovals: [],
              appliedActions: [],
              verifiedFacts: null,
              nodeStatuses: {
                context_keeper: 'running',
                intent_classifier: 'pending',
                investigation: 'pending',
                routing_agent: 'pending',
                sla_sentinel: 'pending',
              },
              outputs: {
                context_keeper: null,
                intent_classifier: null,
                investigation: null,
                routing_agent: null,
                sla_sentinel: null,
              },
              workflowNotice:
                'Demo Mode (Precomputed Static Output) · Step 1/5 — Streaming Context Keeper (customer, booking & linked ticket history)...',
            },
          },
        },
      };
    });

    const timers: ReturnType<typeof setTimeout>[] = [];

    // Stage 1 (t=520ms): Context Keeper completed -> Intent Classifier running
    timers.push(
      setTimeout(() => {
        if (isStale()) return;
        set((s) => {
          const target = s.cases[ticketId];
          if (!target) return s;
          return {
            cases: {
              ...s.cases,
              [ticketId]: {
                ...target,
                workflow: {
                  ...target.workflow,
                  nodeStatuses: {
                    ...target.workflow.nodeStatuses,
                    context_keeper: 'completed',
                    intent_classifier: 'running',
                  },
                  outputs: {
                    ...target.workflow.outputs,
                    context_keeper: JSON.parse(JSON.stringify(seed.agentOutputs.context_keeper)),
                  },
                  workflowNotice:
                    'Demo Mode (Precomputed Static Output) · Step 2/5 — Streaming Intent Classifier (category, entities & confidence)...',
                },
              },
            },
          };
        });
      }, 1100)
    );

    // Stage 2 (t=2300ms): Intent Classifier completed -> Investigation Agent running
    timers.push(
      setTimeout(() => {
        if (isStale()) return;
        set((s) => {
          const target = s.cases[ticketId];
          if (!target) return s;
          return {
            cases: {
              ...s.cases,
              [ticketId]: {
                ...target,
                workflow: {
                  ...target.workflow,
                  nodeStatuses: {
                    ...target.workflow.nodeStatuses,
                    intent_classifier: 'completed',
                    investigation: 'running',
                  },
                  outputs: {
                    ...target.workflow.outputs,
                    intent_classifier: JSON.parse(
                      JSON.stringify(seed.agentOutputs.intent_classifier)
                    ),
                  },
                  workflowNotice:
                    'Demo Mode (Precomputed Static Output) · Step 3/5 — Streaming Investigation Agent (auditing bookings, payments & supplier threads)...',
                },
              },
            },
          };
        });
      }, 2300)
    );

    // Stage 3 (t=3700ms): Investigation completed -> Routing Agent & SLA Sentinel running IN PARALLEL
    timers.push(
      setTimeout(() => {
        if (isStale()) return;
        set((s) => {
          const target = s.cases[ticketId];
          if (!target) return s;
          return {
            cases: {
              ...s.cases,
              [ticketId]: {
                ...target,
                workflow: {
                  ...target.workflow,
                  nodeStatuses: {
                    ...target.workflow.nodeStatuses,
                    investigation: 'completed',
                    routing_agent: 'running',
                    sla_sentinel: 'running',
                  },
                  outputs: {
                    ...target.workflow.outputs,
                    investigation: JSON.parse(JSON.stringify(seed.agentOutputs.investigation)),
                  },
                  verifiedFacts: JSON.parse(JSON.stringify(seed.verifiedFacts)),
                  workflowNotice:
                    'Demo Mode (Precomputed Static Output) · Step 4/5 — Running Routing Agent (40/25/20/15) & SLA Sentinel (UTC clocks) in parallel...',
                },
              },
            },
          };
        });
      }, 3700)
    );

    // Stage 4 (t=5000ms): Parallel fan-in complete -> Consolidated output + Human Approval Gate
    timers.push(
      setTimeout(() => {
        if (isStale()) return;
        activeStreamTimers.delete(ticketId);
        const pendingApprovals = JSON.parse(JSON.stringify(seed.pendingApprovals));
        set((s) => {
          const target = s.cases[ticketId];
          if (!target) return s;
          return {
            cases: {
              ...s.cases,
              [ticketId]: {
                ...target,
                hasStreamed: true,
                workflow: {
                  ...target.workflow,
                  workflowStatus: pendingApprovals.length > 0 ? 'awaiting_approval' : 'completed',
                  isStreaming: false,
                  nodeStatuses: {
                    context_keeper: 'completed',
                    intent_classifier: 'completed',
                    investigation: 'completed',
                    routing_agent: 'completed',
                    sla_sentinel: 'completed',
                  },
                  outputs: JSON.parse(JSON.stringify(seed.agentOutputs)),
                  verifiedFacts: JSON.parse(JSON.stringify(seed.verifiedFacts)),
                  pendingApprovals,
                  workflowNotice:
                    'Demo Mode (Precomputed Static Output) — All 5 precomputed agent outputs streamed locally with zero backend or Gemini API calls.',
                },
              },
            },
          };
        });
      }, 5000)
    );

    activeStreamTimers.set(ticketId, timers);
  },

  completeDemoStreamImmediately: (ticketId) => {
    const seed = getSeedCase(ticketId);
    const current = get().cases[ticketId];
    if (!seed || !current) return;

    cancelDemoStreamTimers(ticketId);
    const pendingApprovals = JSON.parse(JSON.stringify(seed.pendingApprovals));
    set((s) => {
      const target = s.cases[ticketId];
      if (!target) return s;
      return {
        cases: {
          ...s.cases,
          [ticketId]: {
            ...target,
            hasStreamed: true,
            instantReveal: true,
            workflow: {
              ...target.workflow,
              workflowStatus: pendingApprovals.length > 0 ? 'awaiting_approval' : 'completed',
              isStreaming: false,
              nodeStatuses: {
                context_keeper: 'completed',
                intent_classifier: 'completed',
                investigation: 'completed',
                routing_agent: 'completed',
                sla_sentinel: 'completed',
              },
              outputs: JSON.parse(JSON.stringify(seed.agentOutputs)),
              verifiedFacts: JSON.parse(JSON.stringify(seed.verifiedFacts)),
              pendingApprovals,
              workflowNotice:
                'Demo Mode (Precomputed Static Output) — All 5 agent outputs loaded locally with zero backend or Gemini API calls.',
            },
          },
        },
      };
    });
  },

  applyDemoDecision: (ticketId, payload) => {
    const current = get().cases[ticketId];
    if (!current) return;

    const nowIso = new Date().toISOString();
    const updatedTicket: ApiTicketDetailResponse = JSON.parse(JSON.stringify(current.ticket));
    const appliedActions: ApiAppliedActionRecord[] = [];
    let nextEventId =
      updatedTicket.timeline_events.reduce((max, ev) => Math.max(max, ev.id), 9000) + 1;

    if (payload.decision === 'reject') {
      updatedTicket.updated_at = nowIso;
      updatedTicket.timeline_events.push({
        id: nextEventId++,
        actor_user_id: null,
        actor_name: `${payload.operator_name} (Demo Mode)`,
        event_type: 'workflow_rejected',
        summary: `[Demo Mode · Simulated] Recommendations rejected: ${payload.reason}`,
        details: { simulated: true, decision: 'reject' },
        created_at: nowIso,
      });

      appliedActions.push({
        action_type: 'human_rejection',
        status: 'simulated_rejected',
        details: { operator: payload.operator_name, reason: payload.reason },
      });

      set((s) => ({
        cases: {
          ...s.cases,
          [ticketId]: {
            ...current,
            ticket: updatedTicket,
            workflow: {
              ...current.workflow,
              workflowStatus: 'rejected',
              pendingApprovals: [],
              appliedActions,
              approvalDecisions: [
                ...current.workflow.approvalDecisions,
                {
                  decision: 'reject',
                  operator_name: payload.operator_name,
                  reason: payload.reason,
                  simulated: true,
                },
              ],
              workflowNotice:
                'Demo Mode (Simulated): Recommendations rejected locally. No real database or backend records were modified.',
            },
          },
        },
      }));

      useOpsStore.getState().pushToast('Demo Mode: Simulated rejection recorded locally');
      return;
    }

    // Approve path — simulate routing and/or escalation locally while preserving locked supplier recipients
    const routingOut = current.workflow.outputs.routing_agent;
    const slaOut = current.workflow.outputs.sla_sentinel;

    if (payload.apply_routing && routingOut) {
      const targetId = payload.override_agent_id || routingOut.recommended_agent_id;
      const targetAgent = (targetId && DEMO_AGENTS_BY_ID[targetId]) || {
        id: targetId || 'AGT-OVERRIDE',
        name: routingOut.recommended_agent_name || targetId || 'Selected Agent',
        email: `${(targetId || 'agent').toLowerCase()}@ticketmind.io`,
        role: 'agent',
        region: updatedTicket.region,
        ranking: 1,
        current_load: 1,
        max_load: 5,
        availability: 'Available',
      };

      const prevOwnerName = updatedTicket.owner?.name || 'Unassigned';
      const prevOwnerId = updatedTicket.owner?.id || null;
      updatedTicket.owner = targetAgent;
      if (updatedTicket.status === 'Open' || updatedTicket.status === 'Pending') {
        updatedTicket.status = 'In Progress';
      }

      let preservedLockedCount = 0;
      for (const st of updatedTicket.side_threads) {
        const locked = st.recipients.filter((r) => r.is_locked);
        preservedLockedCount += locked.length;
        const hasTarget = st.recipients.some(
          (r) => r.email.toLowerCase() === targetAgent.email.toLowerCase()
        );
        if (!hasTarget) {
          st.recipients.push({
            id: Date.now() + Math.floor(Math.random() * 1000),
            user_id: targetAgent.id,
            email: targetAgent.email,
            name: targetAgent.name,
            recipient_role: 'Owner',
            is_locked: false,
            created_at: nowIso,
          });
        }
      }

      updatedTicket.routing_decisions.push({
        id: updatedTicket.routing_decisions.length + 1,
        assigned_user_id: targetAgent.id,
        previous_user_id: prevOwnerId,
        decided_by: payload.override_agent_id ? 'human_override_demo' : 'routing_agent_demo',
        queue_name: routingOut.recommended_queue,
        region: updatedTicket.region,
        priority_evaluated: updatedTicket.priority,
        agent_load_snapshot: `${targetAgent.current_load}/${targetAgent.max_load}`,
        agent_rank_snapshot: targetAgent.ranking,
        routing_score: routingOut.routing_score,
        factors: [
          { label: 'Mode', value: 'Demo Mode (Simulated)' },
          { label: 'Queue', value: routingOut.recommended_queue },
        ],
        reason: payload.reason,
        is_override: Boolean(payload.override_agent_id),
        created_at: nowIso,
      });

      updatedTicket.timeline_events.push({
        id: nextEventId++,
        actor_user_id: null,
        actor_name: `${payload.operator_name} (Demo Mode)`,
        event_type: 'ownership_transferred',
        summary: `[Demo Mode · Simulated] Ownership transferred from ${prevOwnerName} to ${targetAgent.name} (${preservedLockedCount} locked supplier recipient(s) preserved).`,
        details: {
          simulated: true,
          target_agent_id: targetAgent.id,
          preserved_supplier_recipients: preservedLockedCount,
        },
        created_at: nowIso,
      });

      appliedActions.push({
        action_type: 'apply_routing',
        status: 'simulated_applied',
        details: {
          assigned_agent_id: targetAgent.id,
          assigned_agent_name: targetAgent.name,
          preserved_supplier_recipients: preservedLockedCount,
        },
      });
    }

    if (payload.apply_escalation && slaOut) {
      const escalationApproval = current.workflow.pendingApprovals.find(
        (a) => a.action_type === 'apply_escalation'
      );
      const emId =
        payload.escalation_target_user_id ||
        escalationApproval?.target_agent_id ||
        (updatedTicket.region === 'APAC' ? 'EM-NADIA' : 'EM-RAJESH');
      const emUser = DEMO_AGENTS_BY_ID[emId] || DEMO_AGENTS_BY_ID['EM-RAJESH'];

      updatedTicket.status = 'Escalated';
      if (!payload.apply_routing) {
        updatedTicket.owner = emUser;
      }

      updatedTicket.timeline_events.push({
        id: nextEventId++,
        actor_user_id: null,
        actor_name: `${payload.operator_name} (Demo Mode)`,
        event_type: 'ticket_escalated',
        summary: `[Demo Mode · Simulated] Escalated (${slaOut.escalation.escalation_level}) to ${emUser.name} in ${slaOut.escalation.recommended_queue}.`,
        details: {
          simulated: true,
          escalation_level: slaOut.escalation.escalation_level,
          escalated_to_user_id: emUser.id,
        },
        created_at: nowIso,
      });

      appliedActions.push({
        action_type: 'apply_escalation',
        status: 'simulated_applied',
        details: {
          escalated_to_user_id: emUser.id,
          escalated_to_user_name: emUser.name,
          escalation_level: slaOut.escalation.escalation_level,
        },
      });
    }

    if (appliedActions.length === 0) {
      appliedActions.push({
        action_type: 'operator_acknowledge',
        status: 'simulated_recorded',
        details: { operator: payload.operator_name },
      });
    }

    updatedTicket.updated_at = nowIso;

    set((s) => ({
      cases: {
        ...s.cases,
        [ticketId]: {
          ...current,
          ticket: updatedTicket,
          workflow: {
            ...current.workflow,
            workflowStatus: 'completed',
            pendingApprovals: [],
            appliedActions,
            approvalDecisions: [
              ...current.workflow.approvalDecisions,
              {
                decision: 'approve',
                operator_name: payload.operator_name,
                reason: payload.reason,
                simulated: true,
              },
            ],
            workflowNotice:
              'Demo Mode (Simulated): Approved actions applied to local browser state only. Click "Reset Demo" to restore initial precomputed state.',
          },
        },
      },
    }));

    useOpsStore.getState().pushToast('Demo Mode: Simulated approval applied locally');
  },

  resetDemoCase: (ticketId, options) => {
    const seed = getSeedCase(ticketId);
    if (!seed) return;
    cancelDemoStreamTimers(ticketId);
    set((s) => ({
      cases: {
        ...s.cases,
        [ticketId]: cloneCaseToRuntime(seed, { preloaded: true }),
      },
    }));
    if (options?.replayStream) {
      get().startDemoStream(ticketId);
    }
    useOpsStore.getState().pushToast(`Demo Mode: Reset ${ticketId} to initial precomputed state`);
  },

  resetAllDemoCases: () => {
    cancelDemoStreamTimers();
    set({
      cases: buildInitialCaseMap(),
      selectedDemoTicketId: null,
      filters: { ...DEFAULT_DEMO_FILTERS },
    });
  },
}));
