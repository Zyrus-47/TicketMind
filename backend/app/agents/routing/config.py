"""Configurable deterministic weights and queue settings for the Routing Agent."""

from __future__ import annotations

from dataclasses import dataclass
import os


@dataclass(frozen=True)
class RoutingConfig:
    """Weighted scoring configuration (weights sum to 1.0)."""

    weight_region: float = 0.40
    weight_priority: float = 0.25
    weight_availability: float = 0.20
    weight_rank: float = 0.15

    # Soft penalty when an eligible agent is in a different region (not an exclusion).
    region_mismatch_score: float = 0.35

    # Priority compatibility split between priority capability and skill/intent match.
    priority_base_capability_score: float = 0.80
    priority_skill_match_score: float = 1.00

    # Availability factor split between presence state and remaining capacity ratio.
    availability_available_factor: float = 1.00
    availability_busy_factor: float = 0.50

    # Low-score or cross-region threshold that flags human review.
    human_review_score_threshold: float = 0.65

    def validate(self) -> None:
        total = round(
            self.weight_region
            + self.weight_priority
            + self.weight_availability
            + self.weight_rank,
            4,
        )
        if abs(total - 1.0) > 0.001:
            raise ValueError(f"Routing weights must sum to 1.0, got {total}.")


def get_routing_config() -> RoutingConfig:
    cfg = RoutingConfig(
        weight_region=float(os.getenv("ROUTING_WEIGHT_REGION", "0.40")),
        weight_priority=float(os.getenv("ROUTING_WEIGHT_PRIORITY", "0.25")),
        weight_availability=float(os.getenv("ROUTING_WEIGHT_AVAILABILITY", "0.20")),
        weight_rank=float(os.getenv("ROUTING_WEIGHT_RANK", "0.15")),
        region_mismatch_score=float(os.getenv("ROUTING_REGION_MISMATCH_SCORE", "0.35")),
    )
    cfg.validate()
    return cfg
