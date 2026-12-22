"""Executable examples of the picker contract, including the first qualifying evidence."""

from dataclasses import replace
from datetime import date, datetime

import pytest

from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    WeeklyActivityProgress,
)
from momentum.stride.domain.catalog_criteria import CatalogCriterion, Criteria
from momentum.stride.domain.catalog_evaluation import (
    EvaluationHistory,
    EvaluationPlan,
    evaluate_catalog,
)

START = date(2024, 1, 1)  # Monday
PLAN = EvaluationPlan(START, date(2024, 1, 29), 10, False, None, date(2024, 2, 1))


def log(event_id: int, day: int, value: float = 1, chapter: int | None = None) -> AchievementLog:
    return AchievementLog(event_id, datetime(2024, 1, day, 9), value, chapter)


# An edit or deletion can remove the final crossing: the shortened history gives the
# expected partial value and no evidence. Inputs deliberately arrive in reverse order.
@pytest.mark.parametrize(
    ("criteria", "logs", "target", "partial"),
    [
        (
            {"kind": "progress", "measure": "percent", "value": 50},
            [log(3, 1, 3), log(1, 2, 2)],
            5,
            3,
        ),
        (
            {"kind": "single_log", "measure": "amount", "value": 5},
            [log(1, 1, 3), log(2, 2, 6)],
            5,
            3,
        ),
        ({"kind": "log_count", "count": 2}, [log(1, 1), log(2, 1)], 2, 1),
        (
            {"kind": "personal_best", "improvements": 2},
            [log(1, 1, 4), log(2, 2, 5), log(3, 3, 5), log(4, 4, 7)],
            2,
            1,
        ),
        (
            {"kind": "period_total", "period": "week", "value": 5},
            [log(1, 7, 3), log(2, 8, 3), log(3, 9, 2)],
            5,
            3,
        ),
        (
            {"kind": "activity", "period": "week", "pattern": "consecutive", "count": 2},
            [log(1, 1), log(2, 15), log(3, 22)],
            2,
            1,
        ),
        (
            {"kind": "weekly_rhythm", "activeDays": 2, "weeks": 2},
            [log(1, 1), log(2, 1), log(3, 7), log(4, 8), log(5, 9)],
            2,
            1,
        ),
        (
            {"kind": "since_start", "measure": "amount", "value": 5, "days": 2},
            [log(1, 1, 2), log(2, 2, 3)],
            5,
            2,
        ),
        (
            {"kind": "before_target", "measure": "amount", "value": 5, "daysEarly": 2},
            [log(1, 1, 2), log(2, 27, 3)],
            5,
            2,
        ),
        (
            {"kind": "ahead_of_schedule", "percent": 50, "elapsedPercent": 25},
            [log(1, 1, 3), log(2, 7, 2)],
            5,
            3,
        ),
        ({"kind": "anniversary", "years": 1}, [AchievementLog(9, datetime(2025, 1, 1), 1)], 1, 0),
        ({"kind": "comeback", "inactiveDays": 2}, [log(1, 1), log(2, 4)], 1, 0),
        (
            {"kind": "comeback_streak", "inactiveDays": 2, "streakDays": 2},
            [log(1, 1), log(2, 4), log(3, 5)],
            2,
            1,
        ),
        (
            {"kind": "comeback_activity", "inactiveDays": 2, "activeDays": 2, "windowDays": 3},
            [log(1, 1), log(2, 4), log(3, 6)],
            2,
            1,
        ),
    ],
)
def test_first_crossing_and_removal(
    criteria: Criteria, logs: list[AchievementLog], target: float, partial: float
) -> None:
    rule = CatalogCriterion(criteria)
    weekly = (
        WeeklyActivityProgress(date(2024, 1, 29), 0, 2)
        if criteria["kind"] == "weekly_rhythm"
        else None
    )
    assert evaluate_catalog(rule, EvaluationHistory(reversed(logs)), PLAN) == AchievementProgress(
        target, logs[-1].occurred_at, logs[-1].id, weekly
    )
    assert evaluate_catalog(rule, EvaluationHistory(logs[:-1]), PLAN) == AchievementProgress(
        partial, weekly_activity=weekly
    )


def test_rounding_deadlines_and_calendar_boundaries() -> None:
    def evaluate(
        criteria: Criteria, logs: list[AchievementLog], plan: EvaluationPlan = PLAN
    ) -> AchievementProgress:
        return evaluate_catalog(CatalogCriterion(criteria), EvaluationHistory(logs), plan)

    # 14% of 50 is exactly seven chapters, despite binary floating-point representation.
    count = replace(PLAN, target=50, is_count=True)
    assert (
        evaluate(
            {"kind": "progress", "measure": "percent", "value": 14}, [log(1, 1, 7)], count
        ).event_id
        == 1
    )
    assert not evaluate(
        {"kind": "progress", "measure": "percent", "value": 15}, [log(1, 1, 7)], count
    ).event_id
    assert (
        evaluate({"kind": "progress", "measure": "remaining", "value": 3}, [log(1, 1, 7)]).event_id
        == 1
    )
    # 7/28 elapsed = exactly 25%, hence too late for "before 25%".
    assert not evaluate(
        {"kind": "ahead_of_schedule", "percent": 50, "elapsedPercent": 25}, [log(1, 8, 5)]
    ).event_id
    assert not evaluate(
        {"kind": "since_start", "measure": "amount", "value": 5, "days": 2}, [log(1, 3, 5)]
    ).event_id
    assert not evaluate(
        {"kind": "before_target", "measure": "amount", "value": 5, "daysEarly": 2}, [log(1, 28, 5)]
    ).event_id
    assert (
        evaluate(
            {"kind": "before_target", "measure": "amount", "value": 5, "daysEarly": 0},
            [log(1, 29, 5)],
        ).event_id
        == 1
    )
    leap = replace(PLAN, start=date(2024, 2, 29))
    assert (
        evaluate(
            {"kind": "anniversary", "years": 1}, [AchievementLog(1, datetime(2025, 2, 28), 1)], leap
        ).event_id
        == 1
    )
    months = [
        AchievementLog(i, datetime.fromisoformat(stamp), 1)
        for i, stamp in enumerate(["2023-12-31", "2024-01-01", "2024-03-01"], 1)
    ]
    assert (
        evaluate(
            {"kind": "activity", "period": "month", "pattern": "distinct", "count": 3}, months
        ).event_id
        == 3
    )
    assert (
        evaluate(
            {"kind": "activity", "period": "month", "pattern": "consecutive", "count": 3}, months
        ).value
        == 2
    )


