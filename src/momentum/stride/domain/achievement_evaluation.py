"""Version-one achievement facts and deterministic evaluation for one journey."""

from bisect import bisect_left
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time
from decimal import Decimal
from operator import itemgetter
from typing import ClassVar

from momentum.stride.domain.enums import AchievementCondition
from momentum.stride.domain.journey_calendar import JourneyCalendar


@dataclass(frozen=True, slots=True)
class ThresholdCriterion:
    """An absolute value, single-entry value, or number of consecutive calendar days."""

    version: ClassVar[int] = 1
    kind: AchievementCondition
    threshold: float


@dataclass(frozen=True, slots=True)
class WeeklyActivityProgress:
    """Distinct active days in the Monday-start week of the last evaluation."""

    week_start: date
    value: int
    target: int


@dataclass(frozen=True, slots=True)
class AchievementProgress:
    """Progress toward the threshold, capped at the goal, with its first qualifying event."""

    version: ClassVar[int] = 1
    value: float = 0.0
    completed_at: datetime | None = None
    event_id: int | None = None
    weekly_activity: WeeklyActivityProgress | None = None


@dataclass(frozen=True, slots=True)
class AchievementLog:
    """The facts taken from an ordinary progress event (including count chapter logs)."""

    id: int
    occurred_at: datetime
    value: float
    milestone_id: int | None = None


def event_order(event: AchievementLog) -> tuple[datetime, int]:
    # Compare offset-bearing timestamps by instant. A legacy naive timestamp
    # retains its wall-clock coordinates on the same axis, independent of host TZ.
    stamp = event.occurred_at
    return (stamp if stamp.tzinfo is not None else stamp.replace(tzinfo=UTC), event.id)


def evaluate_achievements_v1(
    criteria: Sequence[ThresholdCriterion],
    logs: Iterable[AchievementLog],
    *,
    decimal_totals: bool = False,
    calendar: JourneyCalendar | None = None,
) -> list[AchievementProgress]:
    """Index the first crossings once, then resolve each criterion in definition order."""
    totals: list[tuple[float, AchievementLog]] = []
    best_logs: list[tuple[float, AchievementLog]] = []
    streaks: list[tuple[float, AchievementLog]] = []
    first_on_day: dict[int, AchievementLog] = {}
    total = 0.0
    decimal_total = Decimal(0)
    for log in sorted(logs, key=event_order):
        if decimal_totals:
            decimal_total += Decimal(str(log.value))
            total = float(decimal_total)
        else:
            total += log.value
        totals.append((total, log))
        if not best_logs or log.value > best_logs[-1][0]:
            best_logs.append((log.value, log))
        day = log.occurred_at.date()
        ordinal = calendar.ordinal(day) if calendar is not None else day.toordinal()
        first_on_day.setdefault(ordinal, log)

    previous = None
    run = 0
    for ordinal, log in sorted(first_on_day.items()):
        run = run + 1 if previous is not None and ordinal == previous + 1 else 1
        if not streaks or run > streaks[-1][0]:
            streaks.append((run, log))
        previous = ordinal

    crossings = {
        AchievementCondition.TOTAL_PROGRESS: totals,
        AchievementCondition.SINGLE_LOG: best_logs,
        AchievementCondition.STREAK_DAYS: streaks,
    }
    results = []
    for criterion in criteria:
        steps = crossings[criterion.kind]
        is_streak = criterion.kind == AchievementCondition.STREAK_DAYS
        target = int(criterion.threshold) if is_streak else criterion.threshold
        index = bisect_left(steps, target, key=itemgetter(0))
        if index == len(steps):
            results.append(AchievementProgress(steps[-1][0] if steps else 0.0))
            continue
        event = steps[index][1]
        completed = event.occurred_at
        if is_streak:
            completed = datetime.combine(completed.date(), time.min)
        results.append(AchievementProgress(criterion.threshold, completed, event.id))
    return results
