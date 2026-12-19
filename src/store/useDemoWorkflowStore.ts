/**
 * Pure client-side Zustand store for Public Demo Mode (5 precomputed agents + simulated approvals).
 *
 * Guarantees:
 * - ZERO FastAPI requests
 * - ZERO Gemini API calls
 * - ZERO PostgreSQL dependency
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
import { LiveWorkflowState } from './useLiveStore';
import { useOpsStore } from './useOpsStore';

export interface DemoCaseRuntime {
  scenarioTag: string;
  ticket: ApiTicketDetailResponse;
  workflow: LiveWorkflowState;
}

export interface DemoFilters {
  status: ApiTicketStatus | '';
  priority: ApiTicketPriority | '';
  region: ApiRegion | '';
}

function cloneCaseToRuntime(seed: DemoPrecomputedCase): DemoCaseRuntime {
  const clonedTicket: ApiTicketDetailResponse = JSON.parse(JSON.stringify(seed.ticket));
  const pendingApprovals = JSON.parse(JSON.stringify(seed.pendingApprovals));
  const outputs = JSON.parse(JSON.stringify(seed.agentOutputs));
  const verifiedFacts = JSON.parse(JSON.stringify(seed.verifiedFacts));

  const workflow: LiveWorkflowState = {
    threadId: seed.threadId,
    workflowStatus: pendingApprovals.length > 0 ? 'awaiting_approval' : 'completed',
    duplicateReused: false,
    nodeStatuses: {
      context_keeper: 'completed',
      intent_classifier: 'completed',
      investigation: 'completed',
      routing_agent: 'completed',
      sla_sentinel: 'completed',
    },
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
    workflowNotice:
      'Demo Mode (Precomputed Static Output) — All 5 agent outputs are preloaded locally with zero backend or Gemini API calls.',
    workflowError: null,
    isResuming: false,
  };

  return {
    scenarioTag: seed.scenarioTag,
    ticket: clonedTicket,
    workflow,
  };
}

function buildInitialCaseMap(): Record<string, DemoCaseRuntime> {
  const map: Record<string, DemoCaseRuntime> = {};
  for (const item of INITIAL_DEMO_CASES) {
    map[item.ticket.id] = cloneCaseToRuntime(item);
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

  selectDemoTicket: (ticketId: string | null) => void;
  setDemoFilters: (patch: Partial<DemoFilters>) => void;
  applyDemoDecision: (ticketId: string, payload: ApiResumeWorkflowRequest) => void;
  resetDemoCase: (ticketId: string) => void;
  resetAllDemoCases: () => void;
}

export const useDemoWorkflowStore = create<DemoWorkflowStoreState>((set, get) => ({
  caseIds: INITIAL_DEMO_CASES.map((c) => c.ticket.id),
  cases: buildInitialCaseMap(),
  selectedDemoTicketId: null,
  filters: { ...DEFAULT_DEMO_FILTERS },

  selectDemoTicket: (ticketId) => {
    set({ selectedDemoTicketId: ticketId });
  },

  setDemoFilters: (patch) => {
    set((s) => ({ filters: { ...s.filters, ...patch } }));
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

  resetDemoCase: (ticketId) => {
    const seed = INITIAL_DEMO_CASES.find((c) => c.ticket.id === ticketId);
    if (!seed) return;
    set((s) => ({
      cases: {
        ...s.cases,
        [ticketId]: cloneCaseToRuntime(seed),
      },
    }));
    useOpsStore.getState().pushToast(`Demo Mode: Reset ${ticketId} to initial precomputed state`);
  },

  resetAllDemoCases: () => {
    set({
      cases: buildInitialCaseMap(),
      selectedDemoTicketId: null,
      filters: { ...DEFAULT_DEMO_FILTERS },
    });
  },
}));
