"""Pure replay of version-two achievement criteria for one journey."""

from bisect import bisect_left, bisect_right
from calendar import monthrange
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, time
from decimal import ROUND_CEILING, Decimal
from functools import cached_property
from operator import itemgetter

from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    WeeklyActivityProgress,
    event_order,
)
from momentum.stride.domain.catalog_criteria import CatalogCriterion, Period, goal_amount
from momentum.stride.domain.journey_calendar import JourneyCalendar


@dataclass(frozen=True, slots=True)
class EvaluationPlan:
    start: date
    deadline: date | None
    target: float
    is_count: bool
    finished_at: datetime | None
    as_of: date


def _instant(stamp: datetime) -> datetime:
    return stamp.replace(tzinfo=UTC) if stamp.tzinfo is None else stamp


class EvaluationHistory:
    """Share ordering and calendar indexes across every definition in a mutation."""

    def __init__(
        self,
        logs: Iterable[AchievementLog],
        timeline: JourneyCalendar | None = None,
    ) -> None:
        self.events = sorted(logs, key=event_order)
        self.calendar = sorted(self.events, key=lambda e: e.occurred_at.date())
        self.timeline = timeline if timeline is not None else JourneyCalendar()
        self.first: dict[int, AchievementLog] = {}
        self.real_first: dict[date, AchievementLog] = {}
        for event in self.calendar:
            day = event.occurred_at.date()
            self.real_first.setdefault(day, event)
            self.first.setdefault(self.timeline.ordinal(day), event)
        self.days = list(self.first)

    def day(self, event: AchievementLog) -> int:
        return self.timeline.ordinal(event.occurred_at.date())

    @cached_property
    def totals(self) -> list[tuple[float, AchievementLog]]:
        return list(_totals(self.events))

    @cached_property
    def records(self) -> list[tuple[float, AchievementLog]]:
        records: list[tuple[float, AchievementLog]] = []
        for event in self.events:
            if not records or event.value > records[-1][0]:
                records.append((event.value, event))
        return records


def _indexed_crossing(
    steps: list[tuple[float, AchievementLog]], target: float
) -> AchievementProgress:
    index = bisect_left(steps, target, key=itemgetter(0))
    if index == len(steps):
        return AchievementProgress(steps[-1][0] if steps else 0)
    event = steps[index][1]
    return AchievementProgress(target, event.occurred_at, event.id)


def _period(day: int, period: Period) -> int:
    if period == "month":
        month = date.fromordinal(day)
        return month.year * 12 + month.month
    if period == "week":
        return (day - 1) // 7  # 0001-01-01 was a Monday.
    return day


def _crossing(steps: Iterable[tuple[float, AchievementLog]], target: float) -> AchievementProgress:
    best = 0.0
    for value, event in steps:
        if value >= target:
            return AchievementProgress(target, event.occurred_at, event.id)
        best = max(best, value)
    return AchievementProgress(best)


def _totals(events: Iterable[AchievementLog]) -> Iterator[tuple[float, AchievementLog]]:
    total = Decimal(0)
    for event in events:
        total += Decimal(str(event.value))
        yield float(total), event


def _period_totals(
    history: EvaluationHistory, period: Period
) -> Iterator[tuple[float, AchievementLog]]:
    previous = None
    value = Decimal(0)
    for event in history.calendar:
        bucket = _period(history.day(event), period)
        amount = Decimal(str(event.value))
        value = value + amount if bucket == previous else amount
        previous = bucket
        yield float(value), event


def _active_periods(
    history: EvaluationHistory, period: Period, consecutive: bool, days_needed: int = 1
) -> Iterator[tuple[int, AchievementLog]]:
    previous = qualified = None
    run = days = 0
    for day, event in history.first.items():
        bucket = _period(day, period)
        days = days + 1 if previous == bucket else 1
        previous = bucket
        if days == days_needed:
            run = run + 1 if not consecutive or qualified == bucket - 1 else 1
            qualified = bucket
            yield run, event


