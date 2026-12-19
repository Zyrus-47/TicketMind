import {
  Agency,
  IntentCode,
  OpsAgentProfile,
  Priority,
  Region,
  RoleProfile,
  ThemeAggregate,
  Ticket,
} from '../types/ticketmind';

export const ROLES: RoleProfile[] = [
  {
    id: 'agent',
    label: 'Agent View (Sarah Jenkins)',
    shortLabel: 'Agent View',
    userName: 'Sarah Jenkins',
    avatarInitial: 'A',
    avatarColor: 'bg-[#2F2F2F] text-[#ECECEC]',
    description: 'Regional queues, context linkage, side threads, and EM escalation.',
  },
  {
    id: 'requester',
    label: 'Agency Requester (Global Travel Co.)',
    shortLabel: 'Agency View',
    userName: 'Tariq Al-Mansoor',
    avatarInitial: 'G',
    avatarColor: 'bg-[#2F2F2F] text-[#ECECEC]',
    agencyId: 'AGN-101',
    agencyName: 'Global Travel Co.',
    description: 'Isolated B2B agency view: Global Travel Co. cases only.',
  },
  {
    id: 'escalation_manager',
    label: 'Escalation Manager (Rajesh Mehta)',
    shortLabel: 'EM View',
    userName: 'Rajesh Mehta',
    avatarInitial: 'E',
    avatarColor: 'bg-[#2F2F2F] text-[#ECECEC]',
    description: 'Dedicated Escalation Queue owner with Check-in/LCD urgency visibility.',
  },
  {
    id: 'lead',
    label: 'Ops Lead & Governance (Elena Rostova)',
    shortLabel: 'Lead View',
    userName: 'Elena Rostova',
    avatarInitial: 'L',
    avatarColor: 'bg-[#2F2F2F] text-[#ECECEC]',
    description: 'Queue health, SLA risk governance, weekly insights, and data export.',
  },
];

export const AGENCIES: Agency[] = [
  {
    id: 'AGN-101',
    name: 'Global Travel Co.',
    region: 'MENA',
    tier: 'Platinum',
    accountManager: 'Karan Malhotra',
    country: 'United Arab Emirates',
  },
  {
    id: 'AGN-102',
    name: 'Gulf Horizon Holidays',
    region: 'MENA',
    tier: 'Gold',
    accountManager: 'Karan Malhotra',
    country: 'Saudi Arabia',
  },
  {
    id: 'AGN-103',
    name: 'Apex Pacific Tours',
    region: 'APAC',
    tier: 'Platinum',
    accountManager: 'Mei Lin',
    country: 'Singapore',
  },
  {
    id: 'AGN-104',
    name: 'EuroVista B2B Travel',
    region: 'EUR',
    tier: 'Silver',
    accountManager: 'Stefan Weber',
    country: 'Germany',
  },
];

export const OPS_AGENTS: OpsAgentProfile[] = [
  {
    id: 'USR-SARAH',
    name: 'Sarah Jenkins',
    role: 'Ops Agent',
    region: 'MENA',
    currentLoad: 2,
    maxLoad: 5,
    ranking: 1,
    shiftWindow: '08:00–17:00 GST (Active)',
    available: true,
    specialties: ['refund_delay', 'rate_discrepancy', 'cancellation_waiver'],
  },
  {
    id: 'USR-OMAR',
    name: 'Omar Al-Farsi',
    role: 'Ops Agent',
    region: 'MENA',
    currentLoad: 4,
    maxLoad: 5,
    ranking: 2,
    shiftWindow: '09:00–18:00 GST (Active)',
    available: true,
    specialties: ['special_request', 'voucher_reissue'],
  },
  {
    id: 'USR-PRIYA',
    name: 'Priya Nair',
    role: 'Ops Agent',
    region: 'APAC',
    currentLoad: 3,
    maxLoad: 5,
    ranking: 1,
    shiftWindow: '09:00–18:00 SGT (Active)',
    available: true,
    specialties: ['inventory_sync', 'voucher_reissue', 'refund_delay'],
  },
  {
    id: 'USR-LUCAS',
    name: 'Lucas Meyer',
    role: 'Ops Agent',
    region: 'EUR',
    currentLoad: 1,
    maxLoad: 5,
    ranking: 1,
    shiftWindow: '08:00–17:00 CET (Active)',
    available: true,
    specialties: ['special_request', 'rate_discrepancy'],
  },
  {
    id: 'USR-RAJESH',
    name: 'Rajesh Mehta (EM)',
    role: 'Escalation Manager',
    region: 'MENA',
    currentLoad: 2,
    maxLoad: 6,
    ranking: 1,
    shiftWindow: '24x7 Duty EM Bridge',
    available: true,
    specialties: ['refund_delay', 'inventory_sync', 'cancellation_waiver'],
  },
];

export const INTENT_TAXONOMY: Record<
  IntentCode,
  {
    code: IntentCode;
    label: string;
    badgeBg: string;
    badgeText: string;
    keywords: string[];
    defaultTheme: string;
    backlogId: string;
    backlogTitle: string;
  }
> = {
  refund_delay: {
    code: 'refund_delay',
    label: 'Refund Delay',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['refund', 'credit', 'reimbursement', 'not received', 'wallet', 'chargeback'],
    defaultTheme: '#RefundDelay',
    backlogId: 'PROD-219',
    backlogTitle: 'Automated Supplier Refund Webhook & Settlement Ledger Sync',
  },
  inventory_sync: {
    code: 'inventory_sync',
    label: 'Inventory Sync',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['inventory', 'sync', 'pnr', 'unconfirmed', 'overbooked', 'hotelbeds', 'dropped'],
    defaultTheme: '#InventorySync',
    backlogId: 'BUG-402',
    backlogTitle: 'Bedbank PNR Confirmation Retry Queue on Timeout',
  },
  cancellation_waiver: {
    code: 'cancellation_waiver',
    label: 'Cancellation / LCD Waiver',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['lcd', 'waiver', 'cutoff', 'cancel', 'penalty', 'free cancellation'],
    defaultTheme: '#LCDCutoffFriction',
    backlogId: 'PROD-308',
    backlogTitle: 'Pre-LCD 12h Auto-Hold & Supplier Waiver Fast-Track API',
  },
  rate_discrepancy: {
    code: 'rate_discrepancy',
    label: 'Rate Discrepancy',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['rate', 'price', 'tariff', 'markup', 'invoice', 'discrepancy', 'net'],
    defaultTheme: '#TariffMismatch',
    backlogId: 'BUG-512',
    backlogTitle: 'Dynamic Currency & Contracted Markup Parity Validator',
  },
  special_request: {
    code: 'special_request',
    label: 'Special Request',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['special', 'honeymoon', 'dietary', 'adjoining', 'vip', 'early check-in'],
    defaultTheme: '#SpecialRequest',
    backlogId: 'PROD-184',
    backlogTitle: 'Direct Property Special-Remarks Two-Way Confirmation Ack',
  },
  voucher_reissue: {
    code: 'voucher_reissue',
    label: 'Voucher Reissue',
    badgeBg: 'bg-[#212121] border-[#2A2A2A]',
    badgeText: 'text-[#ECECEC]',
    keywords: ['voucher', 'reissue', 'name change', 'passport', 'amendment', 'pdf'],
    defaultTheme: '#VoucherReissue',
    backlogId: 'PROD-140',
    backlogTitle: 'Self-Serve Agency Guest Name Correction Before LCD',
  },
};

