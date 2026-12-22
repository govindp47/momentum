"""Pure Stride domain rules and calculations.

This module contains business rules that do not require repositories,
frameworks, or application services.
"""

from __future__ import annotations

from datetime import date, datetime
from math import isfinite

from momentum.stride.domain.enums import (
    AchievementCondition,
    CountChapterMode,
    JourneyStatus,
    MilestoneStatus,
    TrackingMethod,
)
from momentum.stride.domain.errors import (
    InvalidDuration,
    InvalidLifecycleTransition,
    InvalidMilestoneState,
    InvalidProgressValue,
    InvalidTarget,
    JourneyArchived,
    JourneyCompleted,
    JourneyNotStarted,
    JourneyPaused,
    MilestoneNotBelongingToJourney,
    ValidationError,
)
from momentum.stride.domain.models import Journey, Milestone

# ── Lifecycle transitions ─────────────────────────────────────────────────────


_ALLOWED_TRANSITIONS: dict[JourneyStatus, frozenset[JourneyStatus]] = {
    JourneyStatus.PLANNED: frozenset({JourneyStatus.ACTIVE}),
    JourneyStatus.ACTIVE: frozenset(
        {
            JourneyStatus.PAUSED,
            JourneyStatus.ARCHIVED,
        }
    ),
    JourneyStatus.PAUSED: frozenset({JourneyStatus.ACTIVE, JourneyStatus.ARCHIVED}),
    JourneyStatus.COMPLETED: frozenset({JourneyStatus.ARCHIVED}),
    JourneyStatus.ARCHIVED: frozenset(
        {
            JourneyStatus.PAUSED,
            JourneyStatus.COMPLETED,
        }
    ),
}


def validate_lifecycle_transition(
    current: JourneyStatus,
    requested: JourneyStatus,
) -> None:
    """Raise if the requested lifecycle transition is not allowed."""
    if requested not in _ALLOWED_TRANSITIONS[current]:
        raise InvalidLifecycleTransition(
            current=current.value,
            requested=requested.value,
        )


def lifecycle_timestamp(stamp: datetime) -> datetime:
    """Keep the action's local day and offset at progress-event precision."""
    return (stamp if stamp.utcoffset() is not None else stamp.astimezone()).replace(microsecond=0)


# ── Journey validation ────────────────────────────────────────────────────────


MAX_JOURNEY_NAME_LENGTH = 200


def validate_journey_name(name: str) -> str:
    """Validate and normalize a journey name.

    Returns the normalized name so callers can persist the exact
    validated representation.
    """
    normalized = name.strip()

    if not normalized:
        raise ValidationError(
            "name",
            "Journey name must not be empty.",
        )

    if len(normalized) > MAX_JOURNEY_NAME_LENGTH:
        raise ValidationError(
            "name",
            f"Journey name must be {MAX_JOURNEY_NAME_LENGTH} characters or fewer.",
        )

    return normalized


def validate_milestone_name(name: str) -> str:
    """Validate and normalize a milestone name."""
    normalized = name.strip()

    if not normalized:
        raise InvalidMilestoneState("Milestone name cannot be empty.")

    if len(normalized) > 200:
        raise InvalidMilestoneState("Milestone name cannot exceed 200 characters.")

    return normalized


def validate_target_value(
    value: float,
    method: TrackingMethod,
) -> None:
    """Validate a journey target value.

    Count and milestone targets represent discrete completions and must
    therefore be whole numbers.
    """
    if not isfinite(value) or value <= 0:
        raise InvalidTarget(f"Target value must be greater than zero; got {value}.")

    if method in (TrackingMethod.COUNT, TrackingMethod.MILESTONE) and value != int(value):
        raise InvalidTarget(f"{method.value.capitalize()} journey target must be a whole number.")


def validate_journey_dates(
    start_date: date,
    target_date: date | None,
) -> None:
    """Validate journey date configuration."""
    if target_date is None:
        return

    if target_date <= start_date:
        raise ValidationError(
            "target_date",
            "Target date must be after the start date.",
        )


def validate_unit(
    unit: str | None,
    method: TrackingMethod,
) -> str | None:
    """Validate and normalize a journey unit.

    Quantity and duration journeys require a unit.
    Count and milestone journeys may omit one.
    """
    normalized = unit.strip() if unit is not None else None

    if method in (TrackingMethod.QUANTITY, TrackingMethod.DURATION) and not normalized:
        raise ValidationError(
            "unit",
            f"{method.value.capitalize()} journeys must specify a unit.",
        )

    return normalized or None


