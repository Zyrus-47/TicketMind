import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../App';
import { useLiveStore } from '../store/useLiveStore';
import { useOpsStore } from '../store/useOpsStore';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sseResponse(
  events: Array<{ event: string; data: Record<string, unknown> }>,
  threadId: string,
  options: { dropAfterFirst?: boolean } = {}
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      events.forEach((item, idx) => {
        if (options.dropAfterFirst && idx > 0) return;
        const frame = `event: ${item.event}\ndata: ${JSON.stringify(item.data)}\n\n`;
        controller.enqueue(encoder.encode(frame));
      });
      if (options.dropAfterFirst) {
        controller.error(new Error('Simulated SSE disconnect'));
      } else {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'X-Workflow-Thread-Id': threadId,
    },
  });
}

const SAMPLE_TICKET_ITEM = {
  id: 'TBO-78432',
  title: 'Hotel reservation issue: connecting suite guarantee at Four Seasons Milan',
  description: 'Needs EUR transfer without breaking supplier side thread.',
  status: 'Open',
  priority: 'Medium',
  intent: 'hotel_issue',
  region: 'EUR',
  is_historical: false,
  themes: ['special request'],
  sla_deadline: null,
  created_at: '2026-12-19T12:00:00Z',
  updated_at: '2026-12-19T12:00:00Z',
  agency: {
    id: 'AGN-103',
    name: 'EuroVista B2B Travel',
    region: 'EUR',
    tier: 'Gold',
    country: 'Germany',
  },
  customer: {
    id: 'CUST-1005',
    agency_id: 'AGN-103',
    full_name: 'Hannah Fischer',
    email: 'hannah@rheinmetall.de',
    phone: '+49-170-8834210',
    vip_tier: 'VIP',
    country: 'Germany',
  },
  owner: {
    id: 'AGT-OMAR',
    name: 'Omar Al-Farsi',
    email: 'omar.alfarsi@ticketmind.io',
    role: 'agent',
    region: 'MENA',
    ranking: 2,
    current_load: 4,
    max_load: 5,
    availability: 'Busy',
  },
  booking: {
    id: 'TBOH-65118',
    property_or_service_name: 'Four Seasons Hotel Milano — Connecting Deluxe Suites',
    booking_type: 'Hotel',
    status: 'Confirmed',
    total_amount: '6900.00',
    currency: 'EUR',
    check_in_date: '2026-12-23T12:00:00Z',
    check_out_date: '2026-12-26T12:00:00Z',
    last_cancellation_date: '2026-12-21T12:00:00Z',
    confirmation_code: 'FSM-65118-MIL',
    pnr_synced: true,
  },
};

