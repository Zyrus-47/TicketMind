/**
 * Isolated Zustand store for TicketMind Live AI Mode (FastAPI + PostgreSQL + LangGraph SSE).
 * Completely separated from useOpsStore (Demo Mode) so Demo Mode never calls the backend.
 */

import { create } from 'zustand';
import { ApiError, ListTicketsParams, ticketMindApi } from '../api/client';
import {
  ApiAgentResultsResponse,
  ApiAppliedActionRecord,
  ApiApprovalItem,
  ApiBookingDetailResponse,
  ApiConsolidatedWorkflowOutput,
  ApiContextKeeperOutput,
  ApiCustomerDetailResponse,
  ApiHealthResponse,
  ApiIntentClassificationOutput,
  ApiInvestigationOutput,
  ApiNodeErrorRecord,
  ApiPaginationMeta,
  ApiRegion,
  ApiResumeWorkflowRequest,
  ApiRoutingOutput,
  ApiRunWorkflowRequest,
  ApiSlaOutput,
  ApiTicketDetailResponse,
  ApiTicketListItem,
  ApiTicketPriority,
  ApiTicketStatus,
  ApiVerifiedFactsSection,
  ApiWorkflowStatus,
  ApiWorkflowStatusResponse,
  AppMode,
  LiveAgentKey,
  LiveNodeStatus,
  WorkflowSseEvent,
} from '../api/types';
import { streamTicketWorkflow } from '../api/workflowStream';
import { useOpsStore } from './useOpsStore';

export const LIVE_AGENT_KEYS: readonly LiveAgentKey[] = [
  'context_keeper',
  'intent_classifier',
  'investigation',
  'routing_agent',
  'sla_sentinel',
] as const;

export interface LiveAgentOutputsMap {
  context_keeper: ApiContextKeeperOutput | null;
  intent_classifier: ApiIntentClassificationOutput | null;
  investigation: ApiInvestigationOutput | null;
  routing_agent: ApiRoutingOutput | null;
  sla_sentinel: ApiSlaOutput | null;
}

export interface LiveWorkflowState {
  threadId: string | null;
  workflowStatus: ApiWorkflowStatus | 'idle';
  duplicateReused: boolean;
  nodeStatuses: Record<LiveAgentKey, LiveNodeStatus>;
  outputs: LiveAgentOutputsMap;
  verifiedFacts: ApiVerifiedFactsSection | null;
  pendingApprovals: ApiApprovalItem[];
  approvalDecisions: Array<Record<string, unknown>>;
  appliedActions: ApiAppliedActionRecord[];
  errors: ApiNodeErrorRecord[];
  retryCounts: Record<string, number>;
  consolidatedOutput: ApiConsolidatedWorkflowOutput | null;
  errorSummary: string | null;
  isStreaming: boolean;
  sseDisconnected: boolean;
  disconnectMessage: string | null;
  workflowNotice: string | null;
  workflowError: string | null;
  isResuming: boolean;
}

export interface LiveTicketFilters {
  page: number;
  pageSize: number;
  status: ApiTicketStatus | '';
  priority: ApiTicketPriority | '';
  region: ApiRegion | '';
  includeHistorical: boolean;
}

export function createEmptyNodeStatuses(
  initial: LiveNodeStatus = 'idle'
): Record<LiveAgentKey, LiveNodeStatus> {
  return {
    context_keeper: initial,
    intent_classifier: initial,
    investigation: initial,
    routing_agent: initial,
    sla_sentinel: initial,
  };
}

export function createEmptyWorkflowState(): LiveWorkflowState {
  return {
    threadId: null,
    workflowStatus: 'idle',
    duplicateReused: false,
    nodeStatuses: createEmptyNodeStatuses('idle'),
    outputs: {
      context_keeper: null,
      intent_classifier: null,
      investigation: null,
      routing_agent: null,
      sla_sentinel: null,
    },
    verifiedFacts: null,
    pendingApprovals: [],
    approvalDecisions: [],
    appliedActions: [],
    errors: [],
    retryCounts: {},
    consolidatedOutput: null,
    errorSummary: null,
    isStreaming: false,
    sseDisconnected: false,
    disconnectMessage: null,
    workflowNotice: null,
    workflowError: null,
    isResuming: false,
  };
}

