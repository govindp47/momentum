"""Compile Stride activity into ordered progress, achievement evidence and rewards."""

from bisect import bisect_left, bisect_right
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, time
from decimal import Decimal
from functools import cached_property
from itertools import accumulate, pairwise
from math import isfinite

from momentum.moments.domain.models import RewardPolicy
from momentum.moments.domain.stride_policy import StrideReward, price_stride_reward
from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    ThresholdCriterion,
    evaluate_achievements_v1,
)
from momentum.stride.domain.catalog_criteria import CatalogCriterion
from momentum.stride.domain.catalog_evaluation import (
    EvaluationHistory,
    EvaluationPlan,
    evaluate_catalog,
)
from momentum.stride.domain.enums import (
    AchievementCondition,
    CountChapterMode,
    EventType,
    JourneyStatus,
)
from momentum.stride.domain.errors import InvalidProgressValue
from momentum.stride.domain.journey_calendar import JourneyCalendar, JourneyPause
from momentum.stride.domain.models import AchievementDefinition, Journey, Milestone, ProgressEvent

RewardKey = tuple[str, int]
_COMPLETION_RULES = {"finish_active_days", "finish_streak"}
_CALENDAR_RULES = {
    "period_total",
    "activity",
    "weekly_rhythm",
    "comeback",
    "comeback_streak",
    "comeback_activity",
}
_RECOVERY_RULES = {"comeback", "comeback_streak", "comeback_activity"}


def instant(stamp: datetime) -> datetime:
    return stamp if stamp.tzinfo is not None else stamp.replace(tzinfo=UTC)


def log_order(event: ProgressEvent) -> tuple[datetime, int]:
    return instant(event.occurred_at), event.id


def uses_named_chapters(journey: Journey) -> bool:
    return journey.is_milestone_based or journey.chapter_mode == CountChapterMode.INDIVIDUAL


def effective_target(journey: Journey, chapter_count: int) -> float:
    return (
        float(chapter_count)
        if uses_named_chapters(journey) and chapter_count
        else journey.target_value
    )


def progress_value(journey: Journey, total: Decimal) -> float:
    return float(total / 3600) if journey.is_duration_based else float(total)


def needs_append_evaluation(definition: AchievementDefinition) -> bool:
    """Keep earned event-based rules locked in on an append; refresh clock-based facts."""
    criterion = definition.criterion
    return definition.progress.completed_at is None or (
        not isinstance(criterion, ThresholdCriterion)
        and criterion.criteria["kind"] in _COMPLETION_RULES | {"weekly_rhythm", "on_pace"}
    )


@dataclass(frozen=True, slots=True)
class CompiledReward:
    key: RewardKey
    policy: RewardPolicy


@dataclass(frozen=True, slots=True)
class JourneyCompilation:
    last_event_id: int | None
    total: Decimal
    achievements: list[tuple[int, AchievementProgress]]
    rewards: list[CompiledReward]