const SAMPLE_TICKET_DETAIL = {
  ...SAMPLE_TICKET_ITEM,
  parent_ticket_id: 'TBO-78112',
  resolved_at: null,
  booking: {
    ...SAMPLE_TICKET_ITEM.booking,
    supplier: {
      id: 'SUP-103',
      name: 'Four Seasons Hotel Milano',
      supplier_type: 'Hotel',
      region: 'EUR',
      support_email: 'reservations@fourseasons-milan.it',
      finance_email: 'billing@fourseasons-milan.it',
      sla_response_hours: 4,
    },
    payments: [
      {
        id: 'PAY-1004',
        booking_id: 'TBOH-65118',
        payment_type: 'Charge',
        status: 'Completed',
        amount: '6900.00',
        currency: 'EUR',
        payment_method: 'Bank Wire',
        external_reference: 'SEPA-65118-01',
        is_duplicate: false,
        notes: null,
        processed_at: '2026-12-11T10:00:00Z',
        created_at: '2026-12-11T10:00:00Z',
      },
    ],
    cancellations: [],
  },
  related_tickets: [],
  messages: [
    {
      id: 'MSG-1007',
      ticket_id: 'TBO-78432',
      side_thread_id: null,
      sender_user_id: null,
      sender_customer_id: 'CUST-1005',
      sender_name: 'Hannah Fischer',
      sender_role: 'Agency Requester',
      visibility: 'external',
      content: 'Please confirm connecting Deluxe suites.',
      created_at: '2026-12-19T11:00:00Z',
    },
    {
      id: 'MSG-1008',
      ticket_id: 'TBO-78432',
      side_thread_id: null,
      sender_user_id: 'AGT-OMAR',
      sender_name: 'Omar Al-Farsi',
      sender_role: 'Ops Agent',
      visibility: 'internal',
      content: 'Ready to transfer to Lucas Meyer in EUR.',
      created_at: '2026-12-19T11:15:00Z',
    },
  ],
  side_threads: [
    {
      id: 'ST-78432',
      ticket_id: 'TBO-78432',
      supplier_id: 'SUP-103',
      supplier: null,
      subject: 'Four Seasons Milan VIP Desk',
      thread_type: 'supplier',
      status: 'Open',
      preserve_recipients_on_transfer: true,
      created_at: '2026-12-19T11:05:00Z',
      updated_at: '2026-12-19T11:20:00Z',
      recipients: [
        {
          id: 1,
          user_id: null,
          email: 'reservations@fourseasons-milan.it',
          name: 'Elena Rossi',
          recipient_role: 'Supplier',
          is_locked: true,
          created_at: '2026-12-19T11:05:00Z',
        },
      ],
      messages: [
        {
          id: 'MSG-1010',
          ticket_id: 'TBO-78432',
          side_thread_id: 'ST-78432',
          sender_user_id: null,
          sender_customer_id: null,
          sender_name: 'Elena Rossi',
          sender_role: 'Supplier',
          visibility: 'supplier',
          content: 'Suites 408 and 410 are blocked as connecting.',
          created_at: '2026-12-19T11:20:00Z',
        },
      ],
    },
  ],
  timeline_events: [
    {
      id: 1,
      actor_user_id: 'AGT-OMAR',
      actor_name: 'Omar Al-Farsi',
      event_type: 'side_thread_updated',
      summary: 'Locked supplier recipients on ST-78432.',
      details: null,
      created_at: '2026-12-19T11:05:00Z',
    },
  ],
  routing_decisions: [],
};

const FIVE_AGENT_OUTPUTS = {
  context_keeper: {
    ticket_id: 'TBO-78432',
    customer_summary: 'Hannah Fischer (VIP) at Gold agency EuroVista B2B Travel.',
    booking_summary: 'Confirmed Four Seasons Milan connecting suites TBOH-65118.',
    related_ticket_ids: ['TBO-78112'],
    previous_issue_summary: 'Prior rooming verification ticket TBO-78112.',
    repeat_contact: true,
    important_context: ['Active locked supplier thread ST-78432'],
    missing_information: [],
  },
  intent_classifier: {
    ticket_id: 'TBO-78432',
    intent: 'Hotel Reservation',
    confidence: 0.94,
    priority: 'Medium',
    extracted_entities: {
      booking_id: 'TBOH-65118',
      customer_id: null,
      payment_reference: null,
      supplier_name: 'Four Seasons Hotel Milano',
      travel_dates: [],
    },
    reasoning_summary: 'Connecting suite guarantee request at Four Seasons Milan.',
    requires_human_review: false,
  },
  investigation: {
    ticket_id: 'TBO-78432',
    investigation_status: 'completed',
    issue_summary: 'Booking TBOH-65118 Confirmed; suites 408 & 410 blocked by hotel.',
    findings: [
      {
        area: 'booking',
        status: 'verified',
        finding: 'Booking TBOH-65118 is Confirmed (FSM-65118-MIL).',
        evidence_ids: ['TBOH-65118'],
        confidence: 0.98,
      },
    ],
    root_cause_hypothesis: 'Hypothesis: Ticket opened in MENA triage and needs EUR transfer.',
    evidence: [
      {
        record_type: 'booking',
        record_id: 'TBOH-65118',
        field: 'status',
        observed_value: 'Confirmed',
        source_table: 'bookings',
      },
    ],
    missing_information: [],
    recommended_next_steps: ['Transfer ticket to Lucas Meyer (EUR).'],
    requires_human_review: false,
  },
  routing_agent: {
    ticket_id: 'TBO-78432',
    recommended_agent_id: 'AGT-LUCAS',
    recommended_agent_name: 'Lucas Meyer',
    recommended_queue: 'EUR Hotel Operations Desk',
    routing_score: 0.98,
    reasoning: 'Lucas Meyer matches EUR region and hotel_issue specialty with load 1/5.',
    candidate_agents: [
      {
        agent_id: 'AGT-LUCAS',
        agent_name: 'Lucas Meyer',
        region: 'EUR',
        availability: 'Available',
        current_load: 1,
        max_load: 5,
        ranking: 1,
        last_assigned_at: null,
        routing_score: 0.98,
        factors: {
          region_score: 1.0,
          region_weighted: 0.4,
          priority_score: 1.0,
          priority_weighted: 0.25,
          availability_score: 0.9,
          availability_weighted: 0.18,
          rank_score: 1.0,
          rank_weighted: 0.15,
          region_matched: true,
          skill_matched: true,
          matched_skills: ['hotel_issue'],
        },
      },
    ],
    excluded_agents: [],
    requires_human_review: false,
  },
  sla_sentinel: {
    ticket_id: 'TBO-78432',
    sla_status: 'on_track',
    base_deadline: '2026-12-20T00:00:00Z',
    travel_deadline: '2026-12-21T08:00:00Z',
    final_deadline: '2026-12-20T00:00:00Z',
    hours_remaining: 10.5,
    deadline_source: 'base_sla',
    elapsed_percentage: 12.5,
    escalation_recommended: false,
    reason: 'SLA on track (12.5% elapsed).',
    escalation: {
      recommended: false,
      escalation_level: 'none',
      recommended_queue: 'EUR Standard Operations',
      reasons: [],
      suggested_next_action: 'Continue normal handling.',
      requires_human_approval: true,
    },
    missing_information: [],
    requires_human_review: false,
  },
};