function isLiveAgentKey(node: string | null | undefined): node is LiveAgentKey {
  return Boolean(node && (LIVE_AGENT_KEYS as readonly string[]).includes(node));
}

function hydrateWorkflowFromResponse(
  wf: ApiWorkflowStatusResponse,
  prev: LiveWorkflowState
): LiveWorkflowState {
  const completed = new Set(wf.completed_nodes || []);
  const failed = new Set(wf.failed_nodes || []);
  const isTerminal = wf.status !== 'running';

  const nodeStatuses = createEmptyNodeStatuses('idle');
  for (const key of LIVE_AGENT_KEYS) {
    if (completed.has(key)) {
      nodeStatuses[key] = 'completed';
    } else if (failed.has(key)) {
      nodeStatuses[key] = 'failed';
    } else if (isTerminal) {
      nodeStatuses[key] = 'skipped';
    } else {
      nodeStatuses[key] = prev.nodeStatuses[key] === 'running' ? 'running' : 'pending';
    }
  }

  const co = wf.consolidated_output;
  return {
    ...prev,
    threadId: wf.thread_id,
    workflowStatus: wf.status,
    duplicateReused: wf.duplicate_reused,
    nodeStatuses,
    outputs: {
      context_keeper: co?.customer_and_booking_context ?? prev.outputs.context_keeper,
      intent_classifier: co?.intent_classification ?? prev.outputs.intent_classifier,
      investigation: co?.investigation ?? prev.outputs.investigation,
      routing_agent: co?.routing ?? prev.outputs.routing_agent,
      sla_sentinel: co?.sla ?? prev.outputs.sla_sentinel,
    },
    verifiedFacts: co?.verified_facts ?? prev.verifiedFacts,
    pendingApprovals: wf.pending_approvals || [],
    approvalDecisions: wf.approval_decisions || [],
    appliedActions: co?.applied_actions || prev.appliedActions,
    errors: co?.errors || prev.errors,
    retryCounts: co?.retry_counts || prev.retryCounts,
    consolidatedOutput: co ?? prev.consolidatedOutput,
    errorSummary: wf.error_summary,
    isStreaming: false,
    sseDisconnected: false,
    disconnectMessage: null,
    workflowError: null,
  };
}

function hydrateFromStoredAgentResults(
  results: ApiAgentResultsResponse,
  prev: LiveWorkflowState
): LiveWorkflowState {
  const nodeStatuses = { ...prev.nodeStatuses };
  const outputs = { ...prev.outputs };

  const applyEnv = <K extends LiveAgentKey>(
    key: K,
    env: { metadata: { status: string }; output: LiveAgentOutputsMap[K] } | null
  ) => {
    if (!env) return;
    if (env.metadata.status === 'completed' && env.output) {
      outputs[key] = env.output;
      if (nodeStatuses[key] === 'idle') nodeStatuses[key] = 'completed';
    } else if (env.metadata.status === 'failed' && nodeStatuses[key] === 'idle') {
      nodeStatuses[key] = 'failed';
    }
  };

  applyEnv('context_keeper', results.context_keeper);
  applyEnv('intent_classifier', results.intent_classifier);
  applyEnv('investigation', results.investigation);
  applyEnv('routing_agent', results.routing_agent);
  applyEnv('sla_sentinel', results.sla_sentinel);

  return {
    ...prev,
    nodeStatuses,
    outputs,
  };
}

