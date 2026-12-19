import {
  AgencyRecord,
  AgentOutput,
  AgentRosterMember,
  EMQueueItem,
  IntentId,
  LinkedTicket,
  RoleId,
  SideThread,
  ThemeInsight,
  ThreadMessage,
  Ticket,
  TimelineEvent,
} from './types';

export const ROLE_META: Record<
  RoleId,
  { id: RoleId; label: string; userName: string; agencyName?: string }
> = {
  agent: {
    id: 'agent',
    label: 'Ops agent',
    userName: 'Sarah Jenkins',
  },
  escalation_manager: {
    id: 'escalation_manager',
    label: 'Escalation manager',
    userName: 'Rajesh Mehta',
  },
  lead: {
    id: 'lead',
    label: 'Ops lead',
    userName: 'Elena Rostova',
  },
  requester: {
    id: 'requester',
    label: 'Agency requester',
    userName: 'Tariq Al-Mansoor',
    agencyName: 'Global Travel Co.',
  },
};

export const INTENT_LABELS: Record<IntentId, string> = {
  refund_delay: 'Refund delay',
  inventory_sync: 'Inventory sync',
  special_request: 'Special request',
  cancellation_waiver: 'Cancellation waiver',
  rate_discrepancy: 'Rate discrepancy',
};

export const INTENT_OPTIONS: { id: IntentId; label: string; defaultTheme: string }[] = [
  { id: 'refund_delay', label: 'Refund delay', defaultTheme: 'refund delay' },
  { id: 'inventory_sync', label: 'Inventory sync', defaultTheme: 'inventory sync' },
  { id: 'special_request', label: 'Special request', defaultTheme: 'special request' },
  { id: 'cancellation_waiver', label: 'Cancellation waiver', defaultTheme: 'lcd cutoff' },
  { id: 'rate_discrepancy', label: 'Rate discrepancy', defaultTheme: 'rate discrepancy' },
];

export const INTENT_MACROS: Record<IntentId, { label: string; body: string }[]> = {
  refund_delay: [
    {
      label: 'Acknowledge 2 prior tickets & confirm wallet ETA',
      body: 'We have linked your two previous tickets (TBO-77102, TBO-77890) on TBOH-88421 so you do not need to re-explain. Hilton Credit Note CN-44912 is verified and $4,850 wallet settlement is queued before your 16:00 LCD.',
    },
    {
      label: 'Request supplier wire reference',
      body: 'Hi team, please share the property PMS credit batch reference for this TBOH cancellation so we can credit the agency wallet today.',
    },
  ],
  inventory_sync: [
    {
      label: 'Confirm PNR re-sync & room hold',
      body: 'We identified the bedbank XML confirmation timeout on TBOH-77304 and pushed a manual PNR re-sync directly to Marina Bay Sands reservations.',
    },
    {
      label: 'Request front-desk spot guarantee',
      body: 'Issuing an immediate TBO payment guarantee for this booking so the property front desk can check the guest in without delay.',
    },
  ],
  special_request: [
    {
      label: 'Confirm property remark acknowledgment',
      body: 'Four Seasons Milan reservations has confirmed connecting Deluxe suites 408 and 410 and logged kosher dietary requirements on TBOH-65118.',
    },
  ],
  cancellation_waiver: [
    {
      label: 'Confirm 24h LCD waiver request',
      body: 'We have escalated your flight-delay waiver on TBOH-99210 ($11,200) to our Escalation Manager to lock the suite block before the 15:00 LCD cutoff.',
    },
  ],
  rate_discrepancy: [
    {
      label: 'Confirm contracted B2B tariff adjustment',
      body: 'We verified your regional B2B net rate sheet and adjusted the invoice variance on this TBOH booking.',
    },
  ],
};

export const AGENT_PANE_META = {
  context: {
    name: 'Context Keeper',
    shortLabel: 'TBOH history & intent linkage',
    thinkingStages: [
      'Thinking...',
      'Scanning TBOH booking history & agency thread...',
      'Summarizing prior linked contacts...',
    ],
  },
  routing: {
    name: 'Routing Agent',
    shortLabel: 'Region, priority & load audit',
    thinkingStages: [
      'Thinking...',
      'Checking regional shift windows & priority tier...',
      'Evaluating agent load & specialty rank...',
    ],
  },
  sla: {
    name: 'SLA Sentinel',
    shortLabel: 'Check-in & LCD proximity clock',
    thinkingStages: [
      'Thinking...',
      'Calculating check-in & LCD cutoff proximity...',
      'Summarizing SLA breach exposure...',
    ],
  },
} as const;