function makeWorkflowSnapshot(
  threadId: string,
  status: 'awaiting_approval' | 'completed' | 'rejected',
  appliedActions: Array<Record<string, unknown>> = []
) {
  const pendingApprovals =
    status === 'awaiting_approval'
      ? [
          {
            action_type: 'apply_routing',
            title: 'Transfer ticket ownership to Lucas Meyer',
            reason: 'Lucas Meyer matches EUR region with load 1/5.',
            target_agent_id: 'AGT-LUCAS',
            target_agent_name: 'Lucas Meyer',
            recommended_queue: 'EUR Hotel Operations Desk',
            escalation_level: null,
            requires_human_approval: true,
          },
        ]
      : [];

  return {
    thread_id: threadId,
    ticket_id: 'TBO-78432',
    status,
    duplicate_reused: false,
    completed_nodes: [
      'load_ticket',
      'context_keeper',
      'intent_classifier',
      'investigation',
      'routing_agent',
      'sla_sentinel',
      'consolidate',
    ],
    failed_nodes: [],
    pending_approvals: pendingApprovals,
    approval_decisions: [],
    consolidated_output: {
      ticket_summary: { id: 'TBO-78432', status: 'Open', owner_id: 'AGT-OMAR' },
      customer_and_booking_context: FIVE_AGENT_OUTPUTS.context_keeper,
      intent_classification: FIVE_AGENT_OUTPUTS.intent_classifier,
      investigation: FIVE_AGENT_OUTPUTS.investigation,
      verified_facts: {
        ticket_id: 'TBO-78432',
        booking_id: 'TBOH-65118',
        ticket_status: 'Open',
        ticket_priority: 'Medium',
        current_owner_id: 'AGT-OMAR',
        verified_evidence: FIVE_AGENT_OUTPUTS.investigation.evidence,
        unresolved_discrepancies: [],
        missing_information: [],
      },
      routing: FIVE_AGENT_OUTPUTS.routing_agent,
      sla: FIVE_AGENT_OUTPUTS.sla_sentinel,
      escalation_recommendation: FIVE_AGENT_OUTPUTS.sla_sentinel.escalation,
      required_human_approvals: pendingApprovals,
      applied_actions: appliedActions,
      completed_nodes: [
        'load_ticket',
        'context_keeper',
        'intent_classifier',
        'investigation',
        'routing_agent',
        'sla_sentinel',
        'consolidate',
      ],
      failed_nodes: [],
      errors: [],
      retry_counts: {},
      workflow_status: status,
    },
    error_summary: null,
    created_at: '2026-12-19T12:00:00Z',
    updated_at: '2026-12-19T12:01:00Z',
    completed_at: status === 'awaiting_approval' ? null : '2026-12-19T12:02:00Z',
  };
}

