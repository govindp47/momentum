"""Pause-aware chronology and calendar-based qualification."""

from datetime import UTC, date, datetime, timedelta, timezone

from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    ThresholdCriterion,
    evaluate_achievements_v1,
)
from momentum.stride.domain.catalog_criteria import CatalogCriterion, Criteria
from momentum.stride.domain.catalog_evaluation import (
    EvaluationHistory,
    EvaluationPlan,
    evaluate_catalog,
)
from momentum.stride.domain.enums import AchievementCondition
from momentum.stride.domain.journey_calendar import JourneyCalendar, JourneyPause


def test_pause_intervals_use_instants_and_include_only_the_open_boundary() -> None:
    local = timezone(timedelta(hours=5, minutes=30))
    paused = datetime(2025, 1, 15, 10, tzinfo=local)
    resumed = datetime(2025, 1, 17, 10, tzinfo=local)
    pause = JourneyPause(paused, resumed)

    assert not pause.contains(datetime(2025, 1, 15, 4, 29, tzinfo=UTC))
    assert pause.contains(datetime(2025, 1, 15, 4, 30, tzinfo=UTC))
    assert pause.contains(datetime(2025, 1, 17, 4, 29, tzinfo=UTC))
    assert not pause.contains(datetime(2025, 1, 17, 4, 30, tzinfo=UTC))
    assert JourneyPause(paused).contains(resumed)


def test_calendar_preserves_activity_and_omits_repeated_pauses() -> None:
    january = date(2024, 1, 1)
    resumed = date(2024, 1, 20)
    today = date(2024, 3, 1)
    calendar = JourneyCalendar(
        (
            JourneyPause(datetime(2024, 1, 5, 18), datetime(2024, 1, 20, 8)),
            JourneyPause(datetime(2024, 1, 21, 18), datetime(2024, 2, 25, 8)),
            JourneyPause(datetime(2024, 2, 26, 20)),
        ),
        (date(2024, 1, 5), date(2024, 1, 21), date(2024, 2, 26)),
        as_of=today,
    )
    assert calendar.ordinal(resumed) == january.toordinal() + 5
    assert calendar.date_at(january.toordinal() + 5) == resumed
    assert calendar.through(today) == january.toordinal() + 8
    assert calendar.date_at(calendar.through(today)) == date(2024, 2, 26)

    no_log = JourneyCalendar(
        (
            JourneyPause(datetime(2024, 1, 5, 18), datetime(2024, 1, 20, 8)),
            JourneyPause(datetime(2024, 1, 20, 12), datetime(2024, 1, 20, 20)),
        )
    )
    assert no_log.ordinal(resumed) == january.toordinal() + 4


def test_consecutive_pace_and_finish_requirements_use_active_days() -> None:
    pauses = (
        JourneyPause(datetime(2024, 1, 5, 18), datetime(2024, 1, 20, 8)),
        JourneyPause(datetime(2024, 1, 21, 18), datetime(2024, 2, 25, 8)),
    )
    days = [datetime(2024, 1, day, 12) for day in range(1, 6)] + [
        datetime(2024, 1, 20, 12),
        datetime(2024, 1, 21, 12),
        datetime(2024, 2, 25, 12),
        datetime(2024, 2, 26, 12),
    ]
    logs = [AchievementLog(index, day, 2) for index, day in enumerate(days, 1)]
    today = date(2024, 3, 5)
    timeline = JourneyCalendar(pauses, (stamp.date() for stamp in days), as_of=today)
    history = EvaluationHistory(logs, timeline)
    plan = EvaluationPlan(date(2024, 1, 1), date(2024, 3, 10), 20, False, None, today)

    def result(criteria: Criteria, evaluation: EvaluationPlan = plan) -> AchievementProgress:
        return evaluate_catalog(CatalogCriterion(criteria), history, evaluation)

    consecutive = result(
        {"kind": "activity", "period": "day", "pattern": "consecutive", "count": 7}
    )
    assert consecutive == AchievementProgress(7, days[6], 7)
    assert evaluate_achievements_v1(
        [ThresholdCriterion(AchievementCondition.STREAK_DAYS, 7)], logs, calendar=timeline
    ) == [AchievementProgress(7, datetime(2024, 1, 21), 7)]
    assert result({"kind": "comeback", "inactiveDays": 7}) == AchievementProgress()
    assert result({"kind": "since_start", "days": 7, "value": 14, "measure": "amount"}) == (
        AchievementProgress(14, days[6], 7)
    )
    assert result({"kind": "period_total", "period": "week", "value": 14}) == (
        AchievementProgress(14, days[6], 7)
    )
    assert result({"kind": "before_target", "daysEarly": 15, "value": 14, "measure": "amount"}) == (
        AchievementProgress(14, days[6], 7)
    )
    assert result({"kind": "before_target", "daysEarly": 16, "value": 14, "measure": "amount"}) == (
        AchievementProgress(12)
    )
    assert result({"kind": "ahead_of_schedule", "percent": 70, "elapsedPercent": 30}) == (
        AchievementProgress(14, days[6], 7)
    )
    assert result({"kind": "ahead_of_schedule", "percent": 70, "elapsedPercent": 28}) == (
        AchievementProgress(12)
    )

    rhythm = result({"kind": "weekly_rhythm", "activeDays": 2, "weeks": 2})
    assert rhythm.event_id == 9
    assert rhythm.completed_at == days[8]
    assert rhythm.weekly_activity is not None
    assert rhythm.weekly_activity.week_start == date(2024, 3, 3)
    assert result({"kind": "on_pace", "weeks": 2}) == (
        AchievementProgress(2, datetime(2024, 3, 3), 9)
    )

    finished = EvaluationPlan(
        plan.start, plan.deadline, plan.target, False, days[6], days[6].date()
    )
    assert result({"kind": "finish_streak", "days": 7}, finished) == (
        AchievementProgress(7, days[6], 7)
    )
    assert result({"kind": "finish_active_days", "days": 5, "windowDays": 5}, finished) == (
        AchievementProgress(5, days[6], 7)
    )


def test_anniversary_keeps_the_real_calendar_date() -> None:
    anniversary = datetime(2024, 1, 1, 12)
    timeline = JourneyCalendar(
        (JourneyPause(datetime(2023, 3, 1), datetime(2023, 8, 1)),),
        [anniversary.date()],
        as_of=anniversary.date(),
    )
    history = EvaluationHistory([AchievementLog(1, anniversary, 1)], timeline)
    plan = EvaluationPlan(date(2023, 1, 1), None, 5, True, None, anniversary.date())
    assert evaluate_catalog(
        CatalogCriterion({"kind": "anniversary", "years": 1}), history, plan
    ) == (AchievementProgress(1, anniversary, 1))