export const SEED_AGENCIES: AgencyRecord[] = [
  { id: 'AGN-101', name: 'Global Travel Co.', region: 'MENA', tier: 'Platinum' },
  { id: 'AGN-102', name: 'Apex Pacific Tours', region: 'APAC', tier: 'Platinum' },
  { id: 'AGN-103', name: 'EuroVista B2B Travel', region: 'EUR', tier: 'Gold' },
  { id: 'AGN-104', name: 'Gulf Horizon Holidays', region: 'MENA', tier: 'Gold' },
];

export const SEED_ROSTER: AgentRosterMember[] = [
  {
    id: 'AGT-SARAH',
    name: 'Sarah Jenkins',
    email: 'sarah.jenkins@tbo.com',
    role: 'agent',
    region: 'MENA',
    ranking: 1,
    load: 2,
    maxLoad: 5,
    availability: 'Available',
  },
  {
    id: 'AGT-OMAR',
    name: 'Omar Al-Farsi',
    email: 'omar.alfarsi@tbo.com',
    role: 'agent',
    region: 'MENA',
    ranking: 2,
    load: 4,
    maxLoad: 5,
    availability: 'Busy',
  },
  {
    id: 'AGT-PRIYA',
    name: 'Priya Nair',
    email: 'priya.nair@tbo.com',
    role: 'agent',
    region: 'APAC',
    ranking: 1,
    load: 2,
    maxLoad: 5,
    availability: 'Available',
  },
  {
    id: 'AGT-LUCAS',
    name: 'Lucas Meyer',
    email: 'lucas.meyer@tbo.com',
    role: 'agent',
    region: 'EUR',
    ranking: 1,
    load: 1,
    maxLoad: 5,
    availability: 'Available',
  },
  {
    id: 'EM-RAJESH',
    name: 'Rajesh Mehta',
    email: 'rajesh.em@tbo.com',
    role: 'escalation_manager',
    region: 'MENA',
    ranking: 1,
    load: 2,
    maxLoad: 6,
    availability: 'Available',
  },
  {
    id: 'EM-NADIA',
    name: 'Nadia Al-Mansoor',
    email: 'nadia.em@tbo.com',
    role: 'escalation_manager',
    region: 'APAC',
    ranking: 1,
    load: 1,
    maxLoad: 6,
    availability: 'Available',
  },
];

export const SEED_LINKED_TICKETS: LinkedTicket[] = [
  {
    id: 'TBO-77102',
    title: '1st contact: Initial refund request for cancelled Hilton Dubai booking',
    tboh: 'TBOH-88421',
    agency: 'Global Travel Co.',
    intent: 'refund_delay',
    status: 'Resolved',
    createdAt: '9d ago',
    matchReason: 'Same TBOH-88421 · refund_delay',
  },
  {
    id: 'TBO-77890',
    title: '2nd contact: Wallet credit still missing 5 days after closure',
    tboh: 'TBOH-88421',
    agency: 'Global Travel Co.',
    intent: 'refund_delay',
    status: 'Closed',
    createdAt: '4d ago',
    matchReason: 'Same TBOH-88421 · refund_delay',
  },
  {
    id: 'TBO-78015',
    title: 'Marina Bay Sands XML confirmation latency on VIP booking',
    tboh: 'TBOH-77304',
    agency: 'Apex Pacific Tours',
    intent: 'inventory_sync',
    status: 'Resolved',
    createdAt: '6d ago',
    matchReason: 'Same TBOH-77304 · inventory_sync',
  },
  {
    id: 'TBO-78112',
    title: 'Four Seasons Milan connecting suite remark verification',
    tboh: 'TBOH-65118',
    agency: 'EuroVista B2B Travel',
    intent: 'special_request',
    status: 'Resolved',
    createdAt: '5d ago',
    matchReason: 'Same TBOH-65118 · special_request',
  },
  {
    id: 'TBO-78204',
    title: 'Prior flight delay LCD extension request at Atlantis Dubai',
    tboh: 'TBOH-99210',
    agency: 'Gulf Horizon Holidays',
    intent: 'cancellation_waiver',
    status: 'Closed',
    createdAt: '11d ago',
    matchReason: 'Same agency · cancellation_waiver',
  },
];

