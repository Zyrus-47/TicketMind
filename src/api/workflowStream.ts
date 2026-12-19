/**
 * Incremental Server-Sent Events (SSE) client for POST /api/workflows/tickets/{ticket_id}/stream.
 * Parses genuine backend LangGraph stream frames without simulated timers.
 */

import { ApiError, getApiBaseUrl } from './client';
import { ApiRunWorkflowRequest, WorkflowSseEvent } from './types';

export interface StreamWorkflowCallbacks {
  onThreadId?: (threadId: string) => void;
  onEvent: (event: WorkflowSseEvent) => void;
  onDisconnect?: (threadId: string | null, reason: string) => void;
  onComplete?: () => void;
}

export function parseSseBlock(rawBlock: string): WorkflowSseEvent | null {
  const trimmed = rawBlock.trim();
  if (!trimmed || trimmed.startsWith(':')) {
    return null;
  }

  let eventName = '';
  const dataLines: string[] = [];

  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return null;
  try {
    const parsed = JSON.parse(dataLines.join('\n')) as WorkflowSseEvent;
    if (!parsed.event && eventName) {
      parsed.event = eventName as WorkflowSseEvent['event'];
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function streamTicketWorkflow(
  ticketId: string,
  requestBody: ApiRunWorkflowRequest,
  callbacks: StreamWorkflowCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const url = `${getApiBaseUrl()}/api/workflows/tickets/${encodeURIComponent(ticketId)}/stream`;
  let activeThreadId: string | null = null;
  let sawTerminalEvent = false;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(requestBody),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Stream cancelled', { isAborted: true });
    }
    throw new ApiError(
      'Unable to connect to the TicketMind SSE stream. Ensure the FastAPI backend is running.',
      { isNetworkError: true }
    );
  }

  if (!response.ok) {
    let detail = `Stream request failed with status ${response.status}`;
    try {
      const json = (await response.json()) as { detail?: string };
      if (json.detail) detail = json.detail;
    } catch {
      // keep default detail
    }
    throw new ApiError(detail, { status: response.status, detail });
  }

  const headerThreadId = response.headers.get('X-Workflow-Thread-Id');
  if (headerThreadId) {
    activeThreadId = headerThreadId;
    callbacks.onThreadId?.(headerThreadId);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new ApiError('Streaming response body is unavailable.', { isNetworkError: true });
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        const evt = parseSseBlock(block);
        if (!evt) continue;
        if (evt.thread_id && !activeThreadId) {
          activeThreadId = evt.thread_id;
          callbacks.onThreadId?.(evt.thread_id);
        }
        if (
          evt.event === 'workflow_completed' ||
          evt.event === 'workflow_failed' ||
          evt.event === 'workflow_interrupted'
        ) {
          sawTerminalEvent = true;
        }
        callbacks.onEvent(evt);
      }
    }

    if (buffer.trim()) {
      const trailing = parseSseBlock(buffer);
      if (trailing) {
        if (
          trailing.event === 'workflow_completed' ||
          trailing.event === 'workflow_failed' ||
          trailing.event === 'workflow_interrupted'
        ) {
          sawTerminalEvent = true;
        }
        callbacks.onEvent(trailing);
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    callbacks.onDisconnect?.(
      activeThreadId,
      err instanceof Error ? err.message : 'SSE connection interrupted'
    );
    return;
  } finally {
    reader.releaseLock();
  }

  if (!sawTerminalEvent && !signal?.aborted) {
    callbacks.onDisconnect?.(
      activeThreadId,
      'SSE stream closed before receiving a terminal workflow event.'
    );
    return;
  }

  callbacks.onComplete?.();
}