def _recovery(
    history: EvaluationHistory, gap: int, needed: int, window: int, *, consecutive: bool = False
) -> AchievementProgress:
    best = 0
    days = history.days
    for i in range(1, len(days)):
        if days[i] - days[i - 1] - 1 < gap:
            continue
        if consecutive:
            stop = i + 1
            while stop < len(days) and stop - i < needed and days[stop] == days[stop - 1] + 1:
                stop += 1
        else:
            stop = bisect_left(days, days[i] + window, lo=i)
        count = stop - i
        if count >= needed:
            event = history.first[days[i + needed - 1]]
            return AchievementProgress(needed, event.occurred_at, event.id)
        best = max(best, count)
    return AchievementProgress(best)


def _finish(
    history: EvaluationHistory, plan: EvaluationPlan, needed: int, window: int, *, streak: bool
) -> AchievementProgress:
    # Until completion, show the window as of the explicit evaluation day.
    finish = plan.finished_at
    end = history.timeline.through(finish.date() if finish else plan.as_of)
    days = history.days[bisect_right(history.days, end - window) : bisect_right(history.days, end)]
    if finish:
        days = [day for day in days if _instant(history.first[day].occurred_at) <= _instant(finish)]
    count = len(days)
    if streak:
        count = 0
        for day in reversed(days):
            if end - count != day:
                break
            count += 1
    if finish and count >= needed:
        evidence_day = end if streak else days[needed - 1]
        return AchievementProgress(needed, finish, history.first[evidence_day].id)
    return AchievementProgress(min(count, needed))


def _on_pace(history: EvaluationHistory, plan: EvaluationPlan, weeks: int) -> AchievementProgress:
    if not plan.deadline or plan.deadline <= plan.start or not history.events:
        return AchievementProgress()
    start = history.timeline.ordinal(plan.start)
    end = history.timeline.through(plan.deadline)
    # The active timeline keeps the Monday-Sunday rhythm, with paused dates removed.
    sunday = start + ((1 - start) % 7) + 6
    last = min(end, history.timeline.through(plan.as_of) - 1)
    if plan.finished_at:
        last = min(last, history.timeline.through(plan.finished_at.date()) - 1)
    events = [e for e in history.calendar if e.occurred_at.date() >= plan.start]
    if not events:
        return AchievementProgress()
    first_day = history.day(events[0])
    sunday = max(sunday, first_day + 6 - (first_day - 1) % 7)
    i = run = best = 0
    total = Decimal(0)
    target = Decimal(str(plan.target))
    while sunday <= last:
        while i < len(events) and history.day(events[i]) <= sunday:
            total += Decimal(str(events[i].value))
            i += 1
        run = run + 1 if i and total * (end - start + 1) >= target * (sunday - start + 1) else 0
        if run >= weeks:
            stamp = datetime.combine(history.timeline.date_at(sunday + 1), time.min)
            return AchievementProgress(weeks, stamp, events[i - 1].id)
        best = max(best, run)
        if not run and i == len(events):
            break
        sunday += 7
    return AchievementProgress(best)


def catalog_target(rule: CatalogCriterion, journey_target: float, is_count: bool) -> float:
    criteria = rule.criteria
    if (
        criteria["kind"] == "progress"
        or criteria["kind"] == "single_log"
        or criteria["kind"] == "since_start"
        or criteria["kind"] == "before_target"
    ):
        return goal_amount(criteria["value"], criteria["measure"], journey_target, is_count)
    if criteria["kind"] == "ahead_of_schedule":
        return goal_amount(criteria["percent"], "percent", journey_target, is_count)
    if criteria["kind"] == "activity" or criteria["kind"] == "log_count":
        return criteria["count"]
    if criteria["kind"] == "period_total":
        return criteria["value"]
    if criteria["kind"] == "on_pace" or criteria["kind"] == "weekly_rhythm":
        return criteria["weeks"]
    if criteria["kind"] == "finish_active_days" or criteria["kind"] == "finish_streak":
        return criteria["days"]
    if criteria["kind"] == "personal_best":
        return criteria["improvements"]
    if criteria["kind"] == "comeback_activity":
        return criteria["activeDays"]
    if criteria["kind"] == "comeback_streak":
        return criteria["streakDays"]
    if criteria["kind"] == "chapter_sequence":
        return len(rule.chapter_ids)
    return 1