/**
 * 4 Seeded Demo Tickets — each directly demonstrating one core problem from Part A of the TBO Problem Statement
 */
export const SEED_TICKETS: Ticket[] = [
  // TICKET 1 -> PROBLEM 1: Tickets without context ("Same refund, three contacts")
  {
    id: 'TBO-78421',
    journeyLabel: 'Problem 1 · Tickets without context',
    problemMeta: {
      problemNumber: 1,
      badge: 'Problem 1 · Context & TBOH linkage',
      traditionalFailure:
        'Agency contacts support 3 times about the same $4,850 refund; old system opens 3 isolated tickets with no history.',
      ticketMindResolution:
        'Context Keeper auto-classifies intent (Refund delay) and natively links TBO-77102 & TBO-77890 via TBOH-88421.',
      demoActionHint:
        'Inspect Context Keeper on the right, then click "Insert macro" or "Flag as product issue" to close the feedback loop.',
      focusArea: 'context',
    },
    title: '3rd contact: Refund still not received on cancelled Hilton Dubai booking',
    description:
      'Third follow-up regarding booking TBOH-88421 (Hilton Dubai Jumeirah, 3 Deluxe Rooms). Cancellation was approved 9 days ago under TBO-77102 and followed up in TBO-77890, yet $4,850 still has not hit our agency wallet before today’s replacement LCD.',
    agency: 'Global Travel Co.',
    agencyId: 'AGN-101',
    tboh: 'TBOH-88421',
    priority: 'P1',
    status: 'Open',
    region: 'MENA',
    intent: 'refund_delay',
    checkInDate: '2025-01-20',
    lcd: '2025-01-18 16:00',
    owner: 'Sarah Jenkins',
    ownerId: 'AGT-SARAH',
    createdAt: '14m ago',
    themes: ['refund delay'],
  },

  // TICKET 2 -> PROBLEM 2: Inefficient ticket routing and ownership (Beyond FIFO/LIFO)
  {
    id: 'TBO-78428',
    journeyLabel: 'Problem 2 · Inefficient FIFO routing',
    problemMeta: {
      problemNumber: 2,
      badge: 'Problem 2 · Multi-factor routing & ownership',
      traditionalFailure:
        'Hardcoded FIFO/LIFO queues route only by basic country ID, ignoring shift windows, agent workload, or specialist ranking.',
      ticketMindResolution:
        'Routing Agent dynamically evaluates APAC shift window, P1 priority, agent load (2/5 vs 4/5), and rank #1 specialty.',
      demoActionHint:
        'Watch the 4-step audit trail in Routing Agent (Pane 2), then click "Accept routing" or "Override" to test human-in-the-loop control.',
      focusArea: 'routing',
    },
    title: 'Confirmed PNR dropped from property PMS after bedbank XML timeout',
    description:
      'Urgent P1 inventory desync on TBOH-77304 (Marina Bay Sands Singapore). Agency voucher is Confirmed, but async XML supplier callback timed out and property reception has no active reservation record for tomorrow’s arrival.',
    agency: 'Apex Pacific Tours',
    agencyId: 'AGN-102',
    tboh: 'TBOH-77304',
    priority: 'P1',
    status: 'Open',
    region: 'APAC',
    intent: 'inventory_sync',
    checkInDate: '2025-01-19',
    lcd: '2025-01-18 14:00',
    owner: 'Priya Nair',
    ownerId: 'AGT-PRIYA',
    createdAt: '22m ago',
    themes: ['inventory sync'],
  },

  // TICKET 3 -> PROBLEM 3: Side conversations break on transfer
  {
    id: 'TBO-78432',
    journeyLabel: 'Problem 3 · Fragile supplier side threads',
    problemMeta: {
      problemNumber: 3,
      badge: 'Problem 3 · Resilient supplier side threads',
      traditionalFailure:
        'Side-conversation recipients default to the ticket group and break or misroute replies when a ticket is transferred.',
      ticketMindResolution:
        'Explicit recipient list is decoupled from ticket group; transferring the ticket retains supplier contacts and adds the new owner.',
      demoActionHint:
        'Check "Side thread: Supplier" recipients on the left, then click "Transfer" in the top bar and select Lucas Meyer (EUR).',
      focusArea: 'side_thread',
    },
    title: 'Connecting suite guarantee & kosher dietary allocation at Four Seasons Milan',
    description:
      'Opened in MENA triage with an active external supplier side thread to Four Seasons Milan reservations (reservations@fourseasons-milan.it). Needs transfer to EUR specialist Lucas Meyer without breaking the supplier recipient list.',
    agency: 'EuroVista B2B Travel',
    agencyId: 'AGN-103',
    tboh: 'TBOH-65118',
    priority: 'P2',
    status: 'Open',
    region: 'EUR',
    intent: 'special_request',
    checkInDate: '2025-01-23',
    lcd: '2025-01-21 18:00',
    owner: 'Omar Al-Farsi',
    ownerId: 'AGT-OMAR',
    createdAt: '38m ago',
    themes: ['special request'],
  },

  // TICKET 4 -> PROBLEM 4: SLA & escalation complexity (Check-in/LCD urgency + direct EM escalate)
  {
    id: 'TBO-78435',
    journeyLabel: 'Problem 4 · Travel SLA & EM escalation',
    problemMeta: {
      problemNumber: 4,
      badge: 'Problem 4 · Travel-aware SLA & direct EM escalation',
      traditionalFailure:
        'One-size-fits-all 24h SLA ignores approaching LCD/check-in cutoffs, and escalation only adds followers or sends email triggers.',
      ticketMindResolution:
        'SLA Sentinel compresses deadline by LCD proximity (3h left, 88% used) and provides a first-class Escalate action to the EM queue.',
      demoActionHint:
        'Inspect SLA Sentinel (Pane 3), then click "Escalate to manager" to transfer ownership directly to Rajesh Mehta (EM).',
      focusArea: 'sla',
    },
    title: 'Flight delay: urgent LCD penalty waiver on 4 Imperial Suites ($11,200)',
    description:
      'Saudi delegation flight delayed by 6 hours. Check-in is in 18 hours and the $11,200 LCD cancellation penalty on TBOH-99210 (Atlantis The Palm) triggers in 3 hours. Property requires Escalation Manager authorization before 15:00.',
    agency: 'Gulf Horizon Holidays',
    agencyId: 'AGN-104',
    tboh: 'TBOH-99210',
    priority: 'P1',
    status: 'Open',
    region: 'MENA',
    intent: 'cancellation_waiver',
    checkInDate: '2025-01-19',
    lcd: '2025-01-18 15:00',
    owner: 'Sarah Jenkins',
    ownerId: 'AGT-SARAH',
    createdAt: '31m ago',
    themes: ['refund delay', 'special request'],
  },
];

