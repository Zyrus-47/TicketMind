export type RoleId = 'agent' | 'requester' | 'escalation_manager' | 'lead';

export interface RoleProfile {
  id: RoleId;
  label: string;
  shortLabel: string;
  userName: string;
  avatarInitial: string;
  avatarColor: string;
  agencyId?: string;
  agencyName?: string;
  description: string;
}

export type TicketStatus = 'New' | 'Open' | 'Pending' | 'Escalated' | 'Resolved' | 'Closed';

export type Priority = 'P1' | 'P2' | 'P3';

export type Region = 'MENA' | 'APAC' | 'EUR' | 'LATAM';

export type IntentCode =
  | 'refund_delay'
  | 'inventory_sync'
  | 'special_request'
  | 'rate_discrepancy'
  | 'voucher_reissue'
  | 'cancellation_waiver';

export type SlaState = 'On Track' | 'At-Risk' | 'Breached';

export interface Agency {
  id: string;
  name: string;
  region: Region;
  tier: 'Platinum' | 'Gold' | 'Silver';
  accountManager: string;
  country: string;
}

export interface OpsAgentProfile {
  id: string;
  name: string;
  role: 'Ops Agent' | 'Escalation Manager' | 'Ops Lead';
  region: Region;
  currentLoad: number;
  maxLoad: number;
  ranking: number; // 1 = top ranked in region
  shiftWindow: string;
  available: boolean;
  specialties: IntentCode[];
}

export interface ContextKeeperOutput {
  linkedTicketIds: string[];
  matchBasis: 'Same TBOH + Same Intent' | 'Same TBOH' | 'Same Agency + Repeat Intent' | 'No Prior Match';
  summaryCardText: string;
  agencyContacts14d: number;
}

export interface IntentClassifierOutput {
  intent: IntentCode;
  label: string;
  confidence: number;
  method: 'Rule + Fallback Model' | 'High-Freq Travel Rule' | 'Human Override';
  matchedSignals: string[];
  overridden?: boolean;
}

export interface RoutingAgentOutput {
  assignedAgentId: string | null;
  assignedAgentName: string;
  queueName: string;
  region: Region;
  agentLoadText: string;
  agentRankText: string;
  shiftWindow: string;
  auditReason: string;
  overridden?: boolean;
}

export interface SlaSentinelOutput {
  state: SlaState;
  remainingText: string;
  drivingFactor: 'LCD Proximity' | 'Check-in Proximity' | 'Standard Priority SLA' | 'Regional Holiday Calendar';
  effectiveDeadline: string;
  standardDeadline: string;
  formulaExplanation: string;
  elapsedPercent: number;
  regionalCalendarFlag?: string;
}

export interface EscalationAgentOutput {
  isEscalated: boolean;
  recommended: boolean;
  escalationManagerId: string;
  escalationManagerName: string;
  riskScore: number;
  summaryText: string;
  reason: string;
  recommendedAction: string;
  escalatedAt?: string;
  escalatedBy?: string;
}

export interface InsightMinerOutput {
  themes: string[];
  primaryTheme: string;
  suggestedBacklogId: string;
  suggestedBacklogTitle: string;
  insightSummary: string;
}

export interface AgentOutputs {
  contextKeeper: ContextKeeperOutput;
  intentClassifier: IntentClassifierOutput;
  routingAgent: RoutingAgentOutput;
  slaSentinel: SlaSentinelOutput;
  escalationAgent: EscalationAgentOutput;
  insightMiner: InsightMinerOutput;
}

export interface SideConversationRecipient {
  name: string;
  email: string;
  role: 'Supplier' | 'Agency' | 'Current Owner' | 'Original Owner' | 'Finance / Ops';
  lockedOnTransfer?: boolean;
}

export interface SideConversationMessage {
  id: string;
  senderName: string;
  senderRole: string;
  timestamp: string;
  content: string;
}

export interface SideConversation {
  id: string;
  subject: string;
  partnerType: 'Supplier' | 'Agency';
  partnerName: string;
  recipients: SideConversationRecipient[];
  guardStatus: 'Verified Explicit List' | 'Preserved Across Transfer';
  guardAuditNote: string;
  transferCount: number;
  messages: SideConversationMessage[];
}

export interface TicketMessage {
  id: string;
  authorName: string;
  authorRole: 'Agency Requester' | 'Ops Agent' | 'Escalation Manager' | 'System';
  type: 'external' | 'internal';
  timestamp: string;
  content: string;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  actor: string;
  category: 'context' | 'intent' | 'routing' | 'side_convo' | 'sla' | 'escalation' | 'status';
  title: string;
  detail: string;
}

export interface Ticket {
  id: string;
  tboh: string;
  title: string;
  description: string;
  agencyId: string;
  agencyName: string;
  region: Region;
  priority: Priority;
  status: TicketStatus;
  intent: IntentCode;
  intentLabel: string;
  checkInDate: string;
  lcdDate: string;
  createdAt: string;
  ownerId: string | null;
  ownerName: string;
  hotelOrSupplier: string;
  bookingAmountUsd: number;
  agentOutputs: AgentOutputs;
  sideConversations: SideConversation[];
  messages: TicketMessage[];
  timeline: TimelineEvent[];
}

export interface ThemeAggregate {
  tag: string;
  label: string;
  intent: IntentCode;
  weeklyCount: number;
  trendText: string;
  severity: 'Critical' | 'High' | 'Medium';
  backlogId: string;
  backlogTitle: string;
  backlogStatus: 'In Sprint' | 'Triaged' | 'Proposed';
  rootCauseSummary: string;
  sampleTicketIds: string[];
}
