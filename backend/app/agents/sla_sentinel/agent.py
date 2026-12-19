"""Deterministic SLA Sentinel & Escalation Recommendation engine (zero LLM calls)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.agents.context_keeper.schemas import ContextKeeperOutput
from app.agents.investigation.schemas import FindingStatus, InvestigationOutput
from app.agents.shared.utils import dedupe_preserve_order, ensure_utc
from app.agents.sla_sentinel.config import SlaConfig, get_sla_config
from app.agents.sla_sentinel.schemas import (
    DeadlineSource,
    EscalationLevel,
    EscalationRecommendation,
    SlaOutput,
    SlaStatus,
)
from app.models import Booking, Ticket


class SlaSentinelAgent:
    """Computes travel-aware UTC SLA deadlines and deterministic escalation recommendations."""

    agent_name = "sla_sentinel"
    model_name = "deterministic-sla-v1"

    def __init__(self, *, config: SlaConfig | None = None) -> None:
        self.config = config or get_sla_config()

    def _build_escalation(
        self,
        *,
        ticket: Ticket,
        sla_status: SlaStatus,
        hours_to_check_in: float | None,
        hours_to_lcd: float | None,
        context_output: ContextKeeperOutput | None,
        investigation_output: InvestigationOutput | None,
    ) -> EscalationRecommendation:
        cfg = self.config
        reasons: list[str] = []

        is_critical = ticket.priority == "Critical"
        is_breached = sla_status == SlaStatus.BREACHED
        is_at_risk = sla_status == SlaStatus.AT_RISK
        imminent_check_in = (
            hours_to_check_in is not None and hours_to_check_in <= cfg.imminent_check_in_hours
        )
        imminent_lcd = hours_to_lcd is not None and hours_to_lcd <= cfg.imminent_lcd_hours
        is_repeat = bool(context_output and context_output.repeat_contact)
        has_discrepancy = bool(
            investigation_output
            and any(f.status == FindingStatus.DISCREPANCY for f in investigation_output.findings)
        )

        if is_critical:
            reasons.append("Ticket priority is Critical.")
        if is_breached:
            reasons.append("SLA deadline has been breached.")
        elif is_at_risk:
            reasons.append(f"SLA window is At Risk (>= {cfg.at_risk_threshold_pct:.0f}% elapsed).")
        if imminent_check_in and hours_to_check_in is not None:
            reasons.append(f"Booking check-in is imminent ({hours_to_check_in:.1f}h remaining).")
        if imminent_lcd and hours_to_lcd is not None:
            reasons.append(f"Last Cancellation Date (LCD) cutoff is imminent ({hours_to_lcd:.1f}h remaining).")
        if is_repeat:
            reasons.append("Customer has repeat prior contacts on related ticket history.")
        if has_discrepancy:
            reasons.append("Investigation Agent identified verified data/financial discrepancies.")

        if not reasons:
            return EscalationRecommendation(
                recommended=False,
                escalation_level=EscalationLevel.NONE,
                recommended_queue=f"{ticket.region} Standard Operations",
                reasons=[],
                suggested_next_action="Continue normal handling within the active regional queue.",
                requires_human_approval=True,
            )

        if is_breached and (is_critical or imminent_check_in or imminent_lcd):
            level = EscalationLevel.EXECUTIVE_BRIDGE
            queue = f"{ticket.region} Executive Escalation Bridge"
            next_action = (
                "Seek immediate Escalation Manager approval to take ownership, contact supplier "
                "duty desk, and issue an emergency guarantee or waiver."
            )
        elif (
            is_breached
            or is_critical
            or imminent_check_in
            or imminent_lcd
            or (is_at_risk and (is_repeat or has_discrepancy))
        ):
            level = EscalationLevel.TIER_2_EM
            queue = f"{ticket.region} Escalation Manager Queue"
            next_action = (
                "Submit for Escalation Manager approval via POST /api/agents/escalate/{ticket_id}/apply "
                "and prioritize supplier/finance sign-off before cutoff."
            )
        else:
            level = EscalationLevel.TIER_1_LEAD
            queue = f"{ticket.region} Ops Lead Review Queue"
            next_action = (
                "Flag for Ops Lead review to unblock pending dependencies and prevent SLA breach."
            )

        return EscalationRecommendation(
            recommended=True,
            escalation_level=level,
            recommended_queue=queue,
            reasons=reasons,
            suggested_next_action=next_action,
            requires_human_approval=True,
        )

    def run(
        self,
        db: Session,
        ticket: Ticket,
        *,
        booking: Booking | None = None,
        context_output: ContextKeeperOutput | None = None,
        investigation_output: InvestigationOutput | None = None,
        now: datetime | None = None,
    ) -> SlaOutput:
        """Compute deterministic UTC SLA deadlines, status, and escalation recommendation."""
        cfg = self.config
        now_utc = ensure_utc(now) or datetime.now(timezone.utc)
        created_utc = ensure_utc(ticket.created_at) or now_utc

        if booking is None and ticket.booking_id:
            booking = db.get(Booking, ticket.booking_id)

        base_hours = cfg.hours_for_priority(ticket.priority)
        base_deadline = created_utc + timedelta(hours=base_hours)

        missing_info: list[str] = []
        travel_candidates: list[tuple[datetime, DeadlineSource]] = []
        hours_to_check_in: float | None = None
        hours_to_lcd: float | None = None

        if booking is None:
            missing_info.append(
                "No booking record linked to ticket; check-in and LCD travel buffers could not be applied."
            )
        else:
            check_in_utc = ensure_utc(booking.check_in_date)
            lcd_utc = ensure_utc(booking.last_cancellation_date)

            if check_in_utc is not None:
                hours_to_check_in = round((check_in_utc - now_utc).total_seconds() / 3600.0, 2)
                travel_candidates.append(
                    (
                        check_in_utc - timedelta(hours=cfg.check_in_buffer_hours),
                        DeadlineSource.CHECK_IN,
                    )
                )
            else:
                missing_info.append("Booking check_in_date is missing.")

            if lcd_utc is not None:
                hours_to_lcd = round((lcd_utc - now_utc).total_seconds() / 3600.0, 2)
                travel_candidates.append(
                    (
                        lcd_utc - timedelta(hours=cfg.lcd_buffer_hours),
                        DeadlineSource.LCD,
                    )
                )
            else:
                missing_info.append("Booking last_cancellation_date (LCD) is missing.")

        travel_deadline: datetime | None = None
        travel_source: DeadlineSource | None = None
        if travel_candidates:
            # Earliest travel deadline wins; tie-breaks deterministically by source order.
            travel_deadline, travel_source = min(travel_candidates, key=lambda pair: pair[0])

        if travel_deadline is not None and travel_source is not None and travel_deadline < base_deadline:
            final_deadline = travel_deadline
            deadline_source = travel_source
        else:
            final_deadline = base_deadline
            deadline_source = DeadlineSource.BASE_SLA

        hours_remaining = round((final_deadline - now_utc).total_seconds() / 3600.0, 2)
        total_window_sec = (final_deadline - created_utc).total_seconds()
        elapsed_sec = max(0.0, (now_utc - created_utc).total_seconds())

        if now_utc > final_deadline:
            sla_status = SlaStatus.BREACHED
            elapsed_percentage = 100.0
        elif total_window_sec <= 0:
            sla_status = SlaStatus.BREACHED
            elapsed_percentage = 100.0
        else:
            elapsed_percentage = round(min(100.0, (elapsed_sec / total_window_sec) * 100.0), 2)
            if elapsed_percentage >= cfg.at_risk_threshold_pct:
                sla_status = SlaStatus.AT_RISK
            else:
                sla_status = SlaStatus.ON_TRACK

        escalation = self._build_escalation(
            ticket=ticket,
            sla_status=sla_status,
            hours_to_check_in=hours_to_check_in,
            hours_to_lcd=hours_to_lcd,
            context_output=context_output,
            investigation_output=investigation_output,
        )

        # Build clear human-readable reason
        if deadline_source == DeadlineSource.LCD:
            source_desc = f"LCD cutoff ({cfg.lcd_buffer_hours:g}h buffer)"
        elif deadline_source == DeadlineSource.CHECK_IN:
            source_desc = f"check-in proximity ({cfg.check_in_buffer_hours:g}h buffer)"
        else:
            source_desc = f"standard {ticket.priority} SLA ({base_hours:g}h)"

        if sla_status == SlaStatus.BREACHED:
            reason = f"SLA breached by {abs(hours_remaining):.2f}h; governed by {source_desc}."
        elif sla_status == SlaStatus.AT_RISK:
            reason = (
                f"SLA at risk ({elapsed_percentage:.1f}% elapsed, {hours_remaining:.2f}h remaining); "
                f"governed by {source_desc}."
            )
        else:
            reason = (
                f"SLA on track ({elapsed_percentage:.1f}% elapsed, {hours_remaining:.2f}h remaining); "
                f"governed by {source_desc}."
            )

        requires_human_review = (
            sla_status in {SlaStatus.AT_RISK, SlaStatus.BREACHED}
            or escalation.recommended
            or len(missing_info) > 0
        )

        return SlaOutput(
            ticket_id=ticket.id,
            sla_status=sla_status,
            base_deadline=base_deadline,
            travel_deadline=travel_deadline,
            final_deadline=final_deadline,
            hours_remaining=hours_remaining,
            deadline_source=deadline_source,
            elapsed_percentage=elapsed_percentage,
            escalation_recommended=escalation.recommended,
            reason=reason,
            escalation=escalation,
            missing_information=dedupe_preserve_order(missing_info),
            requires_human_review=requires_human_review,
        )