export const SEED_AGENT_OUTPUTS: Record<string, AgentOutput> = {
  'TBO-78421': {
    contextSummary:
      'Detected 3rd repeat contact from Global Travel Co. on booking TBOH-88421. Natively linked 2 prior tickets (TBO-77102, TBO-77890). Both prior tickets were closed when Hilton credit note CN-44912 was requested rather than when $4,850 settled in the agency wallet.',
    linkedTicketIds: ['TBO-77102', 'TBO-77890'],
    routingSteps: [
      { label: 'Region match', value: 'MENA · United Arab Emirates (Platinum tier)' },
      { label: 'Priority & shift', value: 'P1 critical · 08:00–17:00 GST window active' },
      { label: 'Agent load & rank', value: 'Sarah Jenkins · load 2/5 · rank #1 in MENA' },
      { label: 'Final routing', value: 'Assigned to Sarah Jenkins (MENA P1 queue)' },
    ],
    assignee: 'Sarah Jenkins',
    assigneeId: 'AGT-SARAH',
    routingReason: 'Matched MENA region, P1 priority, lowest active load (2/5), and rank #1 refund specialist.',
    slaData: {
      checkInIn: '38h',
      lcdIn: '6h',
      standardSlaComparison: 'Effective SLA compressed to 6h by today’s 16:00 LCD cutoff',
      slaState: 'At risk',
      hoursLeft: '6h left',
      percentUsed: 76,
      ownedByEM: false,
    },
    aiActionProposal: {
      title: 'Send verified credit-note settlement & flag refund lag',
      summary:
        'Context Keeper linked two prior tickets (TBO-77102, TBO-77890) on TBOH-88421 and confirmed Hilton Credit Note CN-44912 is already issued, while SLA Sentinel flags only 6 hours remaining until the agency’s 16:00 LCD cutoff. Best action: send the verified credit-note settlement confirmation to Global Travel Co., tag the case under #refund delay for product backlog PROD-219, and mark the ticket Resolved.',
      actionType: 'resolve_with_wallet_confirmation',
      replyMessage:
        'We have linked your two previous tickets (TBO-77102, TBO-77890) on TBOH-88421 and verified Hilton Credit Note CN-44912 (wire ref HLT-99812-AE). The $4,850 refund has been posted to your TBO agency wallet ahead of your 16:00 LCD.',
      themeTag: 'refund delay',
      auditReason: 'AI Action: Dispatched CN-44912 wallet confirmation, flagged #refund delay, and resolved case.',
    },
  },
  'TBO-78428': {
    contextSummary:
      'Apex Pacific Tours reported a dropped XML confirmation on TBOH-77304 at Marina Bay Sands. Linked prior sync ticket TBO-78015 on the same bedbank connector.',
    linkedTicketIds: ['TBO-78015'],
    routingSteps: [
      { label: 'Queue evaluation', value: 'Prioritized ahead of 14 lower-urgency queue items' },
      { label: 'Region & shift', value: 'APAC · Singapore shift window active (SGT)' },
      { label: 'Load & ranking', value: 'Priya Nair (load 2/5, rank #1) vs busy queue (4/5)' },
      { label: 'Final routing', value: 'Assigned to Priya Nair (APAC P1 inventory desk)' },
    ],
    assignee: 'Priya Nair',
    assigneeId: 'AGT-PRIYA',
    routingReason:
      'Routed by APAC shift window, P1 priority, available load (2/5), and rank #1 inventory specialty.',
    slaData: {
      checkInIn: '22h',
      lcdIn: '4h',
      standardSlaComparison: 'Effective SLA compressed to 4h by check-in proximity',
      slaState: 'At risk',
      hoursLeft: '4h left',
      percentUsed: 81,
      ownedByEM: false,
    },
    aiActionProposal: {
      title: 'Confirm APAC specialist routing & dispatch PNR re-sync',
      summary:
        'Context Keeper linked prior connector timeout TBO-78015 on TBOH-77304, SLA Sentinel shows check-in in 22 hours with 4 hours left on the SLA clock, and Routing Agent selected Rank #1 APAC specialist Priya Nair (load 2/5). Best action: lock Priya Nair’s routing assignment, send the manual XML PNR re-sync confirmation to Apex Pacific Tours, and set status to Pending property acknowledgment.',
      actionType: 'lock_routing_and_resync_pnr',
      targetAgentId: 'AGT-PRIYA',
      replyMessage:
        'We identified the bedbank XML confirmation timeout on TBOH-77304 and pushed a manual PNR re-sync directly to Marina Bay Sands reservations. Your booking is locked for tomorrow’s check-in.',
      themeTag: 'inventory sync',
      auditReason: 'AI Action: Locked APAC P1 routing to Priya Nair and dispatched manual XML PNR re-sync.',
    },
  },
  'TBO-78432': {
    contextSummary:
      'EuroVista B2B Travel requires written confirmation from Four Seasons Milan on TBOH-65118. Active supplier side thread is attached with explicit recipient lock enabled.',
    linkedTicketIds: ['TBO-78112'],
    routingSteps: [
      { label: 'Current queue', value: 'Opened in MENA triage (Omar Al-Farsi, load 4/5)' },
      { label: 'Target region', value: 'EUR · Italy property desk (08:00–17:00 CET)' },
      { label: 'Recommended owner', value: 'Lucas Meyer · load 1/5 · rank #1 EUR' },
      { label: 'Side-thread guard', value: 'Explicit recipients locked for transfer' },
    ],
    assignee: 'Omar Al-Farsi',
    assigneeId: 'AGT-OMAR',
    routingReason:
      'Recommended transfer to Lucas Meyer (EUR rank #1, load 1/5); supplier side-thread recipients locked.',
    slaData: {
      checkInIn: '96h',
      lcdIn: '52h',
      standardSlaComparison: 'Check-in >48h away · standard P2 SLA clock active',
      slaState: 'Healthy',
      hoursLeft: '18h left',
      percentUsed: 32,
      ownedByEM: false,
    },
    aiActionProposal: {
      title: 'Transfer to EUR specialist Lucas Meyer & preserve supplier thread',
      summary:
        'Context Keeper verified the active Four Seasons Milan supplier side thread on TBOH-65118, while Routing Agent detected the ticket is currently in MENA triage (load 4/5) and recommends EUR Rank #1 specialist Lucas Meyer (load 1/5). Best action: transfer ownership to Lucas Meyer in the EUR queue while preserving reservations@fourseasons-milan.it on the supplier side thread and appending lucas.meyer@tbo.com automatically.',
      actionType: 'transfer_eur_preserve_thread',
      targetAgentId: 'AGT-LUCAS',
      replyMessage:
        'Transferred to EUR property desk (Lucas Meyer). Connecting suites 408 and 410 and kosher breakfast notes are confirmed with Four Seasons Milan.',
      auditReason: 'AI Action: Transferred to Lucas Meyer (EUR) while preserving explicit supplier side-thread recipients.',
    },
  },
  'TBO-78435': {
    contextSummary:
      'High-value suite booking TBOH-99210 ($11,200) for Gulf Horizon Holidays. Check-in is in 18h and LCD penalty cutoff is in 3h. Property requires Escalation Manager sign-off to waive penalty.',
    linkedTicketIds: ['TBO-78204'],
    routingSteps: [
      { label: 'Region match', value: 'MENA · Saudi Arabia corporate desk' },
      { label: 'Travel urgency', value: 'Check-in in 18h · LCD cutoff in 3h ($11,200 risk)' },
      { label: 'Current assignee', value: 'Sarah Jenkins · load 2/5 · rank #1 MENA' },
      { label: 'Escalation path', value: 'Direct handoff to Rajesh Mehta (EM queue)' },
    ],
    assignee: 'Sarah Jenkins',
    assigneeId: 'AGT-SARAH',
    routingReason: 'Assigned to MENA P1 owner Sarah Jenkins; flagged for immediate Escalation Manager handoff.',
    slaData: {
      checkInIn: '18h',
      lcdIn: '3h',
      standardSlaComparison: 'Effective SLA driven by 15:00 LCD cutoff (3h left)',
      slaState: 'At risk',
      hoursLeft: '3h left',
      percentUsed: 88,
      ownedByEM: false,
    },
    aiActionProposal: {
      title: 'Escalate directly to Escalation Manager Rajesh Mehta',
      summary:
        'SLA Sentinel reports 88% of the SLA window is consumed with only 3 hours left before the $11,200 LCD penalty triggers on TBOH-99210, and Atlantis Revenue confirmed on the supplier thread that an Escalation Manager sign-off is required before 15:00. Best action: execute a first-class escalation directly to Rajesh Mehta’s Escalation Manager queue and notify Gulf Horizon Holidays.',
      actionType: 'escalate_to_em_queue',
      targetAgentId: 'EM-RAJESH',
      replyMessage:
        'Escalated directly to Escalation Manager Rajesh Mehta to issue the TBO guarantee code to Atlantis The Palm and waive the 15:00 LCD penalty on your 4 Imperial Suites.',
      auditReason: 'Check-in in 18h and $11,200 LCD penalty in 3h requiring EM waiver sign-off.',
    },
  },
};