class JourneyCompiler:
    """Price awards at the qualifying step of an ordered progress timeline.

    A chronological append advances the previous exact total. Criteria that need
    historical context can use the same evidence indexes as a full replay.
    """

    def __init__(
        self,
        journey: Journey,
        chapters: Sequence[Milestone],
        events: Sequence[ProgressEvent],
        as_of: date,
        *,
        appended: ProgressEvent | None = None,
        previous_total: Decimal = Decimal(0),
        pauses: Sequence[JourneyPause] = (),
    ) -> None:
        self.journey = journey
        self.chapters = {chapter.id: chapter for chapter in chapters}
        self.events = sorted(events, key=log_order)
        self.appended = appended
        self.as_of = as_of
        self._previous_total = previous_total
        self._calendar = JourneyCalendar(
            pauses, (event.occurred_at.date() for event in self.events), as_of=as_of
        )
        self.target = effective_target(journey, len(chapters))
        self._initial_value = Decimal(0)
        if journey.is_milestone_based:
            # Legacy milestones may be marked complete without a completion log.
            represented = {event.milestone_id for event in events}
            self._initial_value = Decimal(
                sum(chapter.is_completed and chapter.id not in represented for chapter in chapters)
            )
        self.total = (
            previous_total + self._event_value(appended)
            if appended is not None
            else (self._timeline[-1] if self._timeline else self._initial_value)
        )
        if not isfinite(self.current_value):
            raise InvalidProgressValue("The combined progress exceeds the supported numeric range.")

    @cached_property
    def _timeline(self) -> list[Decimal]:
        amounts = (self._event_value(event) for event in self.events)
        return list(accumulate(amounts, initial=self._initial_value))[1:]

    @cached_property
    def _indexes(self) -> dict[int, int]:
        return {event.id: index for index, event in enumerate(self.events)}

    @cached_property
    def _history(self) -> EvaluationHistory:
        return EvaluationHistory(
            (
                AchievementLog(event.id, event.occurred_at, event.value or 0, event.milestone_id)
                for event in self.events
                if event.event_type == EventType.PROGRESS
            ),
            self._calendar,
        )

    @cached_property
    def _calendar_ordered(self) -> bool:
        return all(
            a.occurred_at.date() <= b.occurred_at.date() for a, b in pairwise(self._history.events)
        )

    def _event_value(self, event: ProgressEvent) -> Decimal:
        if self.journey.is_milestone_based:
            return Decimal(event.event_type == EventType.MILESTONE_COMPLETED)
        if event.event_type != EventType.PROGRESS:
            return Decimal(0)
        if self.journey.is_duration_based:
            return Decimal(event.duration_seconds or 0)
        return Decimal(str(event.value or 0))

    @property
    def current_value(self) -> float:
        return progress_value(self.journey, self.total)

    def last_chapter_completion(self) -> ProgressEvent | None:
        if not self.chapters or not all(chapter.is_completed for chapter in self.chapters.values()):
            return None
        return next(
            (event for event in reversed(self.events) if event.milestone_id in self.chapters),
            None,
        )

    def completion_event(self) -> ProgressEvent | None:
        """Return the first log that reaches the target, or the final named chapter."""
        if uses_named_chapters(self.journey):
            return self.last_chapter_completion()
        if self.current_value < self.target:
            return None
        if (
            self.appended is not None
            and progress_value(self.journey, self._previous_total) < self.target
        ):
            return self.appended
        index = bisect_left(
            self._timeline, self.target, key=lambda total: progress_value(self.journey, total)
        )
        return self.events[index] if index < len(self.events) else None

    def compile(
        self, journey: Journey, definitions: Sequence[AchievementDefinition]
    ) -> JourneyCompilation:
        plan = EvaluationPlan(
            journey.start_date,
            journey.target_date,
            self.target,
            journey.is_count_based,
            journey.completed_at,
            self.as_of,
        )
        progress = self._evaluate(definitions, plan) if definitions else []
        ordered: list[tuple[int, CompiledReward]] = []
        if journey.is_count_based:
            for event in (self.appended,) if self.appended is not None else self.events:
                key = self._chapter_key(event)
                if key is not None:
                    index, value = self._step(event.id)
                    ordered.append((index, self._reward(key, StrideReward.CHAPTER, value)))

        for definition, result in zip(definitions, progress, strict=True):
            if result.completed_at is None or definition.historical_completed_at is not None:
                continue
            criterion = definition.criterion
            kind = (
                criterion.criteria["kind"]
                if not isinstance(criterion, ThresholdCriterion)
                else None
            )
            index, value = self._achievement_step(journey, result, kind)
            reward = self._reward(
                ("journey_achievement", definition.id), StrideReward.ACHIEVEMENT, value
            )
            ordered.append((index, reward))

        completed = journey.is_completed or (
            journey.is_archived and journey.archived_from_status == JourneyStatus.COMPLETED
        )
        if completed and not journey.historical_goal_met and self.current_value >= self.target:
            ordered.append(
                (
                    len(self.events),
                    self._reward(("journey", journey.id), StrideReward.JOURNEY, self.current_value),
                )
            )
        ordered.sort(key=lambda entry: entry[0])
        return JourneyCompilation(
            self.events[-1].id if self.events else None,
            self.total,
            [(d.id, result) for d, result in zip(definitions, progress, strict=True)],
            [reward for _, reward in ordered],
        )

    def _chapter_key(self, event: ProgressEvent) -> RewardKey | None:
        if event.event_type != EventType.PROGRESS or event.historical_chapter_reward:
            return None
        if event.milestone_id is None:
            return ("progress_event", event.id)
        chapter = self.chapters.get(event.milestone_id)
        if chapter is not None and chapter.is_completed and not chapter.historical_completion:
            return ("milestone", chapter.id)
        return None

    def _step(self, event_id: int) -> tuple[int, float]:
        if self.appended is not None and self.appended.id == event_id:
            return len(self.events) - 1, self.current_value
        index = self._indexes[event_id]
        return index, progress_value(self.journey, self._timeline[index])

    def _achievement_step(
        self, journey: Journey, result: AchievementProgress, kind: str | None
    ) -> tuple[int, float]:
        assert result.completed_at is not None and result.event_id is not None
        if kind in _COMPLETION_RULES and journey.completion_event_id is not None:
            return self._step(journey.completion_event_id)
        if kind in _COMPLETION_RULES or kind == "on_pace":
            index = (
                bisect_right(
                    self.events, instant(result.completed_at), key=lambda e: instant(e.occurred_at)
                )
                - 1
            )
            # A weekly close has a local calendar date; always include its contributing log.
            index = max(index, self._indexes[result.event_id])
            return self._step(self.events[index].id)
        return self._step(result.event_id)

    def _reward(self, key: RewardKey, reward: StrideReward, value: float) -> CompiledReward:
        return CompiledReward(
            key, price_stride_reward(reward, self.journey.boost_policy_version, value, self.target)
        )

    def _evaluate(
        self, definitions: Sequence[AchievementDefinition], plan: EvaluationPlan
    ) -> list[AchievementProgress]:
        legacy = [d.criterion for d in definitions if isinstance(d.criterion, ThresholdCriterion)]
        logs = self._history.events
        results = iter(
            evaluate_achievements_v1(legacy, logs, decimal_totals=True, calendar=self._calendar)
            if legacy
            else ()
        )
        progress = []
        for definition in definitions:
            rule = definition.criterion
            if isinstance(rule, ThresholdCriterion):
                result = next(results)
                if not self._calendar_ordered and rule.kind == AchievementCondition.STREAK_DAYS:
                    result = self._calendar_crossing(result, rule, plan)
            else:
                kind = rule.criteria["kind"]
                result = evaluate_catalog(rule, self._history, plan)
                if (
                    self.appended is not None
                    and kind == "weekly_rhythm"
                    and definition.progress.completed_at
                ):
                    result = replace(definition.progress, weekly_activity=result.weekly_activity)
                elif not self._calendar_ordered and kind in _CALENDAR_RULES:
                    result = self._calendar_crossing(result, rule, plan)
            progress.append(result)
        return progress

    def _calendar_crossing(
        self,
        result: AchievementProgress,
        rule: ThresholdCriterion | CatalogCriterion,
        plan: EvaluationPlan,
    ) -> AchievementProgress:
        """Attribute a local-calendar crossing to the log that first made it true."""
        logs = self._history.events

        def evaluate(end: int) -> AchievementProgress:
            prefix = EvaluationHistory(logs[:end], self._calendar)
            if isinstance(rule, ThresholdCriterion):
                return evaluate_achievements_v1([rule], prefix.events, calendar=self._calendar)[0]
            return evaluate_catalog(rule, prefix, plan)

        if self.appended is not None:
            crossing = len(logs) - 1
            if result.completed_at is None:
                return result
        elif isinstance(rule, ThresholdCriterion) or rule.criteria["kind"] not in _RECOVERY_RULES:
            if result.completed_at is None:
                return result

            # The criterion remains true as more logs enter the prefix.
            def qualified(index: int) -> bool:
                return evaluate(index + 1).completed_at is not None

            crossing = bisect_right(range(len(logs)), False, key=qualified)
        else:
            # A log on an earlier local day can fill a previously qualifying gap.
            seen = set()
            for crossing in range(len(logs)):
                day = logs[crossing].occurred_at.date()
                if day in seen:
                    continue
                seen.add(day)
                candidate = evaluate(crossing + 1)
                if candidate.completed_at is not None:
                    result = replace(result, value=candidate.value)
                    break
            else:
                return result
        event = logs[crossing]
        completed_at = (
            datetime.combine(event.occurred_at.date(), time.min)
            if isinstance(rule, ThresholdCriterion)
            else event.occurred_at
        )
        return replace(result, completed_at=completed_at, event_id=event.id)