def validate_quick_add_values(
    values: tuple[float, ...] | list[float] | None,
    method: TrackingMethod,
) -> tuple[float, ...]:
    """Validate reusable quantity logging amounts."""
    if not values:
        return ()

    if method != TrackingMethod.QUANTITY:
        raise ValidationError(
            "quick_add_values",
            "Quick-add values are only available for quantity journeys.",
        )

    if len(values) > 6:
        raise ValidationError(
            "quick_add_values",
            "A journey can have at most 6 quick-add values.",
        )

    normalized: list[float] = []
    for value in values:
        if not isfinite(value) or value <= 0:
            raise ValidationError(
                "quick_add_values",
                "Every quick-add value must be greater than zero.",
            )
        numeric = float(value)
        if numeric not in normalized:
            normalized.append(numeric)

    return tuple(normalized)


def validate_count_chapters(
    *,
    method: TrackingMethod,
    target_value: float,
    mode: CountChapterMode | None,
    chapter_names: list[str] | None,
    chapter_blueprint: str | None,
) -> tuple[CountChapterMode | None, list[str], str | None]:
    """Validate and normalize a count journey's chapter configuration."""
    if method != TrackingMethod.COUNT:
        if mode is not None or chapter_names or chapter_blueprint:
            raise ValidationError(
                "chapters",
                "Chapters are only available for count journeys.",
            )
        return None, [], None

    resolved_mode = mode
    if resolved_mode is None:
        resolved_mode = CountChapterMode.INDIVIDUAL if chapter_names else CountChapterMode.REPEATING

    if resolved_mode == CountChapterMode.INDIVIDUAL:
        if chapter_blueprint and chapter_blueprint.strip():
            raise ValidationError(
                "chapter_blueprint",
                "Individual chapter journeys cannot also use a repeating title.",
            )

        normalized = [validate_milestone_name(name) for name in chapter_names or []]
        expected = int(target_value)
        if len(normalized) != expected:
            raise ValidationError(
                "chapter_names",
                f"Provide exactly {expected} chapter name(s), one for every count.",
            )
        return resolved_mode, normalized, None

    if chapter_names:
        raise ValidationError(
            "chapter_names",
            "Repeating chapter journeys use one blueprint title, not individual names.",
        )

    normalized_blueprint = (chapter_blueprint or "Progress").strip()
    if not normalized_blueprint:
        raise ValidationError(
            "chapter_blueprint",
            "A repeating count journey must have a chapter title.",
        )
    if len(normalized_blueprint) > 200:
        raise ValidationError(
            "chapter_blueprint",
            "Chapter title must be 200 characters or fewer.",
        )
    return resolved_mode, [], normalized_blueprint


def validate_achievement_text(title: str, description: str) -> tuple[str, str]:
    normalized_title = title.strip()
    normalized_description = description.strip()

    if not normalized_title:
        raise ValidationError("achievements", "Achievement title must not be empty.")
    if len(normalized_title) > 100:
        raise ValidationError(
            "achievements",
            "Achievement title must be 100 characters or fewer.",
        )
    if len(normalized_description) > 500:
        raise ValidationError(
            "achievements",
            "Achievement description must be 500 characters or fewer.",
        )
    return normalized_title, normalized_description


def validate_achievement(
    *,
    title: str,
    description: str,
    condition: AchievementCondition,
    threshold: float,
    target_value: float,
    tracking_method: TrackingMethod,
) -> tuple[str, str]:
    """Validate a custom achievement definition and normalize its text."""
    normalized_title, normalized_description = validate_achievement_text(title, description)
    if not isfinite(threshold) or threshold <= 0:
        raise ValidationError("achievements", "Achievement threshold must be positive.")
    if condition == AchievementCondition.TOTAL_PROGRESS and threshold > target_value:
        raise ValidationError(
            "achievements",
            "A total-progress achievement cannot exceed the journey target.",
        )
    if condition == AchievementCondition.STREAK_DAYS and threshold != int(threshold):
        raise ValidationError(
            "achievements",
            "A consistency achievement must use a whole number of days.",
        )
    if (
        condition == AchievementCondition.SINGLE_LOG
        and tracking_method == TrackingMethod.COUNT
        and threshold > 1
    ):
        raise ValidationError(
            "achievements",
            "A count journey's single-log achievement cannot exceed one count.",
        )

    return normalized_title, normalized_description