export const SEED_SIDE_THREADS: Record<string, SideThread> = {
  'TBO-78421': {
    id: 'ST-78421',
    ticketId: 'TBO-78421',
    supplierName: 'Hilton Dubai Jumeirah Finance',
    recipients: ['nadia.billing@hilton-dubai.ae', 'sarah.jenkins@tbo.com'],
    type: 'external',
    messages: [
      {
        id: 'STM-1',
        author: 'Sarah Jenkins',
        authorRole: 'Ops agent',
        timestamp: '10:25',
        content: 'Hi Nadia, please confirm the PMS credit batch reference for cancelled booking TBOH-88421 ($4,850).',
        visibility: 'supplier',
      },
      {
        id: 'STM-2',
        author: 'Nadia Mansour (Hilton Finance)',
        authorRole: 'Supplier',
        timestamp: '10:42',
        content: 'Confirmed — Credit Note CN-44912 was released this morning under settlement ref HLT-99812-AE.',
        visibility: 'supplier',
      },
    ],
  },
  'TBO-78428': {
    id: 'ST-78428',
    ticketId: 'TBO-78428',
    supplierName: 'Marina Bay Sands Reservations',
    recipients: ['res.desk@marinabaysands.com', 'priya.nair@tbo.com'],
    type: 'external',
    messages: [
      {
        id: 'STM-28-1',
        author: 'Priya Nair',
        authorRole: 'Ops agent',
        timestamp: '09:50',
        content: 'Pushing manual XML PNR payload for TBOH-77304. Please confirm property PMS booking creation.',
        visibility: 'supplier',
      },
    ],
  },
  'TBO-78432': {
    id: 'ST-78432',
    ticketId: 'TBO-78432',
    supplierName: 'Four Seasons Milan VIP Desk',
    recipients: [
      'reservations@fourseasons-milan.it',
      'omar.alfarsi@tbo.com',
    ],
    type: 'external',
    messages: [
      {
        id: 'STM-32-1',
        author: 'Omar Al-Farsi',
        authorRole: 'Current owner (MENA)',
        timestamp: '09:15',
        content: 'Requesting connecting suite allocation lock for booking TBOH-65118 ahead of Jan 23 arrival.',
        visibility: 'supplier',
      },
      {
        id: 'STM-32-2',
        author: 'Elena Rossi (Four Seasons Milan)',
        authorRole: 'Supplier',
        timestamp: '09:40',
        content: 'Suites 408 and 410 are blocked as connecting for TBOH-65118. Ready for EUR desk confirmation.',
        visibility: 'supplier',
      },
    ],
  },
  'TBO-78435': {
    id: 'ST-78435',
    ticketId: 'TBO-78435',
    supplierName: 'Atlantis The Palm Revenue Desk',
    recipients: ['vip.desk@atlantisthepalm.com', 'sarah.jenkins@tbo.com'],
    type: 'external',
    messages: [
      {
        id: 'STM-35-1',
        author: 'Sarah Jenkins',
        authorRole: 'Ops agent',
        timestamp: '10:12',
        content: 'Requesting 24h LCD waiver on TBOH-99210 (4 Imperial Suites) due to delayed flight SV-554.',
        visibility: 'supplier',
      },
      {
        id: 'STM-35-2',
        author: 'Rami Khoury (Atlantis Revenue)',
        authorRole: 'Supplier',
        timestamp: '10:30',
        content: 'We can hold the suites without penalty if a TBO Escalation Manager authorizes the hold before 15:00.',
        visibility: 'supplier',
      },
    ],
  },
};

