import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FastForward,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { ApiResumeWorkflowRequest, LiveAgentKey, LiveNodeStatus } from '../api/types';
import { LIVE_AGENT_KEYS, LiveWorkflowState, useLiveStore } from '../store/useLiveStore';
import { MOTION_TRANSITIONS, THEME_TOKENS } from '../theme/tokens';
import { SkeletonBlock } from './ui/Primitives';
import { StreamingText } from './ui/StreamingText';

const AGENT_STREAMING_LABELS: Record<LiveAgentKey, string> = {
  context_keeper: 'Retrieving customer profile, booking & linked ticket history',
  intent_classifier: 'Classifying travel intent & validating extracted booking IDs',
  investigation: 'Auditing bookings, payments, cancellations & supplier threads',
  routing_agent: 'Scoring eligible regional agents (40/25/20/15 weights)',
  sla_sentinel: 'Evaluating UTC base SLA, check-in & LCD travel buffers',
};

const StreamingAgentLoader: React.FC<{ agentKey: LiveAgentKey; lines?: number }> = ({
  agentKey,
  lines = 3,
}) => (
  <div data-testid={`agent-loading-${agentKey}`} className="space-y-2.5">
    <div className="flex items-center gap-2 text-[11px] text-primary">
      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot shrink-0" />
      <span className="truncate">
        {AGENT_STREAMING_LABELS[agentKey]}
        <span className="inline-block ml-0.5 text-primary animate-stream-cursor">▍</span>
      </span>
    </div>
    <SkeletonBlock lines={lines} />
  </div>
);

const AGENT_META: Record<LiveAgentKey, { name: string; subtitle: string }> = {
  context_keeper: {
    name: 'Context Keeper',
    subtitle: 'Customer, booking & ticket history',
  },
  intent_classifier: {
    name: 'Intent Classifier',
    subtitle: 'Category, entities & confidence',
  },
  investigation: {
    name: 'Investigation Agent',
    subtitle: 'Verified DB records & root cause',
  },
  routing_agent: {
    name: 'Routing Agent',
    subtitle: '40/25/20/15 deterministic scoring',
  },
  sla_sentinel: {
    name: 'SLA Sentinel',
    subtitle: 'Check-in/LCD clock & escalation',
  },
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  } catch {
    return iso;
  }
}