export const INITIAL_TICKETS: Ticket[] = [
  // HERO TICKET FROM USER REFERENCE IMAGE: TBO-78421
  {
    id: 'TBO-78421',
    tboh: 'TBOH-88421',
    title: 'Refund not received',
    description:
      'Third follow-up on booking TBOH-88421 (Hilton Dubai Jumeirah, 3 Deluxe Rooms). Cancellation was approved before LCD penalty window, but $4,850 refund still has not hit our TBO agency wallet. Client is threatening chargeback ahead of Jan 18 LCD cutoff on their replacement booking.',
    agencyId: 'AGN-101',
    agencyName: 'Global Travel Co.',
    region: 'MENA',
    priority: 'P1',
    status: 'Open',
    intent: 'refund_delay',
    intentLabel: 'Refund Delay',
    checkInDate: 'Jan 20, 2025',
    lcdDate: 'Jan 18, 2025',
    createdAt: '14 mins ago',
    ownerId: 'USR-SARAH',
    ownerName: 'Sarah Jenkins',
    hotelOrSupplier: 'Hilton Dubai Jumeirah (Direct Connect)',
    bookingAmountUsd: 4850,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: ['TBO-77102', 'TBO-77890'],
        matchBasis: 'Same TBOH + Same Intent',
        summaryCardText:
          'Global Travel Co. has 2 prior tickets on TBOH-88421 for Refund Delay in the past 14 days (TBO-77102, TBO-77890). Both were closed without wallet settlement confirmation.',
        agencyContacts14d: 3,
      },
      intentClassifier: {
        intent: 'refund_delay',
        label: 'Refund Delay',
        confidence: 0.96,
        method: 'Rule + Fallback Model',
        matchedSignals: ['"Refund not received"', '"TBO agency wallet"', 'Repeat TBOH-88421 history'],
      },
      routingAgent: {
        assignedAgentId: 'USR-SARAH',
        assignedAgentName: 'Sarah Jenkins',
        queueName: 'MENA · P1 High-Urgency Refund Queue',
        region: 'MENA',
        agentLoadText: 'Load 2/5',
        agentRankText: 'Rank #1 in MENA (Refund Specialty)',
        shiftWindow: '08:00–17:00 GST (In Shift)',
        auditReason:
          'Assigned to Sarah Jenkins: Region=MENA matches Global Travel Co. (Platinum), Priority=P1, Agent Load=2/5, Rank #1 in MENA refund specialty, active in shift window.',
      },
      slaSentinel: {
        state: 'At-Risk',
        remainingText: '3h 40m to LCD Cutoff',
        drivingFactor: 'LCD Proximity',
        effectiveDeadline: 'Jan 18, 2025 · 16:00 GST',
        standardDeadline: 'Jan 19, 2025 · 14:00 GST (24h Std)',
        formulaExplanation:
          'Effective SLA = min(Std_P1_24h, CheckIn - 6h, LCD - 4h) → Driven by Jan 18 LCD (78% window elapsed → At-Risk).',
        elapsedPercent: 78,
        regionalCalendarFlag: 'UAE Friday Prayer Window Adjusted',
      },
      escalationAgent: {
        isEscalated: false,
        recommended: true,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 88,
        summaryText: 'EM Action Recommended (3rd contact + LCD in <4h)',
        reason: '3rd repeat contact on TBOH-88421 + LCD cutoff approaching in 3h 40m.',
        recommendedAction: 'Escalate directly to Rajesh Mehta (EM) to authorize instant TBO wallet credit bridge.',
      },
      insightMiner: {
        themes: ['#RefundDelay', '#SupplierCreditLag', '#RepeatContact3x'],
        primaryTheme: '#RefundDelay',
        suggestedBacklogId: 'PROD-219',
        suggestedBacklogTitle: 'Automated Supplier Refund Webhook & Settlement Ledger Sync',
        insightSummary: 'Flagged repeat refund-status friction; auto-linked to product epic PROD-219.',
      },
    },
    sideConversations: [
      {
        id: 'SC-901',
        subject: 'TBOH-88421 Credit Note & Settlement Verification — Hilton Dubai Jumeirah',
        partnerType: 'Supplier',
        partnerName: 'Hilton Dubai Jumeirah Finance Desk',
        recipients: [
          {
            name: 'Nadia Mansour (Hilton Billing)',
            email: 'nadia.billing@hilton-dubai.ae',
            role: 'Supplier',
            lockedOnTransfer: true,
          },
          {
            name: 'Sarah Jenkins',
            email: 'sarah.jenkins@tbo.com',
            role: 'Current Owner',
            lockedOnTransfer: true,
          },
          {
            name: 'Omar Al-Farsi',
            email: 'omar.alfarsi@tbo.com',
            role: 'Original Owner',
            lockedOnTransfer: true,
          },
        ],
        guardStatus: 'Preserved Across Transfer',
        guardAuditNote:
          'Side-Thread Guard verified explicit recipient list across ticket handover (Omar → Sarah). Supplier recipient nadia.billing@hilton-dubai.ae preserved without group-default reset.',
        transferCount: 1,
        messages: [
          {
            id: 'SCM-1',
            senderName: 'Omar Al-Farsi (TBO Ops)',
            senderRole: 'Original Owner',
            timestamp: 'Yesterday, 16:10 GST',
            content:
              'Hi Nadia, please confirm the credit batch reference for cancelled booking TBOH-88421 ($4,850). Global Travel Co. is awaiting wallet credit.',
          },
          {
            id: 'SCM-2',
            senderName: 'Nadia Mansour (Hilton Billing)',
            senderRole: 'Supplier',
            timestamp: 'Today, 10:25 GST',
            content:
              'Confirmed — Credit Note #CN-44912 was released from our property PMS this morning. Settlement wire ref is HLT-99812-AE.',
          },
          {
            id: 'SCM-3',
            senderName: 'Sarah Jenkins (TBO Ops)',
            senderRole: 'Current Owner',
            timestamp: 'Today, 11:05 GST',
            content:
              'Thank you Nadia. I took over this case from Omar without losing thread continuity. Forwarding CN-44912 to TBO Treasury now.',
          },
        ],
      },
    ],
    messages: [
      {
        id: 'MSG-101',
        authorName: 'Tariq Al-Mansoor (Global Travel Co.)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: 'Today, 10:50 GST',
        content:
          'We already raised TBO-77102 and TBO-77890 for TBOH-88421. Both times we were told the refund was in progress, yet our wallet still shows $0 credited and our replacement booking LCD is Jan 18. Please resolve immediately!',
      },
      {
        id: 'MSG-102',
        authorName: 'Sarah Jenkins (TBO Ops)',
        authorRole: 'Ops Agent',
        type: 'internal',
        timestamp: 'Today, 10:55 GST',
        content:
          '[Internal Note] Context Keeper auto-linked TBO-77102 & TBO-77890 on creation. Supplier side thread confirms Hilton issued Credit Note #CN-44912. Ready for EM fast-track wallet posting if Treasury batch takes >1h.',
      },
      {
        id: 'MSG-103',
        authorName: 'Sarah Jenkins (TBO Ops)',
        authorRole: 'Ops Agent',
        type: 'external',
        timestamp: 'Today, 11:08 GST',
        content:
          'Hi Tariq — I have full visibility into your two previous tickets (TBO-77102 and TBO-77890) so you do not need to re-explain. We secured Credit Note #CN-44912 from Hilton Dubai and are expediting wallet settlement ahead of your Jan 18 LCD.',
      },
    ],
    timeline: [
      {
        id: 'TL-1',
        timestamp: '10:50 GST',
        actor: 'Context Keeper Agent',
        category: 'context',
        title: 'Linked 2 related tickets (TBO-77102, TBO-77890)',
        detail: 'Matched on Booking ID TBOH-88421 & agency Global Travel Co. (3rd contact in 14 days).',
      },
      {
        id: 'TL-2',
        timestamp: '10:50 GST',
        actor: 'Intent Classifier',
        category: 'intent',
        title: 'Classified intent: Refund Delay (0.96)',
        detail: 'Hybrid Rule + Fallback Classifier matched refund + wallet settlement pattern.',
      },
      {
        id: 'TL-3',
        timestamp: '10:50 GST',
        actor: 'Routing Agent',
        category: 'routing',
        title: 'Assigned to Sarah Jenkins (MENA P1 Queue)',
        detail: 'Region=MENA, Priority=P1, Agent Load=2/5, Rank=#1 in MENA Refund Specialty.',
      },
      {
        id: 'TL-4',
        timestamp: '10:51 GST',
        actor: 'SLA Sentinel',
        category: 'sla',
        title: 'Flagged SLA At-Risk (Driven by Jan 18 LCD)',
        detail: 'Calculated deadline = min(Std 24h, Check-in Jan 20 - 6h, LCD Jan 18 - 4h). 78% elapsed.',
      },
      {
        id: 'TL-5',
        timestamp: '11:02 GST',
        actor: 'Side-Thread Guard',
        category: 'side_convo',
        title: 'Verified explicit supplier recipients after transfer',
        detail: 'Retained nadia.billing@hilton-dubai.ae + added Sarah Jenkins without group reset.',
      },
    ],
  },

  // LINKED HISTORICAL TICKET #1 FOR TBOH-88421
  {
    id: 'TBO-77102',
    tboh: 'TBOH-88421',
    title: 'Refund not received',
    description:
      'Initial refund request for cancelled booking TBOH-88421 at Hilton Dubai Jumeirah ($4,850). Cancelled within free cancellation window; awaiting credit back to agency wallet.',
    agencyId: 'AGN-101',
    agencyName: 'Global Travel Co.',
    region: 'MENA',
    priority: 'P2',
    status: 'Resolved',
    intent: 'refund_delay',
    intentLabel: 'Refund Delay',
    checkInDate: 'Jan 20, 2025',
    lcdDate: 'Jan 18, 2025',
    createdAt: '9 days ago',
    ownerId: 'USR-OMAR',
    ownerName: 'Omar Al-Farsi',
    hotelOrSupplier: 'Hilton Dubai Jumeirah (Direct Connect)',
    bookingAmountUsd: 4850,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: ['TBO-77890', 'TBO-78421'],
        matchBasis: 'Same TBOH + Same Intent',
        summaryCardText: 'First ticket in a 3-ticket chain for TBOH-88421 (linked to TBO-77890 and TBO-78421).',
        agencyContacts14d: 3,
      },
      intentClassifier: {
        intent: 'refund_delay',
        label: 'Refund Delay',
        confidence: 0.94,
        method: 'High-Freq Travel Rule',
        matchedSignals: ['"refund request"', '"free cancellation window"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-OMAR',
        assignedAgentName: 'Omar Al-Farsi',
        queueName: 'MENA · Standard Refund Queue',
        region: 'MENA',
        agentLoadText: 'Load 3/5',
        agentRankText: 'Rank #2 in MENA',
        shiftWindow: '09:00–18:00 GST',
        auditReason: 'Assigned to Omar Al-Farsi: Region=MENA, Priority=P2, available in GST window.',
      },
      slaSentinel: {
        state: 'On Track',
        remainingText: 'Resolved within 18h SLA',
        drivingFactor: 'Standard Priority SLA',
        effectiveDeadline: 'Jan 10, 2025 · 18:00 GST',
        standardDeadline: 'Jan 10, 2025 · 18:00 GST',
        formulaExplanation: 'Resolved 9 days prior to Check-in/LCD window.',
        elapsedPercent: 45,
      },
      escalationAgent: {
        isEscalated: false,
        recommended: false,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 22,
        summaryText: 'No escalation required',
        reason: 'First contact; supplier credit request dispatched.',
        recommendedAction: 'Monitor supplier credit note response.',
      },
      insightMiner: {
        themes: ['#RefundDelay', '#PrematureTicketClosure'],
        primaryTheme: '#RefundDelay',
        suggestedBacklogId: 'PROD-219',
        suggestedBacklogTitle: 'Automated Supplier Refund Webhook & Settlement Ledger Sync',
        insightSummary: 'Ticket marked Resolved before wallet credit posted, causing follow-up contacts.',
      },
    },
    sideConversations: [],
    messages: [
      {
        id: 'MSG-77102-1',
        authorName: 'Tariq Al-Mansoor (Global Travel Co.)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: 'Jan 9, 2025',
        content: 'Please initiate the $4,850 refund for TBOH-88421.',
      },
      {
        id: 'MSG-77102-2',
        authorName: 'Omar Al-Farsi (TBO Ops)',
        authorRole: 'Ops Agent',
        type: 'external',
        timestamp: 'Jan 10, 2025',
        content: 'We have requested the credit note from Hilton Dubai and marked this ticket resolved. Funds will reflect in 3–5 business days.',
      },
    ],
    timeline: [
      {
        id: 'TL-77102-1',
        timestamp: 'Jan 9, 2025',
        actor: 'Context Keeper Agent',
        category: 'context',
        title: 'Created root TBOH-88421 case record',
        detail: 'Later linked to follow-up tickets TBO-77890 and TBO-78421.',
      },
    ],
  },

  // LINKED HISTORICAL TICKET #2 FOR TBOH-88421
  {
    id: 'TBO-77890',
    tboh: 'TBOH-88421',
    title: 'Refund status update',
    description:
      'Second follow-up on TBOH-88421 refund ($4,850). 5 days have passed since TBO-77102 was marked resolved, and the agency wallet still has not been credited.',
    agencyId: 'AGN-101',
    agencyName: 'Global Travel Co.',
    region: 'MENA',
    priority: 'P2',
    status: 'Closed',
    intent: 'refund_delay',
    intentLabel: 'Refund Delay',
    checkInDate: 'Jan 20, 2025',
    lcdDate: 'Jan 18, 2025',
    createdAt: '4 days ago',
    ownerId: 'USR-OMAR',
    ownerName: 'Omar Al-Farsi',
    hotelOrSupplier: 'Hilton Dubai Jumeirah (Direct Connect)',
    bookingAmountUsd: 4850,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: ['TBO-77102', 'TBO-78421'],
        matchBasis: 'Same TBOH + Same Intent',
        summaryCardText: 'Second contact in TBOH-88421 chain (linked to prior TBO-77102 and latest TBO-78421).',
        agencyContacts14d: 3,
      },
      intentClassifier: {
        intent: 'refund_delay',
        label: 'Refund Delay',
        confidence: 0.95,
        method: 'High-Freq Travel Rule',
        matchedSignals: ['"Refund status update"', '"wallet still has not been credited"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-OMAR',
        assignedAgentName: 'Omar Al-Farsi',
        queueName: 'MENA · Refund Follow-up Queue',
        region: 'MENA',
        agentLoadText: 'Load 4/5',
        agentRankText: 'Rank #2 in MENA',
        shiftWindow: '09:00–18:00 GST',
        auditReason: 'Routed to prior owner Omar Al-Farsi in MENA region.',
      },
      slaSentinel: {
        state: 'On Track',
        remainingText: 'Closed (Re-opened as TBO-78421)',
        drivingFactor: 'LCD Proximity',
        effectiveDeadline: 'Jan 15, 2025 · 18:00 GST',
        standardDeadline: 'Jan 15, 2025 · 18:00 GST',
        formulaExplanation: 'Closed pending supplier batch; triggered 3rd contact TBO-78421.',
        elapsedPercent: 100,
      },
      escalationAgent: {
        isEscalated: false,
        recommended: false,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 54,
        summaryText: 'No escalation triggered at time of closure',
        reason: 'Awaiting Hilton PMS credit batch.',
        recommendedAction: 'Escalate if not settled 24h prior to Jan 18 LCD.',
      },
      insightMiner: {
        themes: ['#RefundDelay', '#RepeatContact3x'],
        primaryTheme: '#RefundDelay',
        suggestedBacklogId: 'PROD-219',
        suggestedBacklogTitle: 'Automated Supplier Refund Webhook & Settlement Ledger Sync',
        insightSummary: 'Second contact on same TBOH proves need for automated wallet ledger status sync.',
      },
    },
    sideConversations: [],
    messages: [
      {
        id: 'MSG-77890-1',
        authorName: 'Tariq Al-Mansoor (Global Travel Co.)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: 'Jan 14, 2025',
        content: 'Still waiting on TBOH-88421 refund from ticket TBO-77102. Any update from Hilton finance?',
      },
    ],
    timeline: [
      {
        id: 'TL-77890-1',
        timestamp: 'Jan 14, 2025',
        actor: 'Context Keeper Agent',
        category: 'context',
        title: 'Linked to TBO-77102 via TBOH-88421',
        detail: 'Identified repeat contact from Global Travel Co.',
      },
    ],
  },

  // JOURNEY C & D TICKET: NEAR-LCD / CHECK-IN URGENCY + TRANSFERRED SUPPLIER SIDE CONVO
  {
    id: 'TBO-78435',
    tboh: 'TBOH-99210',
    title: 'Urgent LCD waiver & group suite block before today cutoff',
    description:
      'Saudi corporate delegation flight delayed by 6 hours. Need Atlantis The Palm to waive today’s 16:00 LCD penalty on 4 Imperial Suites ($11,200) and push check-in hold without auto-cancellation.',
    agencyId: 'AGN-102',
    agencyName: 'Gulf Horizon Holidays',
    region: 'MENA',
    priority: 'P1',
    status: 'Open',
    intent: 'cancellation_waiver',
    intentLabel: 'Cancellation / LCD Waiver',
    checkInDate: 'Jan 19, 2025',
    lcdDate: 'Jan 18, 2025 (In 2h 10m)',
    createdAt: '28 mins ago',
    ownerId: 'USR-SARAH',
    ownerName: 'Sarah Jenkins',
    hotelOrSupplier: 'Atlantis The Palm Dubai',
    bookingAmountUsd: 11200,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: ['TBO-78104'],
        matchBasis: 'Same Agency + Repeat Intent',
        summaryCardText:
          'Gulf Horizon Holidays had 1 prior LCD waiver request this month. High-value Gold tier booking ($11,200).',
        agencyContacts14d: 2,
      },
      intentClassifier: {
        intent: 'cancellation_waiver',
        label: 'Cancellation / LCD Waiver',
        confidence: 0.98,
        method: 'Rule + Fallback Model',
        matchedSignals: ['"LCD waiver"', '"today’s 16:00 LCD penalty"', '"without auto-cancellation"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-SARAH',
        assignedAgentName: 'Sarah Jenkins',
        queueName: 'MENA · Urgent Check-in / LCD Desk',
        region: 'MENA',
        agentLoadText: 'Load 2/5',
        agentRankText: 'Rank #1 in MENA',
        shiftWindow: '08:00–17:00 GST (Active)',
        auditReason:
          'Transferred from Omar Al-Farsi (Load 4/5) to Sarah Jenkins (Load 2/5, Rank #1 MENA) due to P1 LCD cutoff in 2h 10m.',
      },
      slaSentinel: {
        state: 'At-Risk',
        remainingText: '2h 10m to LCD Penalty',
        drivingFactor: 'LCD Proximity',
        effectiveDeadline: 'Jan 18, 2025 · 15:30 GST',
        standardDeadline: 'Jan 19, 2025 · 11:00 GST',
        formulaExplanation:
          'Effective SLA = LCD (16:00 GST) - 30m safety buffer → 86% of window consumed (CRITICAL AT-RISK).',
        elapsedPercent: 86,
        regionalCalendarFlag: 'KSA Weekend Shift Peak',
      },
      escalationAgent: {
        isEscalated: false,
        recommended: true,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 94,
        summaryText: 'Immediate EM Escalation Advised (Risk 94/100)',
        reason: '$11,200 penalty triggers in 2h 10m; requires EM contract override with Atlantis Revenue Director.',
        recommendedAction: 'Click "Escalate to EM" to route directly to Rajesh Mehta’s Escalation Queue.',
      },
      insightMiner: {
        themes: ['#LCDCutoffFriction', '#FlightDelayWaiver'],
        primaryTheme: '#LCDCutoffFriction',
        suggestedBacklogId: 'PROD-308',
        suggestedBacklogTitle: 'Pre-LCD 12h Auto-Hold & Supplier Waiver Fast-Track API',
        insightSummary: 'Manual supplier waiver chase within 3h of LCD creates high penalty exposure.',
      },
    },
    sideConversations: [
      {
        id: 'SC-905',
        subject: 'URGENT: TBOH-99210 24h LCD Penalty Waiver Request — Atlantis The Palm',
        partnerType: 'Supplier',
        partnerName: 'Atlantis The Palm VIP Reservations',
        recipients: [
          {
            name: 'Rami Khoury (Atlantis VIP Desk)',
            email: 'vip.desk@atlantisthepalm.com',
            role: 'Supplier',
            lockedOnTransfer: true,
          },
          {
            name: 'Sarah Jenkins',
            email: 'sarah.jenkins@tbo.com',
            role: 'Current Owner',
            lockedOnTransfer: true,
          },
          {
            name: 'Omar Al-Farsi',
            email: 'omar.alfarsi@tbo.com',
            role: 'Original Owner',
            lockedOnTransfer: true,
          },
        ],
        guardStatus: 'Preserved Across Transfer',
        guardAuditNote:
          'Ticket transferred from Omar Al-Farsi to Sarah Jenkins 15m ago. Explicit recipient list remained locked to vip.desk@atlantisthepalm.com + both owners.',
        transferCount: 1,
        messages: [
          {
            id: 'SCM-905-1',
            senderName: 'Omar Al-Farsi (TBO Ops)',
            senderRole: 'Original Owner',
            timestamp: 'Today, 10:15 GST',
            content:
              'Hi Rami, requesting a complimentary 24-hour LCD extension on TBOH-99210 (4 Imperial Suites) due to Saudia flight SV-554 delay.',
          },
          {
            id: 'SCM-905-2',
            senderName: 'Rami Khoury (Atlantis VIP Desk)',
            senderRole: 'Supplier',
            timestamp: 'Today, 10:42 GST',
            content:
              'We can hold the suites, but since occupancy is 96%, our Duty Manager needs a TBO Escalation Manager sign-off code before 15:30 GST.',
          },
        ],
      },
    ],
    messages: [
      {
        id: 'MSG-78435-1',
        authorName: 'Faisal Al-Harbi (Gulf Horizon Holidays)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: 'Today, 10:10 GST',
        content:
          'Urgent! Our VIP delegation flight is delayed. Please get Atlantis to waive the 16:00 LCD cancellation penalty on TBOH-99210 before auto-charge triggers.',
      },
    ],
    timeline: [
      {
        id: 'TL-78435-1',
        timestamp: '10:10 GST',
        actor: 'SLA Sentinel',
        category: 'sla',
        title: 'SLA deadline compressed by today’s 16:00 LCD',
        detail: 'Standard 24h SLA overridden by real-world LCD cutoff (86% elapsed → At-Risk).',
      },
      {
        id: 'TL-78435-2',
        timestamp: '10:45 GST',
        actor: 'Side-Thread Guard',
        category: 'side_convo',
        title: 'Recipient list protected during Omar → Sarah transfer',
        detail: 'Prevented group-email overwrite on active Atlantis VIP supplier thread.',
      },
    ],
  },

  // ALREADY IN ESCALATION MANAGER QUEUE (PROVES FIRST-CLASS ESCALATION QUEUE)
  {
    id: 'TBO-78419',
    tboh: 'TBOH-77304',
    title: 'Guest at reception: Bedbank inventory sync dropped confirmed PNR',
    description:
      'VIP family at Marina Bay Sands front desk right now. TBO voucher shows Confirmed (TBOH-77304), but supplier XML sync timed out and property has no reservation record. Immediate walk-in protection required.',
    agencyId: 'AGN-103',
    agencyName: 'Apex Pacific Tours',
    region: 'APAC',
    priority: 'P1',
    status: 'Escalated',
    intent: 'inventory_sync',
    intentLabel: 'Inventory Sync',
    checkInDate: 'Jan 18, 2025 (TODAY — Live Check-in)',
    lcdDate: 'Jan 16, 2025 (Passed)',
    createdAt: '52 mins ago',
    ownerId: 'USR-RAJESH',
    ownerName: 'Rajesh Mehta (EM)',
    hotelOrSupplier: 'Marina Bay Sands via Bedbank XML',
    bookingAmountUsd: 6400,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: ['TBO-78395'],
        matchBasis: 'Same Agency + Repeat Intent',
        summaryCardText:
          'Apex Pacific Tours (Platinum APAC) had 2 Bedbank XML latency tickets this week. High churn risk if guest is walked.',
        agencyContacts14d: 2,
      },
      intentClassifier: {
        intent: 'inventory_sync',
        label: 'Inventory Sync',
        confidence: 0.99,
        method: 'Rule + Fallback Model',
        matchedSignals: ['"inventory sync dropped"', '"confirmed PNR"', '"at reception"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-RAJESH',
        assignedAgentName: 'Rajesh Mehta (EM)',
        queueName: 'Escalation Manager · Live Check-in Bridge',
        region: 'APAC',
        agentLoadText: 'EM Duty Queue (2/6)',
        agentRankText: 'Duty Escalation Manager',
        shiftWindow: '24x7 Duty EM Bridge',
        auditReason:
          'First-class escalation executed by Priya Nair → transferred ownership & queue directly to Rajesh Mehta (Escalation Manager).',
      },
      slaSentinel: {
        state: 'Breached',
        remainingText: 'BREACHED (+18m past Check-in)',
        drivingFactor: 'Check-in Proximity',
        effectiveDeadline: 'Jan 18, 2025 · 11:00 SGT (Live Check-in)',
        standardDeadline: 'Jan 19, 2025 · 11:00 SGT',
        formulaExplanation: 'Check-in is TODAY (0h buffer) → Immediate breach alert on unconfirmed PNR.',
        elapsedPercent: 100,
      },
      escalationAgent: {
        isEscalated: true,
        recommended: true,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 99,
        summaryText: 'Escalated to Rajesh Mehta (EM Queue)',
        reason: 'Live guest at front desk with dropped supplier PNR; requires EM spot-buy authority.',
        recommendedAction: 'Authorize direct hotel credit card guarantee up to $7,000.',
        escalatedAt: '30 mins ago',
        escalatedBy: 'Priya Nair',
      },
      insightMiner: {
        themes: ['#InventorySync', '#BedbankTimeout', '#LiveCheckInDefect'],
        primaryTheme: '#InventorySync',
        suggestedBacklogId: 'BUG-402',
        suggestedBacklogTitle: 'Bedbank PNR Confirmation Retry Queue on Timeout',
        insightSummary: 'Linked directly to engineering P0 bug BUG-402 (XML async confirmation drop).',
      },
    },
    sideConversations: [
      {
        id: 'SC-910',
        subject: 'EMERGENCY SPOT-BUY GUARANTEE: TBOH-77304 Marina Bay Sands Front Desk',
        partnerType: 'Supplier',
        partnerName: 'Marina Bay Sands Duty Manager',
        recipients: [
          {
            name: 'Kelvin Tan (MBS Duty Mgr)',
            email: 'dutymanager@marinabaysands.com',
            role: 'Supplier',
            lockedOnTransfer: true,
          },
          {
            name: 'Rajesh Mehta (EM)',
            email: 'rajesh.em@tbo.com',
            role: 'Current Owner',
            lockedOnTransfer: true,
          },
          {
            name: 'Priya Nair',
            email: 'priya.nair@tbo.com',
            role: 'Original Owner',
            lockedOnTransfer: true,
          },
        ],
        guardStatus: 'Preserved Across Transfer',
        guardAuditNote:
          'Escalation transfer (Priya → Rajesh EM) retained MBS Duty Manager recipient and added EM owner automatically.',
        transferCount: 1,
        messages: [
          {
            id: 'SCM-910-1',
            senderName: 'Rajesh Mehta (Escalation Manager)',
            senderRole: 'Current Owner',
            timestamp: '15 mins ago',
            content:
              'Hi Kelvin, issuing TBO Corporate VCC authorization #AUTH-9910 for $6,400 right now so you can check the guest into Premier Room immediately.',
          },
        ],
      },
    ],
    messages: [
      {
        id: 'MSG-78419-1',
        authorName: 'Cheryl Lim (Apex Pacific Tours)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: '52 mins ago',
        content: 'EMERGENCY: Our client is standing at Marina Bay Sands lobby and the hotel says TBOH-77304 is not in their system!',
      },
      {
        id: 'MSG-78419-2',
        authorName: 'Rajesh Mehta (Escalation Manager)',
        authorRole: 'Escalation Manager',
        type: 'external',
        timestamp: '12 mins ago',
        content:
          'Hi Cheryl — this was escalated directly to my EM queue. I have spoken with MBS Duty Manager Kelvin Tan and issued a direct TBO Virtual Card payment guarantee. Your guests are being checked in now.',
      },
    ],
    timeline: [
      {
        id: 'TL-78419-1',
        timestamp: '52 mins ago',
        actor: 'SLA Sentinel',
        category: 'sla',
        title: 'Marked SLA BREACHED (Live Check-in Proximity)',
        detail: 'Check-in window active; bypassed standard 24h timer.',
      },
      {
        id: 'TL-78419-2',
        timestamp: '30 mins ago',
        actor: 'Escalation Agent',
        category: 'escalation',
        title: 'First-Class Escalation to Rajesh Mehta (EM)',
        detail: 'Escalated by Priya Nair. Reason: Live check-in PNR drop requiring EM VCC authority.',
      },
    ],
  },

  // TRIAGE (UNASSIGNED) TICKET TO DEMO SMART ROUTING ACCEPT/ASSIGN
  {
    id: 'TBO-78440',
    tboh: 'TBOH-65118',
    title: 'VIP honeymoon connecting rooms & kosher dietary guarantee',
    description:
      'Agency requests written confirmation from Four Seasons Milan for connecting Deluxe suites and kosher breakfast setup for booking TBOH-65118 ahead of Jan 24 check-in.',
    agencyId: 'AGN-104',
    agencyName: 'EuroVista B2B Travel',
    region: 'EUR',
    priority: 'P2',
    status: 'New',
    intent: 'special_request',
    intentLabel: 'Special Request',
    checkInDate: 'Jan 24, 2025',
    lcdDate: 'Jan 22, 2025',
    createdAt: '6 mins ago',
    ownerId: null,
    ownerName: 'Unassigned (Triage)',
    hotelOrSupplier: 'Four Seasons Milan',
    bookingAmountUsd: 5200,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: [],
        matchBasis: 'No Prior Match',
        summaryCardText: 'First contact for booking TBOH-65118 from EuroVista B2B Travel.',
        agencyContacts14d: 1,
      },
      intentClassifier: {
        intent: 'special_request',
        label: 'Special Request',
        confidence: 0.93,
        method: 'Rule + Fallback Model',
        matchedSignals: ['"connecting rooms"', '"dietary guarantee"', '"VIP honeymoon"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-LUCAS',
        assignedAgentName: 'Recommended: Lucas Meyer',
        queueName: 'EUR · VIP Special Requests Queue',
        region: 'EUR',
        agentLoadText: 'Load 1/5',
        agentRankText: 'Rank #1 in EUR (Special Requests)',
        shiftWindow: '08:00–17:00 CET (Active)',
        auditReason:
          'Recommended Lucas Meyer: Region=EUR matches EuroVista (Germany), lowest load (1/5), Rank #1 in EUR Special Requests, active in CET shift.',
      },
      slaSentinel: {
        state: 'On Track',
        remainingText: '19h 30m remaining',
        drivingFactor: 'Standard Priority SLA',
        effectiveDeadline: 'Jan 19, 2025 · 07:00 CET',
        standardDeadline: 'Jan 19, 2025 · 07:00 CET',
        formulaExplanation: 'Check-in is 6 days away (Jan 24); standard P2 24h SLA applies (18% elapsed).',
        elapsedPercent: 18,
      },
      escalationAgent: {
        isEscalated: false,
        recommended: false,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 15,
        summaryText: 'No escalation required',
        reason: '6 days to check-in; standard property liaison workflow.',
        recommendedAction: 'Apply recommended routing to Lucas Meyer.',
      },
      insightMiner: {
        themes: ['#SpecialRequest', '#PropertyRemarkAck'],
        primaryTheme: '#SpecialRequest',
        suggestedBacklogId: 'PROD-184',
        suggestedBacklogTitle: 'Direct Property Special-Remarks Two-Way Confirmation Ack',
        insightSummary: 'Shows demand for automated hotel remark confirmation badges in portal.',
      },
    },
    sideConversations: [],
    messages: [
      {
        id: 'MSG-78440-1',
        authorName: 'Hannah Fischer (EuroVista B2B Travel)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: '6 mins ago',
        content: 'Please confirm with Four Seasons Milan that rooms on TBOH-65118 are connecting and kosher meals are noted.',
      },
    ],
    timeline: [
      {
        id: 'TL-78440-1',
        timestamp: '6 mins ago',
        actor: 'Routing Agent',
        category: 'routing',
        title: 'Generated routing recommendation: Lucas Meyer (EUR)',
        detail: 'Awaiting 1-click Triage confirmation or auto-dispatch.',
      },
    ],
  },

  // ADDITIONAL GLOBAL TRAVEL CO TICKET (SO AGENCY VIEW HAS MULTIPLE CASES)
  {
    id: 'TBO-78411',
    tboh: 'TBOH-88904',
    title: 'Contracted B2B net rate mismatch on 5-night Doha invoice',
    description:
      'Booking TBOH-88904 billed at $310/night instead of our Q1 contracted GCC dynamic net rate of $265/night ($225 total variance). Requesting tariff adjustment before LCD Jan 21.',
    agencyId: 'AGN-101',
    agencyName: 'Global Travel Co.',
    region: 'MENA',
    priority: 'P2',
    status: 'Pending',
    intent: 'rate_discrepancy',
    intentLabel: 'Rate Discrepancy',
    checkInDate: 'Jan 23, 2025',
    lcdDate: 'Jan 21, 2025',
    createdAt: '3 hours ago',
    ownerId: 'USR-SARAH',
    ownerName: 'Sarah Jenkins',
    hotelOrSupplier: 'Mondrian Doha',
    bookingAmountUsd: 1550,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: [],
        matchBasis: 'No Prior Match',
        summaryCardText: 'First ticket for TBOH-88904. Agency Global Travel Co. has 4 total active/recent cases.',
        agencyContacts14d: 4,
      },
      intentClassifier: {
        intent: 'rate_discrepancy',
        label: 'Rate Discrepancy',
        confidence: 0.95,
        method: 'High-Freq Travel Rule',
        matchedSignals: ['"net rate mismatch"', '"contracted GCC dynamic net rate"'],
      },
      routingAgent: {
        assignedAgentId: 'USR-SARAH',
        assignedAgentName: 'Sarah Jenkins',
        queueName: 'MENA · Commercial Tariff Queue',
        region: 'MENA',
        agentLoadText: 'Load 2/5',
        agentRankText: 'Rank #1 in MENA',
        shiftWindow: '08:00–17:00 GST (Active)',
        auditReason: 'Assigned to Sarah Jenkins: Region=MENA, Specialty=Rate Discrepancy, Load 2/5.',
      },
      slaSentinel: {
        state: 'On Track',
        remainingText: '14h 10m remaining',
        drivingFactor: 'Standard Priority SLA',
        effectiveDeadline: 'Jan 19, 2025 · 02:00 GST',
        standardDeadline: 'Jan 19, 2025 · 02:00 GST',
        formulaExplanation: 'LCD is Jan 21 (3 days away); standard P2 SLA active (41% elapsed).',
        elapsedPercent: 41,
      },
      escalationAgent: {
        isEscalated: false,
        recommended: false,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: 31,
        summaryText: 'No escalation required',
        reason: 'Standard B2B tariff sheet reconciliation underway.',
        recommendedAction: 'Verify GCC promo code mapping.',
      },
      insightMiner: {
        themes: ['#TariffMismatch', '#DynamicMarkupDrift'],
        primaryTheme: '#TariffMismatch',
        suggestedBacklogId: 'BUG-512',
        suggestedBacklogTitle: 'Dynamic Currency & Contracted Markup Parity Validator',
        insightSummary: 'Tagged #TariffMismatch for commercial pricing engine audit.',
      },
    },
    sideConversations: [],
    messages: [
      {
        id: 'MSG-78411-1',
        authorName: 'Tariq Al-Mansoor (Global Travel Co.)',
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: '3 hours ago',
        content: 'Attached our Q1 GCC tariff sheet showing $265/night for Mondrian Doha on TBOH-88904.',
      },
    ],
    timeline: [
      {
        id: 'TL-78411-1',
        timestamp: '3 hours ago',
        actor: 'Intent Classifier',
        category: 'intent',
        title: 'Classified intent: Rate Discrepancy (0.95)',
        detail: 'Matched tariff variance signals.',
      },
    ],
  },
];