export const SEED_CONVERSATIONS: Record<string, ThreadMessage[]> = {
  'TBO-78421': [
    {
      id: 'MSG-78421-1',
      author: 'Tariq Al-Mansoor (Global Travel Co.)',
      authorRole: 'Agency requester',
      timestamp: '10:20',
      content:
        'This is our third ticket on TBOH-88421 (after TBO-77102 and TBO-77890). Both prior tickets were closed before the $4,850 refund hit our wallet, and our replacement booking LCD is today at 16:00.',
      visibility: 'agency',
    },
    {
      id: 'MSG-78421-2',
      author: 'Sarah Jenkins',
      authorRole: 'Ops agent',
      timestamp: '10:28',
      content:
        'Context Keeper automatically linked TBO-77102 and TBO-77890. Hilton Finance confirmed Credit Note CN-44912 on the supplier side thread; queuing Treasury wallet post now.',
      visibility: 'internal',
    },
  ],
  'TBO-78428': [
    {
      id: 'MSG-78428-1',
      author: 'Cheryl Lim (Apex Pacific Tours)',
      authorRole: 'Agency requester',
      timestamp: '09:45',
      content:
        'Our VIP client checks into Marina Bay Sands tomorrow on TBOH-77304, and the property says the bedbank confirmation never synced into their PMS.',
      visibility: 'agency',
    },
  ],
  'TBO-78432': [
    {
      id: 'MSG-78432-1',
      author: 'Hannah Fischer (EuroVista B2B Travel)',
      authorRole: 'Agency requester',
      timestamp: '09:10',
      content:
        'Please confirm connecting Deluxe suites and kosher breakfast setup with Four Seasons Milan for TBOH-65118.',
      visibility: 'agency',
    },
    {
      id: 'MSG-78432-2',
      author: 'Omar Al-Farsi',
      authorRole: 'Ops agent',
      timestamp: '09:45',
      content:
        'Started supplier side thread with Four Seasons Milan (reservations@fourseasons-milan.it). Ready to transfer ticket to Lucas Meyer in EUR queue without losing supplier thread recipients.',
      visibility: 'internal',
    },
  ],
  'TBO-78435': [
    {
      id: 'MSG-78435-1',
      author: 'Faisal Al-Harbi (Gulf Horizon Holidays)',
      authorRole: 'Agency requester',
      timestamp: '10:08',
      content:
        'Urgent: delegation flight is delayed 6 hours. Please get Atlantis The Palm to waive the 15:00 LCD penalty on TBOH-99210 ($11,200) and hold check-in.',
      visibility: 'agency',
    },
  ],
};