def evaluate_catalog(
    rule: CatalogCriterion, history: EvaluationHistory, plan: EvaluationPlan
) -> AchievementProgress:
    criteria = rule.criteria
    target = catalog_target(rule, plan.target, plan.is_count)
    if criteria["kind"] == "progress":
        return _indexed_crossing(history.totals, target)
    if criteria["kind"] == "log_count":
        count = criteria["count"]
        if len(history.events) < count:
            return AchievementProgress(len(history.events))
        event = history.events[count - 1]
        return AchievementProgress(count, event.occurred_at, event.id)
    if criteria["kind"] == "single_log":
        return _indexed_crossing(history.records, target)
    if criteria["kind"] == "personal_best":
        improvements = criteria["improvements"]
        if len(history.records) <= improvements:
            return AchievementProgress(max(0, len(history.records) - 1))
        event = history.records[improvements][1]
        return AchievementProgress(improvements, event.occurred_at, event.id)
    if criteria["kind"] == "period_total":
        return _crossing(_period_totals(history, criteria["period"]), target)
    if criteria["kind"] == "activity":
        return _crossing(
            _active_periods(history, criteria["period"], criteria["pattern"] == "consecutive"),
            target,
        )
    if criteria["kind"] == "weekly_rhythm":
        needed = criteria["activeDays"]
        overall = _crossing(_active_periods(history, "week", True, needed), target)
        day = max(1, history.timeline.through(plan.as_of))
        monday = day - (day - 1) % 7
        active_days = bisect_right(history.days, day) - bisect_left(history.days, monday)
        return replace(
            overall,
            weekly_activity=WeeklyActivityProgress(
                history.timeline.date_at(monday), min(active_days, needed), needed
            ),
        )
    start = history.timeline.ordinal(plan.start)
    if (
        criteria["kind"] == "since_start"
        or criteria["kind"] == "before_target"
        or criteria["kind"] == "ahead_of_schedule"
    ):
        if criteria["kind"] == "since_start":
            last = start + criteria["days"] - 1
        elif plan.deadline is None:
            return AchievementProgress()
        elif criteria["kind"] == "before_target":
            last = history.timeline.through(plan.deadline) - criteria["daysEarly"]
        else:
            # Day zero is the start; equality at the elapsed deadline is too late.
            span = history.timeline.through(plan.deadline) - start
            boundary = Decimal(span) * Decimal(str(criteria["elapsedPercent"])) / 100
            last = start + int(boundary.to_integral_value(rounding=ROUND_CEILING)) - 1
        return _crossing(
            _totals(
                e
                for e in history.events
                if plan.start <= e.occurred_at.date() and start <= history.day(e) <= last
            ),
            target,
        )
    if criteria["kind"] == "on_pace":
        return _on_pace(history, plan, criteria["weeks"])
    if criteria["kind"] == "finish_active_days":
        return _finish(history, plan, criteria["days"], criteria["windowDays"], streak=False)
    if criteria["kind"] == "finish_streak":
        return _finish(history, plan, criteria["days"], criteria["days"], streak=True)
    if criteria["kind"] == "anniversary":
        year = plan.start.year + criteria["years"]
        if year > date.max.year:
            return AchievementProgress()
        anniversary = date(
            year, plan.start.month, min(plan.start.day, monthrange(year, plan.start.month)[1])
        )
        anniversary_log = history.real_first.get(anniversary)
        if anniversary_log is None:
            return AchievementProgress()
        return AchievementProgress(1, anniversary_log.occurred_at, anniversary_log.id)
    if criteria["kind"] == "comeback":
        return _recovery(history, criteria["inactiveDays"], 1, 1)
    if criteria["kind"] == "comeback_streak":
        return _recovery(
            history,
            criteria["inactiveDays"],
            criteria["streakDays"],
            criteria["streakDays"],
            consecutive=True,
        )
    if criteria["kind"] == "comeback_activity":
        return _recovery(
            history, criteria["inactiveDays"], criteria["activeDays"], criteria["windowDays"]
        )
    matched = 0
    for event in history.events:
        if event.milestone_id == rule.chapter_ids[matched]:
            matched += 1
            if matched == len(rule.chapter_ids):
                return AchievementProgress(matched, event.occurred_at, event.id)
    return AchievementProgress(matched)