function applySseEvent(event: WorkflowSseEvent, prev: LiveWorkflowState): LiveWorkflowState {
  const next: LiveWorkflowState = {
    ...prev,
    threadId: event.thread_id || prev.threadId,
    nodeStatuses: { ...prev.nodeStatuses },
    outputs: { ...prev.outputs },
    retryCounts: { ...prev.retryCounts },
    errors: [...prev.errors],
  };

  switch (event.event) {
    case 'workflow_started': {
      const dup = Boolean(event.data.duplicate_reused);
      if (dup && event.data.workflow) {
        const hydrated = hydrateWorkflowFromResponse(
          event.data.workflow as unknown as ApiWorkflowStatusResponse,
          next
        );
        return {
          ...hydrated,
          duplicateReused: true,
          workflowNotice: 'Reused existing workflow execution for this idempotency key.',
        };
      }
      return {
        ...next,
        workflowStatus: 'running',
        duplicateReused: false,
        nodeStatuses: createEmptyNodeStatuses('pending'),
        isStreaming: true,
        sseDisconnected: false,
        disconnectMessage: null,
        workflowError: null,
        workflowNotice: null,
      };
    }

    case 'node_started': {
      if (isLiveAgentKey(event.node)) {
        next.nodeStatuses[event.node] = 'running';
      }
      return next;
    }

    case 'retry_started': {
      if (event.node) {
        const attempt = Number(event.data.attempt || 2);
        next.retryCounts[event.node] = Math.max(1, attempt - 1);
        next.workflowNotice = `Retrying ${event.node.replace('_', ' ')} (attempt ${attempt}) after transient error...`;
      }
      return next;
    }

    case 'node_completed': {
      if (isLiveAgentKey(event.node)) {
        next.nodeStatuses[event.node] = 'completed';
      }
      return next;
    }

    case 'agent_output': {
      const agent = event.data.agent as string | undefined;
      const output = event.data.output;
      if (isLiveAgentKey(agent) && output) {
        next.nodeStatuses[agent] = 'completed';
        if (agent === 'context_keeper') {
          next.outputs.context_keeper = output as ApiContextKeeperOutput;
        } else if (agent === 'intent_classifier') {
          next.outputs.intent_classifier = output as ApiIntentClassificationOutput;
        } else if (agent === 'investigation') {
          next.outputs.investigation = output as ApiInvestigationOutput;
        } else if (agent === 'routing_agent') {
          next.outputs.routing_agent = output as ApiRoutingOutput;
        } else if (agent === 'sla_sentinel') {
          next.outputs.sla_sentinel = output as ApiSlaOutput;
        }
      }
      return next;
    }

    case 'node_failed': {
      if (isLiveAgentKey(event.node)) {
        next.nodeStatuses[event.node] = 'failed';
      }
      const errObj = event.data.error as ApiNodeErrorRecord | undefined;
      if (errObj) {
        next.errors.push(errObj);
      }
      return next;
    }

    case 'approval_required': {
      const pending = (event.data.pending_approvals as ApiApprovalItem[] | undefined) || [];
      const co = (event.data.consolidated_output as ApiConsolidatedWorkflowOutput | undefined) || null;
      return {
        ...next,
        workflowStatus: 'awaiting_approval',
        pendingApprovals: pending,
        consolidatedOutput: co ?? next.consolidatedOutput,
        verifiedFacts: co?.verified_facts ?? next.verifiedFacts,
      };
    }

    case 'workflow_interrupted':
    case 'workflow_completed':
    case 'workflow_failed': {
      const wf = event.data.workflow as ApiWorkflowStatusResponse | undefined;
      if (wf) {
        return hydrateWorkflowFromResponse(wf, next);
      }
      for (const key of LIVE_AGENT_KEYS) {
        if (next.nodeStatuses[key] === 'pending' || next.nodeStatuses[key] === 'running') {
          next.nodeStatuses[key] = 'skipped';
        }
      }
      return {
        ...next,
        workflowStatus:
          event.event === 'workflow_interrupted'
            ? 'awaiting_approval'
            : event.event === 'workflow_failed'
            ? 'failed'
            : ((event.status as ApiWorkflowStatus) || 'completed'),
        isStreaming: false,
        workflowError:
          event.event === 'workflow_failed'
            ? String(event.data.error || 'Workflow execution failed.')
            : null,
      };
    }

    default:
      return next;
  }
}

function getDefaultAppMode(): AppMode {
  const configured =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_DEFAULT_APP_MODE : undefined;
  // Default to Public Demo Mode unless explicitly configured for local Live AI Mode.
  // This ensures static public deployments open directly into zero-backend Demo Mode.
  return configured === 'live' ? 'live' : 'demo';
}