export const SEED_TIMELINES: Record<string, TimelineEvent[]> = {
  'TBO-78421': [
    {
      id: 'TL-78421-1',
      timestamp: '10:20',
      actor: 'Context Keeper',
      text: 'Auto-linked prior tickets TBO-77102 and TBO-77890 via booking TBOH-88421 (third contact)',
    },
    {
      id: 'TL-78421-2',
      timestamp: '10:20',
      actor: 'Routing Agent',
      text: 'Assigned to Sarah Jenkins (MENA, P1, load 2/5, rank #1)',
    },
    {
      id: 'TL-78421-3',
      timestamp: '10:21',
      actor: 'SLA Sentinel',
      text: 'Marked SLA at risk (6h to LCD cutoff)',
    },
  ],
  'TBO-78428': [
    {
      id: 'TL-78428-1',
      timestamp: '09:45',
      actor: 'Context Keeper',
      text: 'Linked TBO-78015 on TBOH-77304 (inventory_sync)',
    },
    {
      id: 'TL-78428-2',
      timestamp: '09:45',
      actor: 'Routing Agent',
      text: 'Bypassed FIFO queue; routed to Priya Nair (APAC, P1, load 2/5, rank #1)',
    },
  ],
  'TBO-78432': [
    {
      id: 'TL-78432-1',
      timestamp: '09:15',
      actor: 'Routing Agent',
      text: 'Initial assignment to Omar Al-Farsi (MENA triage)',
    },
    {
      id: 'TL-78432-2',
      timestamp: '09:16',
      actor: 'Side-Thread Guard',
      text: 'Locked explicit supplier recipient list (reservations@fourseasons-milan.it, omar.alfarsi@tbo.com)',
    },
  ],
  'TBO-78435': [
    {
      id: 'TL-78435-1',
      timestamp: '10:08',
      actor: 'SLA Sentinel',
      text: 'Overrode standard 24h SLA: Check-in in 18h, LCD in 3h — marked At risk (88% used)',
    },
    {
      id: 'TL-78435-2',
      timestamp: '10:09',
      actor: 'Routing Agent',
      text: 'Assigned to Sarah Jenkins (MENA P1 queue); flagged for direct EM escalation',
    },
  ],
};

