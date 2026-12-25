"""Calendar-day comparisons for Stride. Reward postings never create progress days."""

from __future__ import annotations

from calendar import monthrange
from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from itertools import pairwise
from math import ceil
from typing import TYPE_CHECKING, Literal

from momentum.stride.domain.enums import AchievementStone
from momentum.stride.domain.journey_compiler import event_amount, progress_value
from momentum.stride.domain.models import (
    AchievementDefinition,
    Journey,
    PaceInfo,
    ProgressSummary,
    StreakInfo,
)
from momentum.stride.services.achievement_service import achievement_target

if TYPE_CHECKING:
    from momentum.stride.services.activity_service import ActivityEntry


@dataclass(frozen=True, slots=True)
class Totals:
    active_days: int
    logs: int
    journeys: int
    milestones: int
    achievements: int
    moments: int
    longest_run: int
    best_day: date | None


@dataclass(frozen=True, slots=True)
class Period:
    start: date
    end: date
    totals: Totals


@dataclass(frozen=True, slots=True)
class JourneySlice:
    journey: Journey
    totals: Totals
    previous_days: int
    value: float
    previous_value: float
    best_value: float
    best_date: date | None
    daily: dict[date, float]


@dataclass(frozen=True, slots=True)
class TrendPoint:
    day: date
    active_days: int
    logs: int
    moments: int


@dataclass(frozen=True, slots=True)
class Insights:
    current: Period
    previous: Period
    trend: list[TrendPoint]
    previous_trend: list[TrendPoint]
    years: list[int]
    months: list[Period]
    weekdays: list[int]
    # Number of distinct active dates by weekday and six-hour block.
    rhythm: list[list[int]]
    days: dict[date, Totals]
    journeys: list[JourneySlice]


FocusPriority = Literal["due", "streak", "pace", "start", "resume", "logged"]


@dataclass(frozen=True, slots=True)
class AwardPreview:
    title: str
    stone: AchievementStone
    value: float
    target: float


def closest_award(
    progress: ProgressSummary, definitions: Sequence[AchievementDefinition]
) -> AwardPreview | None:
    """Compare recorded fractions only. Never estimate whether a future log qualifies."""
    closest: AwardPreview | None = None
    for rule in definitions:
        if rule.progress.completed_at is not None:
            continue
        goal = achievement_target(rule, progress.journey, progress.target_value)
        if goal <= 0:
            continue
        if closest is None or rule.progress.value / goal > closest.value / closest.target:
            closest = AwardPreview(rule.title, rule.stone, rule.progress.value, goal)
    return closest


@dataclass(frozen=True, slots=True)
class DailyFocus:
    progress: ProgressSummary
    streak: StreakInfo
    pace: PaceInfo
    next_milestone: str | None
    today_value: float
    today_logs: int
    recent_days: list[int]
    priority: FocusPriority
    closest_award: AwardPreview | None


def totals(rows: Sequence[ActivityEntry]) -> Totals:
    logs = [row for row in rows if row.event is not None]
    counts = Counter(row.day for row in logs)
    dates = sorted(counts)
    longest = run = int(bool(dates))
    for before, after in pairwise(dates):
        run = run + 1 if (after - before).days == 1 else 1
        longest = max(longest, run)
    return Totals(
        len(dates),
        len(logs),
        len({row.journey.id for row in logs}),
        sum(row.event is not None and row.event.milestone_id is not None for row in logs),
        sum(row.achievements for row in rows),
        sum(row.moments for row in rows),
        longest,
        max(dates, key=counts.__getitem__, default=None),
    )


def daily_values(journey: Journey, rows: Sequence[ActivityEntry]) -> dict[date, float]:
    values: dict[date, Decimal] = defaultdict(Decimal)
    for row in rows:
        if row.event is not None:
            values[row.day] += event_amount(journey, row.event)
    return {day: progress_value(journey, amount) for day, amount in values.items()}


