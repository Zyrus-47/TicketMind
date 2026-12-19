/**
 * Typed API contracts matching the TicketMind FastAPI backend Pydantic schemas.
 */

export type AppMode = 'live' | 'demo';

export type ApiTicketStatus = 'Open' | 'In Progress' | 'Pending' | 'Resolved' | 'Escalated';
export type ApiTicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type ApiRegion = 'MENA' | 'APAC' | 'EUR' | 'LATAM';

export interface ApiHealthResponse {
  status: string;
  app_name: string;
  version: string;
  mode: string;
  database: {
    connected: boolean;
    dialect: string;
  };
}

export interface ApiPaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface ApiAgencySummary {
  id: string;
  name: string;
  region: string;
  tier: string;
  country: string;
}

export interface ApiUserSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  region: string;
  ranking: number;
  current_load: number;
  max_load: number;
  availability: string;
}

export interface ApiCustomerSummary {
  id: string;
  agency_id: string;
  full_name: string;
  email: string;
  phone: string;
  vip_tier: string;
  country: string;
}

export interface ApiSupplierSummary {
  id: string;
  name: string;
  supplier_type: string;
  region: string;
  support_email: string;
  finance_email: string | null;
  sla_response_hours: number;
}

export interface ApiPayment {
  id: string;
  booking_id: string;
  payment_type: string;
  status: string;
  amount: string;
  currency: string;
  payment_method: string;
  external_reference: string | null;
  is_duplicate: boolean;
  notes: string | null;
  processed_at: string | null;
  created_at: string;
}

export interface ApiCancellation {
  id: string;
  booking_id: string;
  requested_by_customer_id: string | null;
  status: string;
  reason: string;
  cancellation_penalty: string;
  refund_amount: string;
  supplier_credit_note: string | null;
  refund_settled: boolean;
  requested_at: string;
  approved_at: string | null;
}

export interface ApiBookingSummary {
  id: string;
  property_or_service_name: string;
  booking_type: string;
  status: string;
  total_amount: string;
  currency: string;
  check_in_date: string;
  check_out_date: string;
  last_cancellation_date: string;
  confirmation_code: string | null;
  pnr_synced: boolean;
}

export interface ApiTicketBookingContext extends ApiBookingSummary {
  supplier: ApiSupplierSummary;
  payments: ApiPayment[];
  cancellations: ApiCancellation[];
}

export interface ApiBookingDetailResponse extends ApiBookingSummary {
  special_requests: string | null;
  created_at: string;
  updated_at: string;
  agency: ApiAgencySummary;
  customer: ApiCustomerSummary;
  supplier: ApiSupplierSummary;
  payments: ApiPayment[];
  cancellations: ApiCancellation[];
  tickets: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    intent: string;
    is_historical: boolean;
    created_at: string;
  }>;
}

export interface ApiCustomerDetailResponse extends ApiCustomerSummary {
  created_at: string;
  updated_at: string;
  agency: ApiAgencySummary;
  bookings: ApiBookingSummary[];
  tickets: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    intent: string;
    is_historical: boolean;
    created_at: string;
  }>;
}

export interface ApiMessage {
  id: string;
  ticket_id: string;
  side_thread_id: string | null;
  sender_user_id: string | null;
  sender_customer_id: string | null;
  sender_name: string;
  sender_role: string;
  visibility: 'external' | 'internal' | 'supplier';
  content: string;
  created_at: string;
}

export interface ApiSideThreadRecipient {
  id: number;
  user_id: string | null;
  email: string;
  name: string | null;
  recipient_role: string;
  is_locked: boolean;
  created_at: string;
}

export interface ApiSideThread {
  id: string;
  ticket_id: string;
  supplier_id: string | null;
  supplier: ApiSupplierSummary | null;
  subject: string;
  thread_type: 'supplier' | 'internal';
  status: string;
  preserve_recipients_on_transfer: boolean;
  created_at: string;
  updated_at: string;
  recipients: ApiSideThreadRecipient[];
  messages: ApiMessage[];
}