@pytest.mark.parametrize(
    "criteria",
    [
        {"kind": "finish_active_days", "days": 2, "windowDays": 3},
        {"kind": "finish_streak", "days": 2},
    ],
)
def test_finish_is_a_lifecycle_fact(criteria: Criteria) -> None:
    rule = CatalogCriterion(criteria)
    history = EvaluationHistory([log(1, 1), log(2, 3), log(3, 4), log(4, 5)])
    finish = datetime(2024, 1, 4, 12)
    assert evaluate_catalog(
        rule, history, replace(PLAN, finished_at=finish)
    ) == AchievementProgress(2, finish, 3)
    assert evaluate_catalog(rule, history, PLAN).completed_at is None
    assert (
        evaluate_catalog(
            rule, EvaluationHistory([log(2, 3)]), replace(PLAN, finished_at=finish)
        ).completed_at
        is None
    )


def test_pace_uses_closed_full_calendar_weeks_even_without_another_entry() -> None:
    rule = CatalogCriterion({"kind": "on_pace", "weeks": 2})
    history = EvaluationHistory([log(1, 1, 5)])
    assert evaluate_catalog(
        rule, history, replace(PLAN, as_of=date(2024, 1, 14))
    ) == AchievementProgress(1)
    assert evaluate_catalog(
        rule, history, replace(PLAN, as_of=date(2024, 1, 15))
    ) == AchievementProgress(2, datetime(2024, 1, 15), 1)
    assert evaluate_catalog(rule, history, replace(PLAN, target=20)).completed_at is None


def test_stable_chapter_ids_and_order_allow_unrelated_completions() -> None:
    chapter = CatalogCriterion({"kind": "chapter", "chapter": 2}, (42,))
    sequence = CatalogCriterion(
        {"kind": "chapter_sequence", "firstChapter": 1, "lastChapter": 2}, (40, 42)
    )
    history = EvaluationHistory(
        [log(1, 2, chapter=40), log(2, 3, chapter=99), log(3, 4, chapter=42)]
    )
    assert evaluate_catalog(chapter, history, PLAN) == AchievementProgress(
        1, log(3, 4).occurred_at, 3
    )
    assert evaluate_catalog(sequence, history, PLAN) == AchievementProgress(
        2, log(3, 4).occurred_at, 3
    )
    backdated = EvaluationHistory([log(1, 2, chapter=40), log(3, 1, chapter=42)])
    assert evaluate_catalog(sequence, backdated, PLAN) == AchievementProgress(1)


def test_tied_backdated_logs_decimal_crossing_and_record_baseline() -> None:
    later_id = AchievementLog(7, datetime.fromisoformat("2024-01-02T00:00:00+02:00"), 0.7)
    earlier_id = AchievementLog(2, datetime.fromisoformat("2024-01-01T22:00:00+00:00"), 0.1)
    history = EvaluationHistory([later_id, earlier_id])
    for criteria in (
        CatalogCriterion({"kind": "progress", "measure": "amount", "value": 0.8}),
        CatalogCriterion({"kind": "personal_best", "improvements": 1}),
        CatalogCriterion({"kind": "activity", "count": 2, "period": "day", "pattern": "distinct"}),
    ):
        result = evaluate_catalog(criteria, history, PLAN)
        assert result.event_id == later_id.id and result.completed_at == later_id.occurred_at


def test_finish_window_excludes_later_instants_and_identifies_first_crossing_log() -> None:
    finish = datetime.fromisoformat("2024-01-04T00:15:00+14:00")
    # The third log's calendar day is earlier than the finish day, but its instant is later.
    late = AchievementLog(3, datetime.fromisoformat("2024-01-03T23:00:00-09:00"), 1)
    history = EvaluationHistory([log(1, 1), log(2, 2), late])
    plan = replace(PLAN, finished_at=finish)
    required = CatalogCriterion({"kind": "finish_active_days", "days": 3, "windowDays": 4})
    assert evaluate_catalog(required, history, plan) == AchievementProgress(2)
    first = CatalogCriterion({"kind": "finish_active_days", "days": 1, "windowDays": 4})
    assert evaluate_catalog(first, history, plan) == AchievementProgress(1, finish, 1)