def cumulative(rows: Sequence[ActivityEntry], start: date, end: date) -> list[TrendPoint]:
    """Aligned checkpoints for equal windows, including their quiet stretches.

    At most 31 points per series. Sum each entry once, even for multi-year ranges.
    """
    by_day: dict[date, list[ActivityEntry]] = defaultdict(list)
    for row in rows:
        by_day[row.day].append(row)
    length = (end - start).days + 1
    step = ceil(length / 31)
    result: list[TrendPoint] = []
    logs = days = moments = 0
    dates = iter(sorted(by_day))
    day = next(dates, None)
    for offset in range(0, length, step):
        last = start + timedelta(days=min(offset + step, length) - 1)
        while day is not None and day <= last:
            entries = by_day[day]
            count = sum(row.event is not None for row in entries)
            logs += count
            days += int(count > 0)
            moments += sum(row.moments for row in entries)
            day = next(dates, None)
        result.append(TrendPoint(last, days, logs, moments))
    return result


def analyze(rows: list[ActivityEntry], start: date, end: date, year: int, today: date) -> Insights:
    """Compare equal inclusive windows, keeping the annual navigator independent."""
    previous_end = start - timedelta(days=1)
    previous_start = previous_end - (end - start)
    current: list[ActivityEntry] = []
    previous: list[ActivityEntry] = []
    by_day: dict[date, list[ActivityEntry]] = defaultdict(list)
    by_month: dict[int, list[ActivityEntry]] = defaultdict(list)
    by_journey: dict[int, list[ActivityEntry]] = defaultdict(list)
    prior: dict[int, list[ActivityEntry]] = defaultdict(list)
    years = {today.year, year}
    for row in rows:
        if row.day > today:
            continue
        years.add(row.day.year)
        if row.day.year == year:
            by_month[row.day.month].append(row)
        if start <= row.day <= end:
            current.append(row)
            by_day[row.day].append(row)
            by_journey[row.journey.id].append(row)
        elif previous_start <= row.day <= previous_end:
            previous.append(row)
            prior[row.journey.id].append(row)

    weekdays = [0] * 7
    rhythm = [[0] * 4 for _ in range(7)]
    days = {day: totals(items) for day, items in by_day.items()}
    for day, entries in by_day.items():
        weekday = day.weekday()
        if days[day].logs:
            weekdays[weekday] += 1
        for block in {row.occurred_at.hour // 6 for row in entries if row.event is not None}:
            rhythm[weekday][block] += 1

    journeys: list[JourneySlice] = []
    for key in by_journey.keys() | prior.keys():
        items, earlier = by_journey[key], prior[key]
        journey = (items or earlier)[0].journey
        values = daily_values(journey, items)
        old = daily_values(journey, earlier)
        best = max(sorted(values), key=values.__getitem__, default=None)
        journeys.append(
            JourneySlice(
                journey,
                totals(items),
                len(old),
                sum(values.values()),
                sum(old.values()),
                values[best] if best else 0.0,
                best,
                values,
            )
        )
    journeys.sort(key=lambda item: (-item.totals.active_days, -item.totals.logs, item.journey.id))
    months = []
    for month in range(1, 13):
        first = date(year, month, 1)
        if first > today:
            break

        last = min(today, date(year, month, monthrange(year, month)[1]))
        months.append(Period(first, last, totals(by_month[month])))
    return Insights(
        Period(start, end, totals(current)),
        Period(previous_start, previous_end, totals(previous)),
        cumulative(current, start, end),
        cumulative(previous, previous_start, previous_end),
        sorted(years, reverse=True),
        months,
        weekdays,
        rhythm,
        days,
        journeys,
    )


def focus_for(
    progress: ProgressSummary,
    streak: StreakInfo,
    pace: PaceInfo,
    next_milestone: str | None,
    rows: list[ActivityEntry],
    today: date,
    definitions: Sequence[AchievementDefinition],
) -> DailyFocus:
    values = daily_values(progress.journey, rows)
    counts = Counter(row.day for row in rows if row.event is not None)
    recent = [counts[today - timedelta(days=i)] for i in reversed(range(14))]
    target = progress.journey.target_date
    priority: FocusPriority
    if counts[today]:
        priority = "logged"
    elif target and target <= today:
        priority = "due"
    elif streak.current_streak and counts[today - timedelta(days=1)]:
        priority = "streak"
    elif pace.is_on_pace is False:
        priority = "pace"
    elif not streak.active_days:
        priority = "start"
    else:
        priority = "resume"
    return DailyFocus(
        progress,
        streak,
        pace,
        next_milestone,
        values.get(today, 0),
        counts[today],
        recent,
        priority,
        closest_award(progress, definitions),
    )