# ── Progress validation ──────────────────────────────────────────────────────


def validate_progress_value(
    value: float,
    method: TrackingMethod,
) -> None:
    """Validate a primary numeric progress value.

    COUNT journeys always contribute exactly one unit per event.
    QUANTITY journeys accept any positive value.
    DURATION journeys use ``duration_seconds`` instead and therefore
    do not use this value for their primary progress contribution.
    """
    if method == TrackingMethod.COUNT:
        if value != 1.0:
            raise InvalidProgressValue(
                "Count journeys accept exactly 1 per event (each completion counts once)."
            )
        return

    if method == TrackingMethod.QUANTITY:
        if not isfinite(value) or value <= 0:
            raise InvalidProgressValue(f"Quantity value must be greater than zero; got {value}.")
        return

    if method == TrackingMethod.DURATION:
        raise InvalidProgressValue("Duration journeys use duration_seconds instead of value.")

    if method == TrackingMethod.MILESTONE:
        raise InvalidProgressValue(
            "Milestone journeys record progress through milestone completion operations."
        )


def validate_duration_seconds(seconds: int) -> None:
    """Validate a duration progress value.

    Duration is normalized to seconds throughout the domain.
    """
    if seconds <= 0:
        raise InvalidDuration(f"Duration must be a positive number of seconds; got {seconds}.")

    max_single_session = 24 * 60 * 60

    if seconds > max_single_session:
        raise InvalidDuration(
            f"Duration {seconds}s exceeds the single-session limit "
            "of 24 hours. Log it as multiple sessions if needed."
        )


# ── Journey progress guards ───────────────────────────────────────────────────


def validate_journey_accepts_progress(journey: Journey) -> None:
    """Raise if a journey cannot accept a new progress event."""
    if journey.status == JourneyStatus.ARCHIVED:
        raise JourneyArchived(journey.name)

    if journey.status == JourneyStatus.COMPLETED:
        raise JourneyCompleted(journey.name)

    if journey.status == JourneyStatus.PAUSED:
        raise JourneyPaused(journey.name)

    if journey.status == JourneyStatus.PLANNED:
        raise JourneyNotStarted(journey.name)


# ── Milestone validation ──────────────────────────────────────────────────────


def validate_milestone_belongs_to_journey(
    milestone: Milestone,
    journey: Journey,
) -> None:
    """Raise if the milestone does not belong to the journey."""
    if milestone.journey_id != journey.id:
        raise MilestoneNotBelongingToJourney(
            milestone_id=milestone.id,
            journey_name=journey.name,
        )


def validate_milestone_can_complete(
    milestone: Milestone,
) -> None:
    """Raise if the milestone cannot be completed."""
    if milestone.status == MilestoneStatus.COMPLETED:
        raise InvalidMilestoneState(
            f"Milestone {milestone.name!r} is already completed. "
            "Use 'stride milestone reopen' to reopen it."
        )


def validate_milestone_can_reopen(
    milestone: Milestone,
) -> None:
    """Raise if the milestone cannot be reopened."""
    if milestone.status == MilestoneStatus.PENDING:
        raise InvalidMilestoneState(
            f"Milestone {milestone.name!r} is not completed; cannot reopen."
        )


# ── Generic progress calculations ─────────────────────────────────────────────


def is_target_reached(
    current_value: float,
    target_value: float,
) -> bool:
    """Return True when current progress has reached or exceeded the target."""
    return current_value >= target_value


def calculate_percentage(
    current_value: float,
    target_value: float,
) -> float:
    """Calculate completion percentage, capped at 100%.

    A journey may temporarily exceed its target due to an oversized
    progress event, but displayed completion should never exceed 100%.
    """
    if target_value <= 0:
        return 0.0

    percentage = (current_value / target_value) * 100.0
    return min(max(percentage, 0.0), 100.0)


def calculate_remaining(
    current_value: float,
    target_value: float,
) -> float:
    """Calculate remaining progress, never returning a negative value."""
    return max(target_value - current_value, 0.0)