describe('Phase 6 Live AI Mode Frontend Integration & SSE', () => {
  beforeEach(() => {
    useLiveStore.getState().resetForTests();
    useOpsStore.getState().selectTicket(null);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads real tickets, runs SSE across all 5 agent panels, and approves routing transfer', async () => {
    let ticketTransferred = false;
    const threadId = 'wf-TBO-78432-abc12345';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return jsonResponse({
          status: 'ok',
          app_name: 'TicketMind API',
          version: '0.1.0',
          mode: 'live',
          database: { connected: true, dialect: 'postgresql' },
        });
      }
      if (url.includes('/api/tickets?')) {
        return jsonResponse({
          items: [SAMPLE_TICKET_ITEM],
          pagination: {
            page: 1,
            page_size: 10,
            total: 1,
            total_pages: 1,
            has_next: false,
            has_prev: false,
          },
        });
      }
      if (url.endsWith('/api/tickets/TBO-78432')) {
        return jsonResponse(
          ticketTransferred
            ? {
                ...SAMPLE_TICKET_DETAIL,
                status: 'In Progress',
                owner: { ...SAMPLE_TICKET_DETAIL.owner, id: 'AGT-LUCAS', name: 'Lucas Meyer' },
              }
            : SAMPLE_TICKET_DETAIL
        );
      }
      if (url.includes('/api/bookings/TBOH-65118')) {
        return jsonResponse({
          ...SAMPLE_TICKET_DETAIL.booking,
          agency: SAMPLE_TICKET_DETAIL.agency,
          customer: SAMPLE_TICKET_DETAIL.customer,
          tickets: [],
          special_requests: null,
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-10T00:00:00Z',
        });
      }
      if (url.includes('/api/customers/CUST-1005')) {
        return jsonResponse({
          ...SAMPLE_TICKET_DETAIL.customer,
          agency: SAMPLE_TICKET_DETAIL.agency,
          bookings: [SAMPLE_TICKET_ITEM.booking],
          tickets: [],
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        });
      }
      if (url.endsWith('/api/agents/results/TBO-78432')) {
        return jsonResponse({
          ticket_id: 'TBO-78432',
          context_keeper: null,
          intent_classifier: null,
          investigation: null,
          routing_agent: null,
          sla_sentinel: null,
          available_agents: [],
        });
      }
      if (url.endsWith('/api/workflows/tickets/TBO-78432/latest')) {
        return jsonResponse(null);
      }
      if (url.endsWith('/api/workflows/tickets/TBO-78432/stream')) {
        const paused = makeWorkflowSnapshot(threadId, 'awaiting_approval');
        return sseResponse(
          [
            { event: 'workflow_started', data: { event: 'workflow_started', thread_id: threadId, ticket_id: 'TBO-78432', node: null, timestamp: '2026-12-19T12:00:01Z', status: 'running', data: { duplicate_reused: false } } },
            { event: 'agent_output', data: { event: 'agent_output', thread_id: threadId, ticket_id: 'TBO-78432', node: 'context_keeper', timestamp: '2026-12-19T12:00:02Z', status: 'completed', data: { agent: 'context_keeper', output: FIVE_AGENT_OUTPUTS.context_keeper } } },
            { event: 'agent_output', data: { event: 'agent_output', thread_id: threadId, ticket_id: 'TBO-78432', node: 'intent_classifier', timestamp: '2026-12-19T12:00:03Z', status: 'completed', data: { agent: 'intent_classifier', output: FIVE_AGENT_OUTPUTS.intent_classifier } } },
            { event: 'agent_output', data: { event: 'agent_output', thread_id: threadId, ticket_id: 'TBO-78432', node: 'investigation', timestamp: '2026-12-19T12:00:04Z', status: 'completed', data: { agent: 'investigation', output: FIVE_AGENT_OUTPUTS.investigation } } },
            { event: 'agent_output', data: { event: 'agent_output', thread_id: threadId, ticket_id: 'TBO-78432', node: 'routing_agent', timestamp: '2026-12-19T12:00:05Z', status: 'completed', data: { agent: 'routing_agent', output: FIVE_AGENT_OUTPUTS.routing_agent } } },
            { event: 'agent_output', data: { event: 'agent_output', thread_id: threadId, ticket_id: 'TBO-78432', node: 'sla_sentinel', timestamp: '2026-12-19T12:00:05Z', status: 'completed', data: { agent: 'sla_sentinel', output: FIVE_AGENT_OUTPUTS.sla_sentinel } } },
            { event: 'approval_required', data: { event: 'approval_required', thread_id: threadId, ticket_id: 'TBO-78432', node: 'human_approval_gate', timestamp: '2026-12-19T12:00:06Z', status: 'awaiting_approval', data: { pending_approvals: paused.pending_approvals, consolidated_output: paused.consolidated_output } } },
            { event: 'workflow_interrupted', data: { event: 'workflow_interrupted', thread_id: threadId, ticket_id: 'TBO-78432', node: null, timestamp: '2026-12-19T12:00:06Z', status: 'awaiting_approval', data: { workflow: paused } } },
          ],
          threadId
        );
      }
      if (url.endsWith(`/api/workflows/${threadId}/resume`) && init?.method === 'POST') {
        ticketTransferred = true;
        return jsonResponse(
          makeWorkflowSnapshot(threadId, 'completed', [
            {
              action_type: 'apply_routing',
              status: 'applied',
              details: {
                assigned_agent_name: 'Lucas Meyer',
                preserved_supplier_recipients: 1,
              },
            },
          ])
        );
      }
      return jsonResponse({ detail: `Unexpected URL: ${url}` }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    // 1. Ticket picker loads real ticket from backend
    await waitFor(() => {
      expect(screen.getByText(/connecting suite guarantee at Four Seasons Milan/i)).toBeInTheDocument();
    });

    // 2. Select ticket -> opens LiveWorkspace with all 5 agent panels & no approval panel yet
    fireEvent.click(screen.getByText(/connecting suite guarantee at Four Seasons Milan/i));
    await waitFor(() => {
      expect(screen.getByTestId('agent-panel-context_keeper')).toBeInTheDocument();
      expect(screen.getByTestId('agent-panel-intent_classifier')).toBeInTheDocument();
      expect(screen.getByTestId('agent-panel-investigation')).toBeInTheDocument();
      expect(screen.getByTestId('agent-panel-routing_agent')).toBeInTheDocument();
      expect(screen.getByTestId('agent-panel-sla_sentinel')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('human-approval-panel')).not.toBeInTheDocument();

    // 3. Click "Run AI Workflow" -> streams all 5 agent outputs + pauses at approval panel
    fireEvent.click(screen.getByRole('button', { name: /run ai workflow/i }));

    await waitFor(() => {
      expect(screen.getByTestId('human-approval-panel')).toBeInTheDocument();
    });

    // Verify all 5 panels rendered grounded outputs & separated verified DB evidence from AI hypothesis
    expect(screen.getByText(/Hannah Fischer \(VIP\) at Gold agency/i)).toBeInTheDocument();
    expect(screen.getByText('Hotel Reservation')).toBeInTheDocument();
    expect(screen.getByText(/Verified DB evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/AI root-cause hypothesis/i)).toBeInTheDocument();
    expect(screen.getByText('EUR Hotel Operations Desk')).toBeInTheDocument();
    expect(screen.getByText(/on track · 10.5h/i)).toBeInTheDocument();

    // 4. Click "Approve & resume" -> calls /resume, hides approval panel, refreshes owner to Lucas Meyer
    fireEvent.click(screen.getByRole('button', { name: /approve & resume/i }));
    await waitFor(() => {
      expect(screen.getByTestId('applied-actions-banner')).toBeInTheDocument();
      expect(screen.queryByTestId('human-approval-panel')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/1 supplier recipient\(s\) preserved/i)).toBeInTheDocument();
  });

  it('recovers workflow state via GET /api/workflows/{thread_id} on SSE disconnect without restarting', async () => {
    const threadId = 'wf-TBO-78432-recov99';
    let streamCalls = 0;
    let recoveryCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/workflows/tickets/TBO-78432/stream')) {
        streamCalls += 1;
        return sseResponse(
          [
            {
              event: 'workflow_started',
              data: {
                event: 'workflow_started',
                thread_id: threadId,
                ticket_id: 'TBO-78432',
                node: null,
                timestamp: '2026-12-19T12:00:01Z',
                status: 'running',
                data: { duplicate_reused: false },
              },
            },
            {
              event: 'workflow_completed',
              data: {
                event: 'workflow_completed',
                thread_id: threadId,
                ticket_id: 'TBO-78432',
                node: null,
                timestamp: '2026-12-19T12:00:02Z',
                status: 'completed',
                data: {},
              },
            },
          ],
          threadId,
          { dropAfterFirst: true }
        );
      }
      if (url.endsWith(`/api/workflows/${threadId}`)) {
        recoveryCalls += 1;
        return jsonResponse(makeWorkflowSnapshot(threadId, 'awaiting_approval'));
      }
      if (url.endsWith('/api/tickets/TBO-78432')) return jsonResponse(SAMPLE_TICKET_DETAIL);
      if (url.includes('/api/tickets?')) {
        return jsonResponse({
          items: [SAMPLE_TICKET_ITEM],
          pagination: { page: 1, page_size: 10, total: 1, total_pages: 1, has_next: false, has_prev: false },
        });
      }
      return jsonResponse(null);
    });
    vi.stubGlobal('fetch', fetchMock);

    await useLiveStore.getState().startLiveWorkflow('TBO-78432');

    await waitFor(() => {
      expect(recoveryCalls).toBe(1);
    });
    expect(streamCalls).toBe(1); // MUST NOT restart stream on disconnect
    expect(useLiveStore.getState().workflow.workflowStatus).toBe('awaiting_approval');
    expect(useLiveStore.getState().workflow.threadId).toBe(threadId);
  });

  it('displays backend error state cleanly and keeps Demo Mode 100% isolated with zero fetch calls', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('live-tickets-error')).toBeInTheDocument();
    });

    // Switch to Demo Mode via the error recovery button
    const callsBeforeDemo = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /switch to demo mode/i }));

    await waitFor(() => {
      expect(screen.getByText(/Demo mode \(static data\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Select a case to begin/i)).toBeInTheDocument();
    });

    // Open a static demo case and confirm ZERO new backend fetch calls occurred
    fireEvent.click(screen.getByRole('button', { name: /open first case/i }));
    await waitFor(() => {
      expect(screen.getByText(/Case details & threads/i)).toBeInTheDocument();
    });
    expect(fetchMock.mock.calls.length).toBe(callsBeforeDemo);
  });

  it('supports rejecting workflow recommendations cleanly', async () => {
    const threadId = 'wf-TBO-78432-rej01';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith(`/api/workflows/${threadId}/resume`) && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body));
        expect(parsed.decision).toBe('reject');
        return jsonResponse(
          makeWorkflowSnapshot(threadId, 'rejected', [
            { action_type: 'human_rejection', status: 'rejected', details: {} },
          ])
        );
      }
      if (url.endsWith('/api/tickets/TBO-78432')) return jsonResponse(SAMPLE_TICKET_DETAIL);
      if (url.includes('/api/tickets?')) {
        return jsonResponse({
          items: [SAMPLE_TICKET_ITEM],
          pagination: { page: 1, page_size: 10, total: 1, total_pages: 1, has_next: false, has_prev: false },
        });
      }
      return jsonResponse(null);
    });
    vi.stubGlobal('fetch', fetchMock);

    useLiveStore.setState({
      appMode: 'live',
      selectedLiveTicketId: 'TBO-78432',
      ticketDetail: SAMPLE_TICKET_DETAIL as never,
      workflow: {
        ...useLiveStore.getState().workflow,
        threadId,
        workflowStatus: 'awaiting_approval',
        pendingApprovals: makeWorkflowSnapshot(threadId, 'awaiting_approval').pending_approvals as never,
      },
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('human-approval-panel')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^reject$/i }));
    await waitFor(() => {
      expect(useLiveStore.getState().workflow.workflowStatus).toBe('rejected');
      expect(screen.getByText(/Recommendations rejected and recorded/i)).toBeInTheDocument();
    });
  });
});
