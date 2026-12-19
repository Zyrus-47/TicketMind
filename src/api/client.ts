/**
 * Centralized HTTP API client for TicketMind FastAPI backend.
 * Reads base URL from VITE_API_BASE_URL; never handles or exposes Gemini API keys.
 */

import {
  ApiAgentResultsResponse,
  ApiBookingDetailResponse,
  ApiCustomerDetailResponse,
  ApiHealthResponse,
  ApiPaginatedTicketsResponse,
  ApiResumeWorkflowRequest,
  ApiRunWorkflowRequest,
  ApiTicketDetailResponse,
  ApiTicketPriority,
  ApiTicketStatus,
  ApiRegion,
  ApiWorkflowStatusResponse,
} from './types';

export class ApiError extends Error {
  status: number;
  detail: string;
  isNetworkError: boolean;
  isAborted: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      detail?: string;
      isNetworkError?: boolean;
      isAborted?: boolean;
    } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.detail = options.detail ?? message;
    this.isNetworkError = options.isNetworkError ?? false;
    this.isAborted = options.isAborted ?? false;
  }
}

export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? import.meta.env.VITE_API_BASE_URL
      : 'http://127.0.0.1:8000';
  return configured.replace(/\/+$/, '');
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') return body.detail;
      if (body.detail) return JSON.stringify(body.detail);
    }
    const text = await response.text();
    if (text.trim()) return text.trim();
  } catch {
    // Ignore parse errors on error body
  }
  return `Request failed with status ${response.status}`;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request cancelled', { isAborted: true });
    }
    throw new ApiError(
      'Unable to connect to the TicketMind backend. Ensure the FastAPI server is running.',
      { isNetworkError: true }
    );
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, { status: response.status, detail });
  }

  const text = await response.text();
  if (!text) return null as T;
  return JSON.parse(text) as T;
}

export interface ListTicketsParams {
  page?: number;
  page_size?: number;
  status?: ApiTicketStatus | '';
  priority?: ApiTicketPriority | '';
  region?: ApiRegion | '';
  intent?: string;
  include_historical?: boolean;
}

export const ticketMindApi = {
  checkHealth(signal?: AbortSignal): Promise<ApiHealthResponse> {
    return requestJson<ApiHealthResponse>('/health', { signal });
  },

  listTickets(
    params: ListTicketsParams = {},
    signal?: AbortSignal
  ): Promise<ApiPaginatedTicketsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.page_size) query.set('page_size', String(params.page_size));
    if (params.status) query.set('status', params.status);
    if (params.priority) query.set('priority', params.priority);
    if (params.region) query.set('region', params.region);
    if (params.intent) query.set('intent', params.intent);
    if (params.include_historical !== undefined) {
      query.set('include_historical', String(params.include_historical));
    }
    const qs = query.toString();
    return requestJson<ApiPaginatedTicketsResponse>(
      `/api/tickets${qs ? `?${qs}` : ''}`,
      { signal }
    );
  },

  getTicketDetail(
    ticketId: string,
    signal?: AbortSignal
  ): Promise<ApiTicketDetailResponse> {
    return requestJson<ApiTicketDetailResponse>(
      `/api/tickets/${encodeURIComponent(ticketId)}`,
      { signal }
    );
  },

  getBookingDetail(
    bookingId: string,
    signal?: AbortSignal
  ): Promise<ApiBookingDetailResponse> {
    return requestJson<ApiBookingDetailResponse>(
      `/api/bookings/${encodeURIComponent(bookingId)}`,
      { signal }
    );
  },

  getCustomerDetail(
    customerId: string,
    signal?: AbortSignal
  ): Promise<ApiCustomerDetailResponse> {
    return requestJson<ApiCustomerDetailResponse>(
      `/api/customers/${encodeURIComponent(customerId)}`,
      { signal }
    );
  },

  getAgentResults(
    ticketId: string,
    signal?: AbortSignal
  ): Promise<ApiAgentResultsResponse> {
    return requestJson<ApiAgentResultsResponse>(
      `/api/agents/results/${encodeURIComponent(ticketId)}`,
      { signal }
    );
  },

  runWorkflow(
    ticketId: string,
    body: ApiRunWorkflowRequest = {},
    signal?: AbortSignal
  ): Promise<ApiWorkflowStatusResponse> {
    return requestJson<ApiWorkflowStatusResponse>(
      `/api/workflows/tickets/${encodeURIComponent(ticketId)}/run`,
      { method: 'POST', body, signal }
    );
  },

  getWorkflowStatus(
    threadId: string,
    signal?: AbortSignal
  ): Promise<ApiWorkflowStatusResponse> {
    return requestJson<ApiWorkflowStatusResponse>(
      `/api/workflows/${encodeURIComponent(threadId)}`,
      { signal }
    );
  },

  getLatestWorkflowForTicket(
    ticketId: string,
    signal?: AbortSignal
  ): Promise<ApiWorkflowStatusResponse | null> {
    return requestJson<ApiWorkflowStatusResponse | null>(
      `/api/workflows/tickets/${encodeURIComponent(ticketId)}/latest`,
      { signal }
    );
  },

  resumeWorkflow(
    threadId: string,
    body: ApiResumeWorkflowRequest,
    signal?: AbortSignal
  ): Promise<ApiWorkflowStatusResponse> {
    return requestJson<ApiWorkflowStatusResponse>(
      `/api/workflows/${encodeURIComponent(threadId)}/resume`,
      { method: 'POST', body, signal }
    );
  },
};