// Module-scoped AbortControllers (kept outside reactive state to avoid re-renders)
let ticketsAbortController: AbortController | null = null;
let detailAbortController: AbortController | null = null;
let streamAbortController: AbortController | null = null;

interface LiveStoreState {
  appMode: AppMode;

  // Backend health
  backendHealth: ApiHealthResponse | null;
  backendUnavailable: boolean;

  // Ticket list & filters
  tickets: ApiTicketListItem[];
  pagination: ApiPaginationMeta | null;
  filters: LiveTicketFilters;
  ticketsLoading: boolean;
  ticketsError: string | null;

  // Selected ticket detail
  selectedLiveTicketId: string | null;
  ticketDetail: ApiTicketDetailResponse | null;
  bookingDetail: ApiBookingDetailResponse | null;
  customerDetail: ApiCustomerDetailResponse | null;
  ticketLoading: boolean;
  ticketError: string | null;

  // Workflow & SSE state
  workflow: LiveWorkflowState;

  // Actions
  setAppMode: (mode: AppMode) => void;
  checkBackendHealth: () => Promise<void>;
  setFilters: (patch: Partial<LiveTicketFilters>) => void;
  loadTickets: () => Promise<void>;
  selectLiveTicket: (ticketId: string | null) => Promise<void>;
  refreshSelectedTicket: () => Promise<void>;
  startLiveWorkflow: (ticketId: string, options?: ApiRunWorkflowRequest) => Promise<void>;
  recoverWorkflowState: (threadId?: string) => Promise<void>;
  resumeLiveWorkflow: (payload: ApiResumeWorkflowRequest) => Promise<void>;
  stopStream: () => void;
  resetForTests: () => void;
}

const DEFAULT_FILTERS: LiveTicketFilters = {
  page: 1,
  pageSize: 10,
  status: '',
  priority: '',
  region: '',
  includeHistorical: false,
};

