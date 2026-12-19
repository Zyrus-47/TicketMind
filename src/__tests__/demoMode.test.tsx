import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../App';
import { useDemoWorkflowStore } from '../store/useDemoWorkflowStore';
import { useLiveStore } from '../store/useLiveStore';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 7 Public Demo Mode & Live Workflow Refresh Recovery', () => {
  beforeEach(() => {
    useLiveStore.getState().resetForTests();
    useDemoWorkflowStore.getState().resetAllDemoCases();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('streams all 5 precomputed Demo Mode agent panels with loading animations and ZERO fetch calls', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Demo Mode MUST NOT invoke fetch!');
    });
    vi.stubGlobal('fetch', fetchMock);

    useLiveStore.setState({ appMode: 'demo' });
    render(<App />);

    // All 5 static cases appear immediately
    expect(screen.getByText(/Demo mode \(static data\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('demo-ticket-card-TBO-78421')).toBeInTheDocument();
    expect(screen.getByTestId('demo-ticket-card-TBO-78428')).toBeInTheDocument();
    expect(screen.getByTestId('demo-ticket-card-TBO-78432')).toBeInTheDocument();
    expect(screen.getByTestId('demo-ticket-card-TBO-78435')).toBeInTheDocument();
    expect(screen.getByTestId('demo-ticket-card-TBO-78442')).toBeInTheDocument();

    // Select TBO-78432 -> starts animated 5-agent loading & streaming sequence
    fireEvent.click(screen.getByTestId('demo-ticket-card-TBO-78432'));

    await waitFor(() => {
      expect(screen.getByTestId('workflow-stream-progress')).toBeInTheDocument();
      expect(screen.getByTestId('agent-loading-context_keeper')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /streaming demo/i })).toBeDisabled();
    });

    // Wait for the full 5-agent demo stream (including parallel Routing + SLA) to finish
    await waitFor(
      () => {
        expect(screen.getByTestId('human-approval-panel')).toBeInTheDocument();
      },
      { timeout: 7000 }
    );

    expect(screen.getByTestId('agent-panel-context_keeper')).toBeInTheDocument();
    expect(screen.getByTestId('agent-panel-intent_classifier')).toBeInTheDocument();
    expect(screen.getByTestId('agent-panel-investigation')).toBeInTheDocument();
    expect(screen.getByTestId('agent-panel-routing_agent')).toBeInTheDocument();
    expect(screen.getByTestId('agent-panel-sla_sentinel')).toBeInTheDocument();

    // Clear Demo Mode labeling + verified vs AI hypothesis distinction
    expect(screen.getAllByText(/Precomputed Static Output/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Verified DB evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/AI root-cause hypothesis/i)).toBeInTheDocument();

    // Clicking "Replay Demo Stream" restarts loading animation, and "Skip" completes it immediately
    fireEvent.click(screen.getByRole('button', { name: /replay demo stream/i }));
    await waitFor(() => {
      expect(screen.getByTestId('workflow-stream-progress')).toBeInTheDocument();
      expect(screen.getByTestId('agent-loading-context_keeper')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /skip/i }));
    await waitFor(() => {
      expect(screen.getByTestId('human-approval-panel')).toBeInTheDocument();
    });

    // Strictly ZERO network calls
    expect(fetchMock).not.toHaveBeenCalled();
  }, 10000);

  it('simulates routing approval locally, preserves locked supplier recipient, resets cleanly, and makes ZERO fetch calls', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Demo Mode MUST NOT invoke fetch!');
    });
    vi.stubGlobal('fetch', fetchMock);

    useLiveStore.setState({ appMode: 'demo' });
    useDemoWorkflowStore.getState().selectDemoTicket('TBO-78432', { skipAutoStream: true });
    render(<App />);

    expect(screen.getByTestId('demo-ticket-owner')).toHaveTextContent(/Omar Al-Farsi/i);
    expect(screen.getByText('reservations@fourseasons-milan.it')).toBeInTheDocument();

    // Click "Simulate Approve (Demo)"
    fireEvent.click(screen.getByRole('button', { name: /simulate approve \(demo\)/i }));

    await waitFor(() => {
      expect(screen.getByTestId('applied-actions-banner')).toBeInTheDocument();
      expect(screen.queryByTestId('human-approval-panel')).not.toBeInTheDocument();
    });

    // Owner updated locally & locked supplier recipient preserved
    expect(screen.getByTestId('demo-ticket-owner')).toHaveTextContent(/Lucas Meyer/i);
    expect(screen.getByText('reservations@fourseasons-milan.it')).toBeInTheDocument();
    expect(screen.getByText(/1 supplier recipient\(s\) preserved/i)).toBeInTheDocument();

    // Reset Demo restores original state
    fireEvent.click(screen.getByRole('button', { name: /reset demo/i }));
    await waitFor(() => {
      expect(screen.getByTestId('demo-ticket-owner')).toHaveTextContent(/Omar Al-Farsi/i);
      expect(screen.getByTestId('human-approval-panel')).toBeInTheDocument();
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('simulates rejection locally on TBO-78435 without changing owner or status and makes ZERO fetch calls', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Demo Mode MUST NOT invoke fetch!');
    });
    vi.stubGlobal('fetch', fetchMock);

    useLiveStore.setState({ appMode: 'demo' });
    useDemoWorkflowStore.getState().selectDemoTicket('TBO-78435', { skipAutoStream: true });
    render(<App />);

    expect(screen.getByTestId('demo-ticket-owner')).toHaveTextContent(/Sara Khan/i);
    fireEvent.click(screen.getByRole('button', { name: /reject \(demo\)/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Simulated rejection recorded \(Demo Mode · local only\)/i)
      ).toBeInTheDocument();
      expect(screen.queryByTestId('human-approval-panel')).not.toBeInTheDocument();
    });

    // Owner and status remained unchanged
    expect(screen.getByTestId('demo-ticket-owner')).toHaveTextContent(/Sara Khan/i);
    expect(useDemoWorkflowStore.getState().cases['TBO-78435'].ticket.status).toBe('Open');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('recovers a persisted awaiting_approval Live AI workflow on ticket reopen / browser refresh without restarting', async () => {
    const threadId = 'wf-TBO-78421-persisted';
    let streamCalled = false;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/workflows/tickets/TBO-78421/stream')) {
        streamCalled = true;
        return jsonResponse({}, 500);
      }
      if (url.endsWith('/api/tickets/TBO-78421')) {
        return jsonResponse(useDemoWorkflowStore.getState().cases['TBO-78421'].ticket);
      }
      if (url.endsWith('/api/bookings/TBOH-88421')) {
        const t = useDemoWorkflowStore.getState().cases['TBO-78421'].ticket;
        return jsonResponse({
          ...t.booking,
          agency: t.agency,
          customer: t.customer,
          tickets: [],
          special_requests: null,
          created_at: t.created_at,
          updated_at: t.updated_at,
        });
      }
      if (url.endsWith('/api/customers/CUST-1001')) {
        const t = useDemoWorkflowStore.getState().cases['TBO-78421'].ticket;
        return jsonResponse({
          ...t.customer,
          agency: t.agency,
          bookings: t.booking ? [t.booking] : [],
          tickets: [],
          created_at: t.created_at,
          updated_at: t.updated_at,
        });
      }
      if (url.endsWith('/api/agents/results/TBO-78421')) {
        return jsonResponse({
          ticket_id: 'TBO-78421',
          context_keeper: null,
          intent_classifier: null,
          investigation: null,
          routing_agent: null,
          sla_sentinel: null,
          available_agents: [],
        });
      }
      if (url.endsWith('/api/workflows/tickets/TBO-78421/latest')) {
        const demoCase = useDemoWorkflowStore.getState().cases['TBO-78421'];
        return jsonResponse({
          thread_id: threadId,
          ticket_id: 'TBO-78421',
          status: 'awaiting_approval',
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
          pending_approvals: demoCase.workflow.pendingApprovals,
          approval_decisions: [],
          consolidated_output: {
            ticket_summary: { id: 'TBO-78421', status: 'Open' },
            customer_and_booking_context: demoCase.workflow.outputs.context_keeper,
            intent_classification: demoCase.workflow.outputs.intent_classifier,
            investigation: demoCase.workflow.outputs.investigation,
            verified_facts: demoCase.workflow.verifiedFacts,
            routing: demoCase.workflow.outputs.routing_agent,
            sla: demoCase.workflow.outputs.sla_sentinel,
            escalation_recommendation: demoCase.workflow.outputs.sla_sentinel?.escalation,
            required_human_approvals: demoCase.workflow.pendingApprovals,
            applied_actions: [],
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
            workflow_status: 'awaiting_approval',
          },
          error_summary: null,
          created_at: '2026-12-19T12:00:00Z',
          updated_at: '2026-12-19T12:01:00Z',
          completed_at: null,
        });
      }
      return jsonResponse(null);
    });
    vi.stubGlobal('fetch', fetchMock);

    // Simulate opening ticket after page reload in Live AI Mode
    await useLiveStore.getState().selectLiveTicket('TBO-78421');

    expect(streamCalled).toBe(false);
    expect(useLiveStore.getState().workflow.threadId).toBe(threadId);
    expect(useLiveStore.getState().workflow.workflowStatus).toBe('awaiting_approval');
    expect(useLiveStore.getState().workflow.pendingApprovals.length).toBeGreaterThan(0);
    expect(useLiveStore.getState().workflow.outputs.routing_agent?.recommended_agent_id).toBe(
      'AGT-SARA'
    );
  });
});
