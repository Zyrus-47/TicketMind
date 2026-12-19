export type Priority = 'P1' | 'P2' | 'P3' | 'P4';

export type TicketStatus =
  | 'New'
  | 'Open'
  | 'Pending'
  | 'Escalated'
  | 'Resolved'
  | 'Closed';

export type RoleId = 'agent' | 'escalation_manager' | 'lead' | 'requester';

export type Region = 'MENA' | 'APAC' | 'EUR' | 'LATAM';

export type IntentId =
  | 'refund_delay'
  | 'inventory_sync'
  | 'special_request'
  | 'cancellation_waiver'
  | 'rate_discrepancy';

export type SlaState = 'Healthy' | 'At risk' | 'Breached';

export type PaneRunStatus = 'idle' | 'running' | 'done';

export interface ProblemDemoMeta {
  problemNumber: number;
  badge: string;
  traditionalFailure: string;
  ticketMindResolution: string;
  demoActionHint: string;
  focusArea: 'context' | 'routing' | 'side_thread' | 'sla';
}

export interface Ticket {
  id: string;
  journeyLabel: string;
  problemMeta: ProblemDemoMeta;
  title: string;
  description: string;
  agency: string;
  agencyId: string;
  tboh: string;
  priority: Priority;
  status: TicketStatus;
  region: Region;
  intent: IntentId;
  checkInDate: string;
  lcd: string;
  owner: string;
  ownerId: string | null;
  createdAt: string;
  themes: string[];
}

export interface LinkedTicket {
  id: string;
  title: string;
  tboh: string;
  agency: string;
  intent: IntentId;
  status: TicketStatus;
  createdAt: string;
  matchReason: string;
}

export interface ThreadMessage {
  id: string;
  author: string;
  authorRole: string;
  timestamp: string;
  content: string;
  visibility: 'agency' | 'internal' | 'supplier';
}

export interface SideThread {
  id: string;
  ticketId: string;
  supplierName: string;
  recipients: string[];
  type: 'internal' | 'external';
  messages: ThreadMessage[];
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  actor: string;
  text: string;
}

export interface RoutingStep {
  label: string;
  value: string;
}

export interface SlaData {
  checkInIn: string;
  lcdIn: string;
  standardSlaComparison?: string;
  slaState: SlaState;
  hoursLeft: string;
  percentUsed: number;
  ownedByEM?: boolean;
}

export interface AiActionProposal {
  title: string;
  summary: string;
  actionType:
    | 'resolve_with_wallet_confirmation'
    | 'lock_routing_and_resync_pnr'
    | 'transfer_eur_preserve_thread'
    | 'escalate_to_em_queue';
  targetAgentId?: string;
  replyMessage: string;
  themeTag?: string;
  auditReason: string;
}

export interface AgentOutput {
  contextSummary: string;
  linkedTicketIds: string[];
  routingSteps: RoutingStep[];
  assignee: string;
  assigneeId: string | null;
  routingReason: string;
  slaData: SlaData;
  aiActionProposal: AiActionProposal;
}

export interface AgentRosterMember {
  id: string;
  name: string;
  email: string;
  role: 'agent' | 'escalation_manager';
  region: Region;
  ranking: number;
  load: number;
  maxLoad: number;
  availability: 'Available' | 'Busy' | 'Offline';
}

export interface AgencyRecord {
  id: string;
  name: string;
  region: Region;
  tier: 'Platinum' | 'Gold' | 'Silver';
}

export interface EMQueueItem {
  id: string;
  title: string;
  agency: string;
  tboh: string;
  checkInIn: string;
  escalatedBy: string;
  reason: string;
  owner: string;
}

export interface ThemeInsight {
  id: string;
  tag: string;
  label: string;
  count: number;
  backlogRef: string;
  sampleTicketIds: string[];
}

export interface ToastItem {
  id: string;
  text: string;
  undoLabel?: string;
  onUndo?: () => void;
}