export interface ApiTimelineEvent {
  id: number;
  actor_user_id: string | null;
  actor_name: string;
  event_type: string;
  summary: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface ApiRoutingDecision {
  id: number;
  assigned_user_id: string | null;
  previous_user_id: string | null;
  decided_by: string;
  queue_name: string;
  region: string;
  priority_evaluated: string;
  agent_load_snapshot: string | null;
  agent_rank_snapshot: number | null;
  routing_score: number | null;
  factors: Array<{ label: string; value: string }>;
  reason: string;
  is_override: boolean;
  created_at: string;
}

export interface ApiLinkedTicket {
  id: string;
  title: string;
  booking_id: string | null;
  status: string;
  priority: string;
  intent: string;
  is_historical: boolean;
  match_reason: string;
  created_at: string;
}

export interface ApiTicketListItem {
  id: string;
  title: string;
  description: string;
  status: ApiTicketStatus;
  priority: ApiTicketPriority;
  intent: string;
  region: ApiRegion;
  is_historical: boolean;
  themes: string[];
  sla_deadline: string | null;
  created_at: string;
  updated_at: string;
  agency: ApiAgencySummary;
  customer: ApiCustomerSummary;
  owner: ApiUserSummary | null;
  booking: ApiBookingSummary | null;
}

export interface ApiPaginatedTicketsResponse {
  items: ApiTicketListItem[];
  pagination: ApiPaginationMeta;
}

export interface ApiTicketDetailResponse {
  id: string;
  parent_ticket_id: string | null;
  title: string;
  description: string;
  status: ApiTicketStatus;
  priority: ApiTicketPriority;
  intent: string;
  region: ApiRegion;
  is_historical: boolean;
  themes: string[];
  sla_deadline: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  agency: ApiAgencySummary;
  customer: ApiCustomerSummary;
  owner: ApiUserSummary | null;
  booking: ApiTicketBookingContext | null;
  related_tickets: ApiLinkedTicket[];
  messages: ApiMessage[];
  side_threads: ApiSideThread[];
  timeline_events: ApiTimelineEvent[];
  routing_decisions: ApiRoutingDecision[];
}

// --- Agent Outputs ---

export interface ApiContextKeeperOutput {
  ticket_id: string;
  customer_summary: string;
  booking_summary: string;
  related_ticket_ids: string[];
  previous_issue_summary: string;
  repeat_contact: boolean;
  important_context: string[];
  missing_information: string[];
}

export interface ApiExtractedEntities {
  booking_id: string | null;
  customer_id: string | null;
  payment_reference: string | null;
  supplier_name: string | null;
  travel_dates: string[];
}

export interface ApiIntentClassificationOutput {
  ticket_id: string;
  intent: string;
  confidence: number;
  priority: ApiTicketPriority;
  extracted_entities: ApiExtractedEntities;
  reasoning_summary: string;
  requires_human_review: boolean;
}

export interface ApiInvestigationEvidence {
  record_type: string;
  record_id: string;
  field: string;
  observed_value: string;
  source_table: string;
}

export interface ApiInvestigationFinding {
  area: 'booking' | 'payment' | 'cancellation' | 'supplier';
  status: 'verified' | 'pending' | 'discrepancy' | 'unavailable';
  finding: string;
  evidence_ids: string[];
  confidence: number;
}

export interface ApiInvestigationOutput {
  ticket_id: string;
  investigation_status: 'completed' | 'needs_review' | 'incomplete_data';
  issue_summary: string;
  findings: ApiInvestigationFinding[];
  root_cause_hypothesis: string;
  evidence: ApiInvestigationEvidence[];
  missing_information: string[];
  recommended_next_steps: string[];
  requires_human_review: boolean;
}

export interface ApiScoringFactors {
  region_score: number;
  region_weighted: number;
  priority_score: number;
  priority_weighted: number;
  availability_score: number;
  availability_weighted: number;
  rank_score: number;
  rank_weighted: number;
  region_matched: boolean;
  skill_matched: boolean;
  matched_skills: string[];
}

export interface ApiCandidateAgentScore {
  agent_id: string;
  agent_name: string;
  region: string;
  availability: string;
  current_load: number;
  max_load: number;
  ranking: number;
  last_assigned_at: string | null;
  routing_score: number;
  factors: ApiScoringFactors;
}

export interface ApiExcludedAgent {
  agent_id: string;
  agent_name: string;
  region: string;
  reasons: string[];
}

export interface ApiRoutingOutput {
  ticket_id: string;
  recommended_agent_id: string | null;
  recommended_agent_name: string | null;
  recommended_queue: string;
  routing_score: number;
  reasoning: string;
  candidate_agents: ApiCandidateAgentScore[];
  excluded_agents: ApiExcludedAgent[];
  requires_human_review: boolean;
}

export interface ApiEscalationRecommendation {
  recommended: boolean;
  escalation_level: 'none' | 'tier_1_lead' | 'tier_2_em' | 'executive_bridge';
  recommended_queue: string;
  reasons: string[];
  suggested_next_action: string;
  requires_human_approval: boolean;
}

export interface ApiSlaOutput {
  ticket_id: string;
  sla_status: 'on_track' | 'at_risk' | 'breached';
  base_deadline: string;
  travel_deadline: string | null;
  final_deadline: string;
  hours_remaining: number;
  deadline_source: 'base_sla' | 'check_in' | 'LCD';
  elapsed_percentage: number;
  escalation_recommended: boolean;
  reason: string;
  escalation: ApiEscalationRecommendation;
  missing_information: string[];
  requires_human_review: boolean;
}

export interface ApiAgentRunMetadata {
  result_id: number;
  ticket_id: string;
  agent_name: string;
  model_name: string;
  status: string;
  manual_override: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string;
}

export interface ApiStoredAgentEnvelope<T> {
  metadata: ApiAgentRunMetadata;
  output: T | null;
}

export interface ApiAgentResultsResponse {
  ticket_id: string;
  context_keeper: ApiStoredAgentEnvelope<ApiContextKeeperOutput> | null;
  intent_classifier: ApiStoredAgentEnvelope<ApiIntentClassificationOutput> | null;
  investigation: ApiStoredAgentEnvelope<ApiInvestigationOutput> | null;
  routing_agent: ApiStoredAgentEnvelope<ApiRoutingOutput> | null;
  sla_sentinel: ApiStoredAgentEnvelope<ApiSlaOutput> | null;
  available_agents: string[];
}

// --- Workflow Orchestration & SSE ---

export type ApiWorkflowStatus =
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'partial_failure'
  | 'failed'
  | 'rejected';

export interface ApiApprovalItem {
  action_type: 'apply_routing' | 'apply_escalation' | 'external_communication';
  title: string;
  reason: string;
  target_agent_id: string | null;
  target_agent_name: string | null;
  recommended_queue: string | null;
  escalation_level: string | null;
  requires_human_approval: boolean;
}

export interface ApiNodeErrorRecord {
  node: string;
  error_type: string;
  message: string;
  retryable: boolean;
  attempts: number;
}

export interface ApiAppliedActionRecord {
  action_type: string;
  status: string;
  details: Record<string, unknown>;
}

export interface ApiVerifiedFactsSection {
  ticket_id: string;
  booking_id: string | null;
  ticket_status: string | null;
  ticket_priority: string | null;
  current_owner_id: string | null;
  verified_evidence: ApiInvestigationEvidence[];
  unresolved_discrepancies: string[];
  missing_information: string[];
}

export interface ApiConsolidatedWorkflowOutput {
  ticket_summary: Record<string, unknown> | null;
  customer_and_booking_context: ApiContextKeeperOutput | null;
  intent_classification: ApiIntentClassificationOutput | null;
  investigation: ApiInvestigationOutput | null;
  verified_facts: ApiVerifiedFactsSection;
  routing: ApiRoutingOutput | null;
  sla: ApiSlaOutput | null;
  escalation_recommendation: ApiEscalationRecommendation | null;
  required_human_approvals: ApiApprovalItem[];
  applied_actions: ApiAppliedActionRecord[];
  completed_nodes: string[];
  failed_nodes: string[];
  errors: ApiNodeErrorRecord[];
  retry_counts: Record<string, number>;
  workflow_status: ApiWorkflowStatus;
}

export interface ApiWorkflowStatusResponse {
  thread_id: string;
  ticket_id: string;
  status: ApiWorkflowStatus;
  duplicate_reused: boolean;
  completed_nodes: string[];
  failed_nodes: string[];
  pending_approvals: ApiApprovalItem[];
  approval_decisions: Array<Record<string, unknown>>;
  consolidated_output: ApiConsolidatedWorkflowOutput | null;
  error_summary: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface ApiRunWorkflowRequest {
  idempotency_key?: string;
  force_new?: boolean;
  include_internal_context?: boolean;
  include_supplier_messages?: boolean;
  reuse_existing_results?: boolean;
}

export interface ApiResumeWorkflowRequest {
  decision: 'approve' | 'reject';
  operator_name: string;
  reason: string;
  apply_routing?: boolean;
  apply_escalation?: boolean;
  override_agent_id?: string | null;
  escalation_target_user_id?: string | null;
}

export type WorkflowSseEventType =
  | 'workflow_started'
  | 'node_started'
  | 'node_completed'
  | 'agent_output'
  | 'node_failed'
  | 'retry_started'
  | 'approval_required'
  | 'workflow_completed'
  | 'workflow_failed'
  | 'workflow_interrupted';

export interface WorkflowSseEvent {
  event: WorkflowSseEventType;
  thread_id: string;
  ticket_id: string;
  node: string | null;
  timestamp: string;
  status: string | null;
  data: Record<string, unknown>;
}

export type LiveAgentKey =
  | 'context_keeper'
  | 'intent_classifier'
  | 'investigation'
  | 'routing_agent'
  | 'sla_sentinel';

export type LiveNodeStatus =
  | 'idle'
  | 'pending'
  | 'running'
  | 'completed'
  | 'skipped'
  | 'failed';