const LiveStatusBadge: React.FC<{ status: LiveNodeStatus }> = ({ status }) => {
  const styles: Record<LiveNodeStatus, string> = {
    idle: 'bg-app text-muted border-subtle',
    pending: 'bg-app text-secondary border-subtle',
    running: 'bg-elevated text-primary border-strong',
    completed: 'bg-success-bg text-success-text border-success-border',
    skipped: 'bg-app text-muted border-subtle',
    failed: 'bg-danger-bg text-danger-text border-danger-border',
  };

  const labels: Record<LiveNodeStatus, string> = {
    idle: 'Idle',
    pending: 'Pending',
    running: 'Running',
    completed: 'Completed',
    skipped: 'Skipped',
    failed: 'Failed',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-btn border text-[10px] font-medium ${styles[status]}`}
    >
      {status === 'running' && (
        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot" />
      )}
      <span>{labels[status]}</span>
    </span>
  );
};

export interface LiveAgentPanesProps {
  mode?: 'live' | 'demo';
  workflowOverride?: LiveWorkflowState;
  onResumeOverride?: (payload: ApiResumeWorkflowRequest) => void | Promise<void>;
  onRecoverOverride?: () => void | Promise<void>;
  onSkipStream?: () => void;
  animateText?: boolean;
  streamRunId?: number;
}

export const LiveAgentPanes: React.FC<LiveAgentPanesProps> = ({
  mode = 'live',
  workflowOverride,
  onResumeOverride,
  onRecoverOverride,
  onSkipStream,
  animateText = false,
  streamRunId = 0,
}) => {
  const liveWorkflow = useLiveStore((s) => s.workflow);
  const liveRecover = useLiveStore((s) => s.recoverWorkflowState);
  const liveResume = useLiveStore((s) => s.resumeLiveWorkflow);

  const workflow = workflowOverride ?? liveWorkflow;
  const recoverWorkflowState = onRecoverOverride ?? liveRecover;
  const resumeLiveWorkflow = onResumeOverride ?? liveResume;
  const isDemo = mode === 'demo';

  const [collapsed, setCollapsed] = useState<Record<LiveAgentKey, boolean>>({
    context_keeper: false,
    intent_classifier: false,
    investigation: false,
    routing_agent: false,
    sla_sentinel: false,
  });

  // Approval form state (only used when workflow.pendingApprovals is non-empty)
  const [operatorName, setOperatorName] = useState('Elena Rostova');
  const [approvalReason, setApprovalReason] = useState('');
  const [applyRouting, setApplyRouting] = useState(true);
  const [applyEscalation, setApplyEscalation] = useState(false);
  const [overrideAgentId, setOverrideAgentId] = useState('');

  const hasRoutingApproval = workflow.pendingApprovals.some(
    (a) => a.action_type === 'apply_routing'
  );
  const hasEscalationApproval = workflow.pendingApprovals.some(
    (a) => a.action_type === 'apply_escalation'
  );

  useEffect(() => {
    setApplyRouting(hasRoutingApproval);
    setApplyEscalation(hasEscalationApproval);
    setOverrideAgentId('');
    if (hasRoutingApproval || hasEscalationApproval) {
      setApprovalReason('Verified agent evidence and approved recommended operational action.');
    }
  }, [workflow.threadId, hasRoutingApproval, hasEscalationApproval]);

  const toggle = (key: LiveAgentKey) =>
    setCollapsed((c) => ({ ...c, [key]: !c[key] }));

  const nodeErrorFor = (key: LiveAgentKey) =>
    workflow.errors.find((e) => e.node === key) || null;

  const renderContextBody = () => {
    const status = workflow.nodeStatuses.context_keeper;
    const out = workflow.outputs.context_keeper;
    const err = nodeErrorFor('context_keeper');

    if (status === 'running') return <StreamingAgentLoader agentKey="context_keeper" lines={3} />;
    if (status === 'failed' && err) {
      return (
        <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text">
          {err.error_type}: {err.message}
        </div>
      );
    }
    if (!out) {
      return (
        <p className="text-xs text-muted">
          {status === 'pending'
            ? 'Waiting to inspect customer, booking, and historical ticket context...'
            : status === 'skipped'
            ? 'Skipped during workflow execution.'
            : 'Click "Run AI Workflow" to retrieve live customer and booking context.'}
        </p>
      );
    }

    return (
      <div className="space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded bg-app border border-subtle text-[10px] text-secondary">
            {out.repeat_contact ? 'Repeat contact' : 'First contact'}
          </span>
          {out.related_ticket_ids.map((id) => (
            <span
              key={id}
              className="px-2 py-0.5 rounded bg-app border border-subtle font-mono text-[10px] text-primary tabular-nums"
            >
              {id}
            </span>
          ))}
        </div>

        <div className="space-y-1.5">
          <p className="text-primary leading-relaxed">
            <StreamingText
              text={out.customer_summary}
              animate={animateText}
              runKey={streamRunId}
            />
          </p>
          <p className="text-secondary leading-relaxed">
            <StreamingText
              text={out.booking_summary}
              animate={animateText}
              runKey={streamRunId}
            />
          </p>
          <p className="text-[11px] text-secondary leading-relaxed">
            <StreamingText
              text={out.previous_issue_summary}
              animate={animateText}
              runKey={streamRunId}
            />
          </p>
        </div>

        {out.important_context.length > 0 && (
          <ul className="space-y-1 pt-1 border-t border-subtle text-[11px] text-secondary">
            {out.important_context.map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        )}

        {out.missing_information.length > 0 && (
          <div className="p-2 rounded-card bg-warn-bg border border-warn-border text-[11px] text-warn-text">
            Missing info: {out.missing_information.join(' · ')}
          </div>
        )}
      </div>
    );
  };

  const renderIntentBody = () => {
    const status = workflow.nodeStatuses.intent_classifier;
    const out = workflow.outputs.intent_classifier;
    const err = nodeErrorFor('intent_classifier');

    if (status === 'running') return <StreamingAgentLoader agentKey="intent_classifier" lines={3} />;
    if (status === 'failed' && err) {
      return (
        <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text">
          {err.error_type}: {err.message}
        </div>
      );
    }
    if (!out) {
      return (
        <p className="text-xs text-muted">
          {status === 'pending'
            ? 'Queued after Context Keeper...'
            : status === 'skipped'
            ? 'Skipped because upstream LLM step failed.'
            : 'Awaiting intent classification.'}
        </p>
      );
    }

    return (
      <div className="space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-elevated border border-subtle text-primary font-semibold">
              {out.intent}
            </span>
            <span className="px-2 py-0.5 rounded bg-app border border-subtle text-[11px] text-secondary">
              {out.priority}
            </span>
          </div>
          <span className="font-mono text-[11px] text-secondary tabular-nums">
            Confidence {(out.confidence * 100).toFixed(0)}%
          </span>
        </div>

        <p className="text-[11px] text-secondary leading-relaxed">
          <StreamingText
            text={out.reasoning_summary}
            animate={animateText}
            runKey={streamRunId}
          />
        </p>

        <div className="p-2.5 rounded-card bg-app border border-subtle space-y-1 text-[11px]">
          <div className="text-[10px] uppercase tracking-wider text-muted">
            Verified extracted entities
          </div>
          <div className="flex justify-between">
            <span className="text-secondary">Booking ID</span>
            <span className="font-mono text-primary">
              {out.extracted_entities.booking_id || 'None'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-secondary">Supplier</span>
            <span className="text-primary">
              {out.extracted_entities.supplier_name || 'None'}
            </span>
          </div>
          {out.extracted_entities.payment_reference && (
            <div className="flex justify-between">
              <span className="text-secondary">Payment Ref</span>
              <span className="font-mono text-primary">
                {out.extracted_entities.payment_reference}
              </span>
            </div>
          )}
        </div>

        {out.requires_human_review && (
          <div className="px-2.5 py-1.5 rounded-card bg-warn-bg border border-warn-border text-[11px] text-warn-text">
            Flagged for human review (low confidence or unverified booking identifier).
          </div>
        )}
      </div>
    );
  };

  const renderInvestigationBody = () => {
    const status = workflow.nodeStatuses.investigation;
    const out = workflow.outputs.investigation;
    const err = nodeErrorFor('investigation');

    if (status === 'running') return <StreamingAgentLoader agentKey="investigation" lines={4} />;
    if (status === 'failed' && err) {
      return (
        <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text">
          {err.error_type}: {err.message}
        </div>
      );
    }
    if (!out) {
      return (
        <p className="text-xs text-muted">
          {status === 'pending'
            ? 'Queued after Context Keeper & Intent Classification...'
            : status === 'skipped'
            ? 'Skipped because required Context or Intent outputs were unavailable.'
            : 'Awaiting PostgreSQL investigation.'}
        </p>
      );
    }

    const badgeStyle: Record<string, string> = {
      verified: 'bg-success-bg text-success-text border-success-border',
      pending: 'bg-warn-bg text-warn-text border-warn-border',
      discrepancy: 'bg-danger-bg text-danger-text border-danger-border',
      unavailable: 'bg-app text-muted border-subtle',
    };

    return (
      <div className="space-y-3 text-xs">
        <p className="text-primary leading-relaxed">
          <StreamingText
            text={out.issue_summary}
            animate={animateText}
            runKey={streamRunId}
          />
        </p>

        {/* Structured Findings */}
        {out.findings.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider text-muted">
              Investigation findings
            </div>
            {out.findings.map((f, idx) => (
              <div
                key={`${f.area}-${idx}`}
                className="p-2.5 rounded-card bg-app border border-subtle space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase text-[10px] font-semibold text-primary">
                    {f.area}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                        badgeStyle[f.status] || 'bg-app text-secondary border-subtle'
                      }`}
                    >
                      {f.status}
                    </span>
                    <span className="text-[10px] text-muted tabular-nums">
                      {(f.confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-secondary leading-relaxed">
                  <StreamingText
                    text={f.finding}
                    animate={animateText}
                    runKey={streamRunId}
                  />
                </p>
                {f.evidence_ids.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {f.evidence_ids.map((eid) => (
                      <span
                        key={eid}
                        className="px-1.5 py-0.5 rounded bg-surface border border-subtle font-mono text-[10px] text-secondary"
                      >
                        {eid}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Clearly Distinguished: Verified DB Facts vs AI Hypothesis */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div className="p-2.5 rounded-card bg-app border border-subtle space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-success-text font-medium">
              Verified DB evidence ({out.evidence.length})
            </div>
            {out.evidence.length === 0 ? (
              <p className="text-[11px] text-muted">No verified database evidence recorded.</p>
            ) : (
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {out.evidence.slice(0, 6).map((ev, idx) => (
                  <div
                    key={`${ev.record_id}-${ev.field}-${idx}`}
                    className="text-[10px] font-mono text-secondary"
                  >
                    {ev.source_table}.{ev.record_id}.{ev.field} ={' '}
                    <span className="text-primary">{ev.observed_value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-2.5 rounded-card bg-app border border-subtle space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-warn-text font-medium">
              AI root-cause hypothesis
            </div>
            <p className="text-[11px] text-secondary leading-relaxed">
              <StreamingText
                text={out.root_cause_hypothesis}
                animate={animateText}
                runKey={streamRunId}
              />
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderRoutingBody = () => {
    const status = workflow.nodeStatuses.routing_agent;
    const out = workflow.outputs.routing_agent;
    const err = nodeErrorFor('routing_agent');

    if (status === 'running') return <StreamingAgentLoader agentKey="routing_agent" lines={3} />;
    if (status === 'failed' && err) {
      return (
        <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text">
          {err.error_type}: {err.message}
        </div>
      );
    }
    if (!out) {
      return (
        <p className="text-xs text-muted">
          {status === 'pending'
            ? 'Runs in parallel with SLA Sentinel...'
            : 'Awaiting deterministic routing calculation.'}
        </p>
      );
    }

    const topCandidate = out.candidate_agents[0];

    return (
      <div className="space-y-2.5 text-xs">
        <div className="p-2.5 rounded-card bg-app border border-subtle space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-secondary">Recommended owner</span>
            <span className="font-semibold text-primary">
              {out.recommended_agent_name || 'Fallback Queue'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-secondary">Queue</span>
            <span className="text-primary">{out.recommended_queue}</span>
          </div>
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="text-secondary">Routing score</span>
            <span className="font-mono text-primary">{out.routing_score.toFixed(2)}</span>
          </div>
        </div>

        {topCandidate && (
          <div className="space-y-1 text-[11px] tabular-nums">
            <div className="flex justify-between border-b border-subtle py-0.5">
              <span className="text-secondary">Region (40%)</span>
              <span className="text-primary">{topCandidate.factors.region_weighted.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-b border-subtle py-0.5">
              <span className="text-secondary">Priority & skill (25%)</span>
              <span className="text-primary">
                {topCandidate.factors.priority_weighted.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between border-b border-subtle py-0.5">
              <span className="text-secondary">Availability (20%)</span>
              <span className="text-primary">
                {topCandidate.factors.availability_weighted.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-secondary">Agent rank (15%)</span>
              <span className="text-primary">{topCandidate.factors.rank_weighted.toFixed(2)}</span>
            </div>
          </div>
        )}

        <p className="text-[11px] text-secondary leading-relaxed">
          <StreamingText
            text={out.reasoning}
            animate={animateText}
            runKey={streamRunId}
          />
        </p>
        <div className="text-[10px] text-muted tabular-nums">
          {out.candidate_agents.length} eligible · {out.excluded_agents.length} excluded
        </div>
      </div>
    );
  };

  const renderSlaBody = () => {
    const status = workflow.nodeStatuses.sla_sentinel;
    const out = workflow.outputs.sla_sentinel;
    const err = nodeErrorFor('sla_sentinel');

    if (status === 'running') return <StreamingAgentLoader agentKey="sla_sentinel" lines={3} />;
    if (status === 'failed' && err) {
      return (
        <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text">
          {err.error_type}: {err.message}
        </div>
      );
    }
    if (!out) {
      return (
        <p className="text-xs text-muted">
          {status === 'pending'
            ? 'Runs in parallel with Routing Agent...'
            : 'Awaiting UTC SLA deadline evaluation.'}
        </p>
      );
    }

    const barColor =
      out.sla_status === 'breached'
        ? 'bg-danger-text'
        : out.sla_status === 'at_risk'
        ? 'bg-warn-text'
        : 'bg-success-text';

    const statusBadge =
      out.sla_status === 'breached'
        ? 'bg-danger-bg text-danger-text border-danger-border'
        : out.sla_status === 'at_risk'
        ? 'bg-warn-bg text-warn-text border-warn-border'
        : 'bg-success-bg text-success-text border-success-border';

    return (
      <div className="space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${statusBadge}`}>
            {out.sla_status.replace('_', ' ')} · {out.hours_remaining}h
          </span>
          <span className="text-[11px] font-mono text-secondary">
            Source: {out.deadline_source}
          </span>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-secondary tabular-nums">
            <span>SLA window elapsed</span>
            <span>{out.elapsed_percentage.toFixed(1)}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-app border border-subtle overflow-hidden">
            <div
              className={`h-full transition-all duration-normal ${barColor}`}
              style={{ width: `${Math.min(100, Math.max(0, out.elapsed_percentage))}%` }}
            />
          </div>
        </div>

        <div className="p-2 rounded-card bg-app border border-subtle space-y-1 text-[11px] tabular-nums">
          <div className="flex justify-between">
            <span className="text-secondary">Final deadline</span>
            <span className="text-primary">{formatDateTime(out.final_deadline)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-secondary">Base SLA</span>
            <span className="text-secondary">{formatDateTime(out.base_deadline)}</span>
          </div>
          {out.travel_deadline && (
            <div className="flex justify-between">
              <span className="text-secondary">Travel buffer</span>
              <span className="text-secondary">{formatDateTime(out.travel_deadline)}</span>
            </div>
          )}
        </div>

        <p className="text-[11px] text-secondary leading-relaxed">
          <StreamingText
            text={out.reason}
            animate={animateText}
            runKey={streamRunId}
          />
        </p>

        {out.escalation_recommended && (
          <div className="p-2 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text space-y-0.5">
            <div className="font-semibold">
              Escalation recommended: {out.escalation.escalation_level} →{' '}
              {out.escalation.recommended_queue}
            </div>
            <div>
              <StreamingText
                text={out.escalation.suggested_next_action}
                animate={animateText}
                runKey={streamRunId}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCard = (key: LiveAgentKey, body: React.ReactNode) => {
    const meta = AGENT_META[key];
    const status = workflow.nodeStatuses[key];
    const retries = workflow.retryCounts[key] || 0;

    return (
      <div
        key={key}
        data-testid={`agent-panel-${key}`}
        className="flex flex-col rounded-card bg-surface border border-strong overflow-hidden"
      >
        <div className="h-[38px] px-3.5 border-b border-subtle bg-elevated flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-primary shrink-0">{meta.name}</span>
            <span className="text-[11px] text-secondary truncate hidden sm:inline">
              · {meta.subtitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {retries > 0 && (
              <span className="text-[10px] text-warn-text tabular-nums">
                {retries} retry
              </span>
            )}
            <LiveStatusBadge status={status} />
            <button
              type="button"
              onClick={() => toggle(key)}
              aria-label={`Toggle ${meta.name}`}
              className="text-secondary hover:text-primary p-0.5"
            >
              {collapsed[key] ? (
                <ChevronDown size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              ) : (
                <ChevronUp size={14} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
              )}
            </button>
          </div>
        </div>
        {!collapsed[key] && (
          <motion.div
            key={`${key}-${status}`}
            initial={{ opacity: 0.4, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_TRANSITIONS.micro}
            className="p-3.5"
          >
            {body}
          </motion.div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
      {/* Workflow Execution Status & Recovery Banners */}
      {(workflow.threadId || workflow.workflowError || workflow.workflowNotice) && (
        <div className="rounded-card bg-surface border border-subtle p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-primary">
                {isDemo ? 'Demo Mode · Precomputed 5-Agent Workflow' : 'LangGraph Workflow'}
              </span>
              {workflow.threadId && (
                <span className="font-mono text-[11px] text-secondary truncate">
                  {workflow.threadId}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isDemo && (
                <span className="px-2 py-0.5 rounded bg-warn-bg border border-warn-border text-[10px] font-medium text-warn-text">
                  Precomputed Static Output
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-elevated border border-subtle text-[11px] text-primary inline-flex items-center gap-1.5">
                {workflow.isStreaming && (
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-agent-dot" />
                )}
                <span>{workflow.workflowStatus.replace('_', ' ')}</span>
              </span>
              {isDemo && workflow.isStreaming && onSkipStream && (
                <button
                  type="button"
                  onClick={onSkipStream}
                  className="px-2 py-0.5 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-[11px] text-primary inline-flex items-center gap-1"
                >
                  <FastForward size={11} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                  <span>Skip</span>
                </button>
              )}
              {!isDemo && workflow.threadId && (
                <button
                  type="button"
                  onClick={() => void recoverWorkflowState()}
                  className="px-2 py-0.5 rounded-btn bg-btn hover:bg-hover-strong border border-subtle text-[11px] text-primary inline-flex items-center gap-1"
                >
                  <RefreshCw size={11} strokeWidth={THEME_TOKENS.icon.strokeWidth} />
                  <span>Sync state</span>
                </button>
              )}
            </div>
          </div>

          {workflow.isStreaming && (() => {
            const doneCount = LIVE_AGENT_KEYS.filter(
              (k) => workflow.nodeStatuses[k] === 'completed'
            ).length;
            const runningCount = LIVE_AGENT_KEYS.filter(
              (k) => workflow.nodeStatuses[k] === 'running'
            ).length;
            const pct = Math.min(
              95,
              Math.max(12, Math.round(((doneCount + runningCount * 0.4) / 5) * 100))
            );
            return (
              <div data-testid="workflow-stream-progress" className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-secondary tabular-nums">
                  <span>Streaming multi-agent pipeline ({doneCount}/5 agents completed)</span>
                  <span>{pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-app border border-subtle overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-slow"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {workflow.sseDisconnected && (
            <div className="p-2.5 rounded-card bg-warn-bg border border-warn-border text-[11px] text-warn-text flex items-center justify-between gap-2">
              <span>
                SSE stream disconnected ({workflow.disconnectMessage || 'connection lost'}). State can
                be recovered without restarting.
              </span>
              {workflow.threadId && (
                <button
                  type="button"
                  onClick={() => void recoverWorkflowState()}
                  className="px-2.5 py-1 rounded-btn bg-surface border border-warn-border text-primary shrink-0"
                >
                  Recover workflow
                </button>
              )}
            </div>
          )}

          {workflow.workflowNotice && (
            <div className="p-2 rounded-card bg-app border border-subtle text-[11px] text-secondary">
              {workflow.workflowNotice}
            </div>
          )}

          {workflow.workflowError && (
            <div className="p-2.5 rounded-card bg-danger-bg border border-danger-border text-[11px] text-danger-text flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{workflow.workflowError}</span>
            </div>
          )}

          {workflow.workflowStatus === 'partial_failure' && workflow.errorSummary && (
            <div className="p-2.5 rounded-card bg-warn-bg border border-warn-border text-[11px] text-warn-text">
              Partial workflow completion — preserved successful agent outputs. Issues:{' '}
              {workflow.errorSummary}
            </div>
          )}
        </div>
      )}

      {/* HUMAN APPROVAL PANEL — Shown ONLY when actions are genuinely pending approval */}
      {workflow.workflowStatus === 'awaiting_approval' &&
        workflow.pendingApprovals.length > 0 && (
          <div
            data-testid="human-approval-panel"
            className="rounded-card bg-elevated border border-strong p-4 space-y-3 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert size={16} className="text-warn-text shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-primary">
                    {isDemo
                      ? 'Simulated human approval (Demo Mode)'
                      : 'Human approval required before applying changes'}
                  </h3>
                  <p className="text-[11px] text-secondary">
                    {isDemo
                      ? 'Simulated approval gate in local browser state only. Approving or rejecting updates Demo Mode state without calling FastAPI or PostgreSQL.'
                      : 'Workflow paused at checkpoint. No ownership transfer, escalation, or external message has occurred yet.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {workflow.pendingApprovals.map((item, idx) => (
                <div
                  key={`${item.action_type}-${idx}`}
                  className="p-2.5 rounded-card bg-surface border border-subtle space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-primary">{item.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-app border border-subtle text-[10px] text-secondary font-mono">
                      {item.action_type}
                    </span>
                  </div>
                  <p className="text-[11px] text-secondary">{item.reason}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="space-y-1 text-[11px] text-secondary">
                <span>Operator name</span>
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-btn bg-app border border-subtle text-xs text-primary"
                />
              </label>

              {hasRoutingApproval && (
                <label className="space-y-1 text-[11px] text-secondary">
                  <span>Override agent ID (optional)</span>
                  <input
                    type="text"
                    value={overrideAgentId}
                    onChange={(e) => setOverrideAgentId(e.target.value)}
                    placeholder="Leave blank to accept recommended"
                    className="w-full px-2.5 py-1.5 rounded-btn bg-app border border-subtle text-xs text-primary placeholder:text-muted"
                  />
                </label>
              )}
            </div>

            <label className="block space-y-1 text-[11px] text-secondary">
              <span>Decision reason (recorded in audit timeline)</span>
              <input
                type="text"
                value={approvalReason}
                onChange={(e) => setApprovalReason(e.target.value)}
                placeholder="Enter approval or rejection rationale..."
                className="w-full px-2.5 py-1.5 rounded-btn bg-app border border-subtle text-xs text-primary placeholder:text-muted"
              />
            </label>

            <div className="flex flex-wrap items-center gap-4 text-[11px] text-primary">
              {hasRoutingApproval && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyRouting}
                    onChange={(e) => setApplyRouting(e.target.checked)}
                  />
                  <span>Apply routing assignment</span>
                </label>
              )}
              {hasEscalationApproval && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyEscalation}
                    onChange={(e) => setApplyEscalation(e.target.checked)}
                  />
                  <span>Apply escalation to Escalation Manager</span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={workflow.isResuming || !operatorName.trim() || !approvalReason.trim()}
                onClick={() =>
                  void resumeLiveWorkflow({
                    decision: 'reject',
                    operator_name: operatorName.trim(),
                    reason: approvalReason.trim(),
                  })
                }
                className="px-3 py-1.5 rounded-btn bg-surface hover:bg-hover text-secondary hover:text-primary border border-subtle text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <XCircle size={13} />
                <span>{isDemo ? 'Reject (Demo)' : 'Reject'}</span>
              </button>
              <button
                type="button"
                disabled={workflow.isResuming || !operatorName.trim() || !approvalReason.trim()}
                onClick={() =>
                  void resumeLiveWorkflow({
                    decision: 'approve',
                    operator_name: operatorName.trim(),
                    reason: approvalReason.trim(),
                    apply_routing: hasRoutingApproval ? applyRouting : false,
                    apply_escalation: hasEscalationApproval ? applyEscalation : false,
                    override_agent_id: overrideAgentId.trim() || null,
                  })
                }
                className="px-3.5 py-1.5 rounded-btn bg-btn-primary text-btn-primary-text hover:opacity-90 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <CheckCircle2 size={13} />
                <span>
                  {workflow.isResuming
                    ? 'Applying...'
                    : isDemo
                    ? 'Simulate Approve (Demo)'
                    : 'Approve & resume'}
                </span>
              </button>
            </div>
          </div>
        )}

      {/* Applied Actions / Rejection Result Banner */}
      {workflow.appliedActions.length > 0 && (
        <div
          data-testid="applied-actions-banner"
          className={`rounded-card p-3 border text-xs space-y-1 ${
            workflow.workflowStatus === 'rejected'
              ? 'bg-surface border-subtle text-secondary'
              : 'bg-success-bg border-success-border text-success-text'
          }`}
        >
          <div className="font-semibold">
            {workflow.workflowStatus === 'rejected'
              ? isDemo
                ? 'Simulated rejection recorded (Demo Mode · local only)'
                : 'Recommendations rejected and recorded'
              : isDemo
              ? 'Simulated actions applied (Demo Mode · local only)'
              : 'Approved actions applied'}
          </div>
          {workflow.appliedActions.map((act, idx) => (
            <div key={idx} className="text-[11px] font-mono">
              {act.action_type}: {act.status}
              {typeof act.details.assigned_agent_name === 'string'
                ? ` -> ${act.details.assigned_agent_name}`
                : ''}
              {typeof act.details.escalated_to_user_name === 'string'
                ? ` -> ${act.details.escalated_to_user_name}`
                : ''}
              {typeof act.details.preserved_supplier_recipients === 'number'
                ? ` (${act.details.preserved_supplier_recipients} supplier recipient(s) preserved)`
                : ''}
            </div>
          ))}
        </div>
      )}

      {/* 5 Agent Cards Layout: Row 1 (Context + Intent), Row 2 (Investigation full width), Row 3 (Routing + SLA parallel pair) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {renderCard('context_keeper', renderContextBody())}
        {renderCard('intent_classifier', renderIntentBody())}
      </div>

      {renderCard('investigation', renderInvestigationBody())}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {renderCard('routing_agent', renderRoutingBody())}
        {renderCard('sla_sentinel', renderSlaBody())}
      </div>
    </div>
  );
};