export const SEED_EM_QUEUE: EMQueueItem[] = [
  {
    id: 'TBO-78419',
    title: 'Live guest at front desk — dropped bedbank XML PNR confirmation',
    agency: 'Apex Pacific Tours',
    tboh: 'TBOH-77109',
    checkInIn: '0h (Live check-in)',
    escalatedBy: 'Priya Nair',
    reason: 'Guest waiting in lobby; requires EM virtual card spot-buy guarantee',
    owner: 'Rajesh Mehta',
  },
  {
    id: 'TBO-78408',
    title: 'Disputed non-refundable group penalty after medical cancellation',
    agency: 'Global Travel Co.',
    tboh: 'TBOH-88104',
    checkInIn: '12h',
    escalatedBy: 'Sarah Jenkins',
    reason: 'Requires EM commercial waiver sign-off with supplier VP',
    owner: 'Rajesh Mehta',
  },
];

export const SEED_THEMES: ThemeInsight[] = [
  {
    id: 'TH-1',
    tag: 'refund delay',
    label: 'Wallet refund settlement lag after supplier credit note',
    count: 19,
    backlogRef: 'PROD-219',
    sampleTicketIds: ['TBO-78421', 'TBO-78435'],
  },
  {
    id: 'TH-2',
    tag: 'inventory sync',
    label: 'Bedbank async XML callback timeout dropping hotel PNR',
    count: 14,
    backlogRef: 'BUG-402',
    sampleTicketIds: ['TBO-78428'],
  },
  {
    id: 'TH-3',
    tag: 'special request',
    label: 'Two-way property remark confirmation on connecting suites',
    count: 11,
    backlogRef: 'PROD-184',
    sampleTicketIds: ['TBO-78432', 'TBO-78435'],
  },
];