export const useLiveStore = create<LiveStoreState>((set, get) => ({
  appMode: getDefaultAppMode(),

  backendHealth: null,
  backendUnavailable: false,

  tickets: [],
  pagination: null,
  filters: { ...DEFAULT_FILTERS },
  ticketsLoading: false,
  ticketsError: null,

  selectedLiveTicketId: null,
  ticketDetail: null,
  bookingDetail: null,
  customerDetail: null,
  ticketLoading: false,
  ticketError: null,

  workflow: createEmptyWorkflowState(),

  setAppMode: (mode) => {
    get().stopStream();
    if (mode === 'demo') {
      ticketsAbortController?.abort();
      detailAbortController?.abort();
    }
    set({ appMode: mode });
  },

  stopStream: () => {
    if (streamAbortController) {
      streamAbortController.abort();
      streamAbortController = null;
    }
    set((s) => ({
      workflow: { ...s.workflow, isStreaming: false },
    }));
  },

  checkBackendHealth: async () => {
    if (get().appMode !== 'live') return;
    try {
      const health = await ticketMindApi.checkHealth();
      set({
        backendHealth: health,
        backendUnavailable: !health.database.connected,
      });
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;
      set({
        backendHealth: null,
        backendUnavailable: true,
      });
    }
  },

  setFilters: (patch) => {
    set((s) => ({
      filters: {
        ...s.filters,
        ...patch,
        page: patch.page !== undefined ? patch.page : 1,
      },
    }));
  },

  loadTickets: async () => {
    if (get().appMode !== 'live') return;

    ticketsAbortController?.abort();
    ticketsAbortController = new AbortController();
    const signal = ticketsAbortController.signal;

    const { filters } = get();
    const params: ListTicketsParams = {
      page: filters.page,
      page_size: filters.pageSize,
      status: filters.status || undefined,
      priority: filters.priority || undefined,
      region: filters.region || undefined,
      include_historical: filters.includeHistorical,
    };

    set({ ticketsLoading: true, ticketsError: null });
    try {
      const res = await ticketMindApi.listTickets(params, signal);
      set({
        tickets: res.items,
        pagination: res.pagination,
        ticketsLoading: false,
        ticketsError: null,
        backendUnavailable: false,
      });
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;
      const msg =
        err instanceof ApiError
          ? err.detail
          : 'Failed to load tickets from TicketMind backend.';
      set({
        ticketsLoading: false,
        ticketsError: msg,
        backendUnavailable: err instanceof ApiError ? err.isNetworkError || err.status >= 500 : true,
      });
    }
  },

  selectLiveTicket: async (ticketId) => {
    get().stopStream();
    detailAbortController?.abort();

    if (!ticketId) {
      set({
        selectedLiveTicketId: null,
        ticketDetail: null,
        bookingDetail: null,
        customerDetail: null,
        ticketLoading: false,
        ticketError: null,
        workflow: createEmptyWorkflowState(),
      });
      return;
    }

    detailAbortController = new AbortController();
    const signal = detailAbortController.signal;

    set({
      selectedLiveTicketId: ticketId,
      ticketLoading: true,
      ticketError: null,
      workflow: createEmptyWorkflowState(),
    });

    try {
      const detail = await ticketMindApi.getTicketDetail(ticketId, signal);
      if (signal.aborted) return;

      const [booking, customer, storedResults, latestWf] = await Promise.all([
        detail.booking?.id
          ? ticketMindApi.getBookingDetail(detail.booking.id, signal).catch(() => null)
          : Promise.resolve(null),
        detail.customer?.id
          ? ticketMindApi.getCustomerDetail(detail.customer.id, signal).catch(() => null)
          : Promise.resolve(null),
        ticketMindApi.getAgentResults(ticketId, signal).catch(() => null),
        ticketMindApi.getLatestWorkflowForTicket(ticketId, signal).catch(() => null),
      ]);
      if (signal.aborted) return;

      let wfState = createEmptyWorkflowState();
      if (latestWf) {
        wfState = hydrateWorkflowFromResponse(latestWf, wfState);
      }
      if (storedResults) {
        wfState = hydrateFromStoredAgentResults(storedResults, wfState);
      }

      set({
        ticketDetail: detail,
        bookingDetail: booking,
        customerDetail: customer,
        ticketLoading: false,
        ticketError: null,
        backendUnavailable: false,
        workflow: wfState,
      });
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;
      const msg =
        err instanceof ApiError
          ? err.detail
          : `Failed to load details for ticket ${ticketId}.`;
      set({
        ticketLoading: false,
        ticketError: msg,
        backendUnavailable: err instanceof ApiError ? err.isNetworkError : false,
      });
    }
  },

  refreshSelectedTicket: async () => {
    const ticketId = get().selectedLiveTicketId;
    if (!ticketId || get().appMode !== 'live') return;
    try {
      const detail = await ticketMindApi.getTicketDetail(ticketId);
      const [booking, customer] = await Promise.all([
        detail.booking?.id
          ? ticketMindApi.getBookingDetail(detail.booking.id).catch(() => null)
          : Promise.resolve(null),
        detail.customer?.id
          ? ticketMindApi.getCustomerDetail(detail.customer.id).catch(() => null)
          : Promise.resolve(null),
      ]);
      set({
        ticketDetail: detail,
        bookingDetail: booking,
        customerDetail: customer,
      });
      await get().loadTickets();
    } catch {
      // Keep current ticket detail visible if background refresh fails
    }
  },

  startLiveWorkflow: async (ticketId, options = {}) => {
    if (get().appMode !== 'live') return;
    get().stopStream();

    streamAbortController = new AbortController();
    const signal = streamAbortController.signal;

    set({
      workflow: {
        ...createEmptyWorkflowState(),
        workflowStatus: 'running',
        nodeStatuses: createEmptyNodeStatuses('pending'),
        isStreaming: true,
      },
    });

    try {
      await streamTicketWorkflow(
        ticketId,
        options,
        {
          onThreadId: (threadId) => {
            set((s) => ({
              workflow: { ...s.workflow, threadId },
            }));
          },
          onEvent: (evt) => {
            set((s) => ({
              workflow: applySseEvent(evt, s.workflow),
            }));
          },
          onDisconnect: (threadId, reason) => {
            set((s) => ({
              workflow: {
                ...s.workflow,
                threadId: threadId || s.workflow.threadId,
                isStreaming: false,
                sseDisconnected: true,
                disconnectMessage: reason,
              },
            }));
            const targetThread = threadId || get().workflow.threadId;
            if (targetThread) {
              void get().recoverWorkflowState(targetThread);
            }
          },
          onComplete: () => {
            set((s) => ({
              workflow: { ...s.workflow, isStreaming: false },
            }));
            void get().refreshSelectedTicket();
          },
        },
        signal
      );
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;

      // Handle 409 Conflict (active workflow already exists): recover existing workflow instead of duplicating!
      if (err instanceof ApiError && err.status === 409) {
        try {
          const existing = await ticketMindApi.getLatestWorkflowForTicket(ticketId);
          if (existing) {
            set((s) => ({
              workflow: {
                ...hydrateWorkflowFromResponse(existing, s.workflow),
                workflowNotice:
                  'Recovered existing active workflow awaiting approval instead of launching a duplicate run.',
              },
            }));
            return;
          }
        } catch {
          // Fall through to show original conflict detail
        }
      }

      const msg =
        err instanceof ApiError
          ? err.detail
          : 'Failed to start LangGraph workflow stream.';
      set((s) => ({
        workflow: {
          ...s.workflow,
          isStreaming: false,
          workflowStatus: s.workflow.threadId ? s.workflow.workflowStatus : 'failed',
          workflowError: msg,
        },
        backendUnavailable: err instanceof ApiError ? err.isNetworkError : false,
      }));
    }
  },

  recoverWorkflowState: async (threadIdArg) => {
    const threadId = threadIdArg || get().workflow.threadId;
    if (!threadId || get().appMode !== 'live') return;

    try {
      const recovered = await ticketMindApi.getWorkflowStatus(threadId);
      set((s) => ({
        workflow: {
          ...hydrateWorkflowFromResponse(recovered, s.workflow),
          workflowNotice: `Recovered workflow ${threadId} from backend checkpoint (${recovered.status}).`,
        },
      }));
      await get().refreshSelectedTicket();
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;
      const msg =
        err instanceof ApiError
          ? err.detail
          : 'Unable to recover workflow state from backend.';
      set((s) => ({
        workflow: {
          ...s.workflow,
          sseDisconnected: true,
          workflowError: msg,
        },
      }));
    }
  },

  resumeLiveWorkflow: async (payload) => {
    const threadId = get().workflow.threadId;
    if (!threadId || get().appMode !== 'live') return;

    set((s) => ({
      workflow: { ...s.workflow, isResuming: true, workflowError: null },
    }));

    try {
      const updated = await ticketMindApi.resumeWorkflow(threadId, payload);
      set((s) => ({
        workflow: {
          ...hydrateWorkflowFromResponse(updated, s.workflow),
          isResuming: false,
          workflowNotice:
            payload.decision === 'approve'
              ? 'Approved actions applied and persisted to database.'
              : 'Recommendations rejected and logged to ticket timeline.',
        },
      }));

      useOpsStore
        .getState()
        .pushToast(
          payload.decision === 'approve'
            ? 'Workflow approved and applied'
            : 'Workflow recommendations rejected'
        );

      await get().refreshSelectedTicket();
    } catch (err) {
      if (err instanceof ApiError && err.isAborted) return;
      const msg =
        err instanceof ApiError
          ? err.detail
          : 'Failed to resume workflow with approval decision.';
      set((s) => ({
        workflow: {
          ...s.workflow,
          isResuming: false,
          workflowError: msg,
        },
      }));
    }
  },

  resetForTests: () => {
    ticketsAbortController?.abort();
    detailAbortController?.abort();
    streamAbortController?.abort();
    ticketsAbortController = null;
    detailAbortController = null;
    streamAbortController = null;
    set({
      appMode: 'live',
      backendHealth: null,
      backendUnavailable: false,
      tickets: [],
      pagination: null,
      filters: { ...DEFAULT_FILTERS },
      ticketsLoading: false,
      ticketsError: null,
      selectedLiveTicketId: null,
      ticketDetail: null,
      bookingDetail: null,
      customerDetail: null,
      ticketLoading: false,
      ticketError: null,
      workflow: createEmptyWorkflowState(),
    });
  },
}));