export const THEME_AGGREGATES: ThemeAggregate[] = [
  {
    tag: '#RefundDelay',
    label: 'Supplier Refund & Wallet Settlement Lag',
    intent: 'refund_delay',
    weeklyCount: 42,
    trendText: '+28% vs last week',
    severity: 'Critical',
    backlogId: 'PROD-219',
    backlogTitle: 'Automated Supplier Refund Webhook & Settlement Ledger Sync',
    backlogStatus: 'In Sprint',
    rootCauseSummary:
      'Tickets are marked Resolved when supplier credit notes are requested rather than when funds settle into agency wallets, causing 2.8x repeat contacts per TBOH.',
    sampleTicketIds: ['TBO-78421', 'TBO-77102', 'TBO-77890'],
  },
  {
    tag: '#InventorySync',
    label: 'Bedbank XML Confirmation Timeout / Dropped PNR',
    intent: 'inventory_sync',
    weeklyCount: 27,
    trendText: '+14% vs last week',
    severity: 'Critical',
    backlogId: 'BUG-402',
    backlogTitle: 'Bedbank PNR Confirmation Retry Queue on Timeout',
    backlogStatus: 'In Sprint',
    rootCauseSummary:
      'Async XML supplier callbacks exceeding 15s drop hotel PNR mapping while issuing a Confirmed TBO voucher, surfacing at live guest check-in.',
    sampleTicketIds: ['TBO-78419'],
  },
  {
    tag: '#LCDCutoffFriction',
    label: 'Last-Minute LCD Penalty Waiver Bottlenecks',
    intent: 'cancellation_waiver',
    weeklyCount: 19,
    trendText: '+9% vs last week',
    severity: 'High',
    backlogId: 'PROD-308',
    backlogTitle: 'Pre-LCD 12h Auto-Hold & Supplier Waiver Fast-Track API',
    backlogStatus: 'Triaged',
    rootCauseSummary:
      'Agencies request flight-delay waivers within 4 hours of LCD cutoff; traditional FIFO queues miss the penalty deadline without travel-aware SLA compression.',
    sampleTicketIds: ['TBO-78435'],
  },
  {
    tag: '#TariffMismatch',
    label: 'Contracted B2B Net Rate vs Portal Markup Variance',
    intent: 'rate_discrepancy',
    weeklyCount: 14,
    trendText: '-5% vs last week',
    severity: 'Medium',
    backlogId: 'BUG-512',
    backlogTitle: 'Dynamic Currency & Contracted Markup Parity Validator',
    backlogStatus: 'Triaged',
    rootCauseSummary:
      'Regional seasonal promo overrides occasionally fail to inherit tier-specific Platinum/Gold net rate discounts.',
    sampleTicketIds: ['TBO-78411'],
  },
  {
    tag: '#SpecialRequest',
    label: 'Property Special Remarks Two-Way Confirmation',
    intent: 'special_request',
    weeklyCount: 11,
    trendText: 'Stable',
    severity: 'Medium',
    backlogId: 'PROD-184',
    backlogTitle: 'Direct Property Special-Remarks Two-Way Confirmation Ack',
    backlogStatus: 'Proposed',
    rootCauseSummary:
      'Agencies open manual tickets to verify connecting rooms or dietary remarks because one-way GDS remarks lack a property acknowledgement badge.',
    sampleTicketIds: ['TBO-78440'],
  },
];

/**
 * Deterministic rule + lightweight scoring engine that computes all 6 Agent Outputs
 * immediately when a new ticket is created in the demo.
 */
export function buildNewTicketWithOutputs(
  input: {
    title: string;
    description: string;
    agencyId: string;
    tboh: string;
    priority: Priority;
    manualIntent?: IntentCode | 'auto';
    checkInDate: string;
    lcdDate: string;
    hotelOrSupplier: string;
     urgentSlaSim?: boolean;
  },
  existingTickets: Ticket[]
): Ticket {
  const agency = AGENCIES.find((a) => a.id === input.agencyId) || AGENCIES[0];
  const combinedText = `${input.title} ${input.description}`.toLowerCase();

  // 1. Intent Classifier Output
  let detectedIntent: IntentCode = 'refund_delay';
  let matchedSignals: string[] = [];
  let confidence = 0.91;
  let method: 'Rule + Fallback Model' | 'High-Freq Travel Rule' | 'Human Override' = 'Rule + Fallback Model';

  if (input.manualIntent && input.manualIntent !== 'auto') {
    detectedIntent = input.manualIntent;
    method = 'Human Override';
    confidence = 1.0;
    matchedSignals = ['Explicitly selected by creator + validated against text'];
  } else {
    let bestHits = 0;
    (Object.keys(INTENT_TAXONOMY) as IntentCode[]).forEach((code) => {
      const meta = INTENT_TAXONOMY[code];
      const hits = meta.keywords.filter((kw) => combinedText.includes(kw));
      if (hits.length > bestHits) {
        bestHits = hits.length;
        detectedIntent = code;
        matchedSignals = hits.map((h) => `"${h}"`);
      }
    });
    if (bestHits > 0) {
      confidence = Math.min(0.98, 0.89 + bestHits * 0.03);
      method = bestHits >= 2 ? 'High-Freq Travel Rule' : 'Rule + Fallback Model';
    } else {
      matchedSignals = ['Semantic fallback classification'];
      confidence = 0.86;
    }
  }

  const intentMeta = INTENT_TAXONOMY[detectedIntent];

  // 2. Context Keeper Output (Match by TBOH or Same Agency + Intent)
  const sameTboh = existingTickets.filter(
    (t) => t.tboh.trim().toUpperCase() === input.tboh.trim().toUpperCase()
  );
  const sameAgencyAndIntent = existingTickets.filter(
    (t) => t.agencyId === agency.id && t.intent === detectedIntent && !sameTboh.some((s) => s.id === t.id)
  );
  const linkedTickets = [...sameTboh, ...sameAgencyAndIntent].slice(0, 4);
  const linkedIds = linkedTickets.map((t) => t.id);

  const matchBasis =
    sameTboh.length > 0 && sameTboh.some((t) => t.intent === detectedIntent)
      ? 'Same TBOH + Same Intent'
      : sameTboh.length > 0
      ? 'Same TBOH'
      : sameAgencyAndIntent.length > 0
      ? 'Same Agency + Repeat Intent'
      : 'No Prior Match';

  const summaryCardText =
    linkedIds.length > 0
      ? `${agency.name} has ${linkedIds.length} linked historical ticket(s) (${linkedIds.join(', ')}) matched via ${matchBasis} on ${input.tboh}.`
      : `First recorded ticket on ${input.tboh} for ${agency.name}. Shared Context Layer initialized.`;

  // 3. Routing Agent Output (Region + Specialty + Load + Ranking)
  const candidates = OPS_AGENTS.filter((a) => a.role === 'Ops Agent' && a.available);
  const regionalCandidates = candidates.filter((a) => a.region === agency.region);
  const pool = regionalCandidates.length > 0 ? regionalCandidates : candidates;

  const sortedPool = [...pool].sort((a, b) => {
    const aSpec = a.specialties.includes(detectedIntent) ? 1 : 0;
    const bSpec = b.specialties.includes(detectedIntent) ? 1 : 0;
    if (bSpec !== aSpec) return bSpec - aSpec;
    if (a.currentLoad !== b.currentLoad) return a.currentLoad - b.currentLoad;
    return a.ranking - b.ranking;
  });

  const chosenAgent = sortedPool[0] || OPS_AGENTS[0];

  // 4. SLA Sentinel Output
  const isAtRisk = input.urgentSlaSim || input.priority === 'P1' || sameTboh.length >= 2;
  const slaState = isAtRisk ? 'At-Risk' : 'On Track';

  const newId = `TBO-${78445 + existingTickets.length}`;

  return {
    id: newId,
    tboh: input.tboh.toUpperCase(),
    title: input.title,
    description: input.description,
    agencyId: agency.id,
    agencyName: agency.name,
    region: agency.region,
    priority: input.priority,
    status: 'Open',
    intent: detectedIntent,
    intentLabel: intentMeta.label,
    checkInDate: input.checkInDate || 'Jan 20, 2025',
    lcdDate: input.lcdDate || 'Jan 18, 2025',
    createdAt: 'Just now',
    ownerId: chosenAgent.id,
    ownerName: chosenAgent.name,
    hotelOrSupplier: input.hotelOrSupplier || 'Hilton Dubai Jumeirah',
    bookingAmountUsd: 3900,
    agentOutputs: {
      contextKeeper: {
        linkedTicketIds: linkedIds,
        matchBasis,
        summaryCardText,
        agencyContacts14d: linkedIds.length + 1,
      },
      intentClassifier: {
        intent: detectedIntent,
        label: intentMeta.label,
        confidence,
        method,
        matchedSignals,
      },
      routingAgent: {
        assignedAgentId: chosenAgent.id,
        assignedAgentName: chosenAgent.name,
        queueName: `${agency.region} · ${input.priority} ${intentMeta.label} Queue`,
        region: agency.region,
        agentLoadText: `Load ${chosenAgent.currentLoad}/${chosenAgent.maxLoad}`,
        agentRankText: `Rank #${chosenAgent.ranking} in ${agency.region}`,
        shiftWindow: chosenAgent.shiftWindow,
        auditReason: `Assigned to ${chosenAgent.name}: Region=${agency.region} matches ${agency.name}, Priority=${input.priority}, Load=${chosenAgent.currentLoad}/${chosenAgent.maxLoad}, Rank #${chosenAgent.ranking} in ${intentMeta.label}.`,
      },
      slaSentinel: {
        state: slaState,
        remainingText: isAtRisk ? '3h 15m to LCD Cutoff' : '21h 45m remaining',
        drivingFactor: isAtRisk ? 'LCD Proximity' : 'Standard Priority SLA',
        effectiveDeadline: `${input.lcdDate || 'Jan 18, 2025'} · 16:00`,
        standardDeadline: '24h Standard Window',
        formulaExplanation: isAtRisk
          ? `Effective SLA = min(Std_SLA, CheckIn - 6h, LCD - 4h) → Compressed by ${input.lcdDate} LCD proximity (76% elapsed).`
          : 'Standard priority SLA window active; Check-in and LCD are beyond 48h buffer.',
        elapsedPercent: isAtRisk ? 76 : 22,
      },
      escalationAgent: {
        isEscalated: false,
        recommended: isAtRisk,
        escalationManagerId: 'USR-RAJESH',
        escalationManagerName: 'Rajesh Mehta (EM)',
        riskScore: isAtRisk ? 85 : 24,
        summaryText: isAtRisk ? 'EM Escalation Recommended' : 'No escalation required',
        reason: isAtRisk
          ? `High urgency (${input.priority}) with approaching LCD (${input.lcdDate}) and ${linkedIds.length} prior linked contact(s).`
          : 'Within standard operational parameters.',
        recommendedAction: isAtRisk
          ? 'Escalate to Rajesh Mehta (EM) if supplier does not confirm within 30 mins.'
          : 'Proceed with standard resolution workflow.',
      },
      insightMiner: {
        themes: [intentMeta.defaultTheme, linkedIds.length > 0 ? '#RepeatContact' : '#FirstTouch'],
        primaryTheme: intentMeta.defaultTheme,
        suggestedBacklogId: intentMeta.backlogId,
        suggestedBacklogTitle: intentMeta.backlogTitle,
        insightSummary: `Mapped conversation signals to ${intentMeta.defaultTheme} (${intentMeta.backlogId}).`,
      },
    },
    sideConversations: [],
    messages: [
      {
        id: `MSG-${Date.now()}`,
        authorName: `${agency.name} Desk`,
        authorRole: 'Agency Requester',
        type: 'external',
        timestamp: 'Just now',
        content: input.description,
      },
    ],
    timeline: [
      {
        id: `TL-${Date.now()}-1`,
        timestamp: 'Just now',
        actor: 'Context Keeper Agent',
        category: 'context',
        title:
          linkedIds.length > 0
            ? `Linked ${linkedIds.length} related ticket(s) (${linkedIds.join(', ')})`
            : `Initialized context record for ${input.tboh}`,
        detail: summaryCardText,
      },
      {
        id: `TL-${Date.now()}-2`,
        timestamp: 'Just now',
        actor: 'Intent Classifier',
        category: 'intent',
        title: `Classified intent: ${intentMeta.label} (${confidence.toFixed(2)})`,
        detail: `Method: ${method}. Signals: ${matchedSignals.join(', ')}`,
      },
      {
        id: `TL-${Date.now()}-3`,
        timestamp: 'Just now',
        actor: 'Routing Agent',
        category: 'routing',
        title: `Assigned to ${chosenAgent.name} (${agency.region})`,
        detail: `Region=${agency.region}, Load=${chosenAgent.currentLoad}/${chosenAgent.maxLoad}, Rank #${chosenAgent.ranking}.`,
      },
      {
        id: `TL-${Date.now()}-4`,
        timestamp: 'Just now',
        actor: 'SLA Sentinel',
        category: 'sla',
        title: `SLA Status: ${slaState} (Check-in: ${input.checkInDate}, LCD: ${input.lcdDate})`,
        detail: isAtRisk ? 'Compressed deadline due to LCD proximity.' : 'Standard SLA clock started.',
      },
    ],
  };
}
