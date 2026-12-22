"""Reject invalid configurations before saving a journey or its rewards."""

from datetime import date

import pytest

from momentum.stride.domain.catalog_criteria import Criteria, bind_criterion
from momentum.stride.domain.enums import TrackingMethod
from momentum.stride.domain.errors import ValidationError


@pytest.mark.parametrize(
    "criteria",
    [
        {"kind": "progress", "measure": "remaining", "value": 10},
        {"kind": "single_log", "measure": "percent", "value": 101},
        {"kind": "activity", "period": "day", "pattern": "consecutive", "count": 0},
        {"kind": "log_count", "count": -2},
        {"kind": "since_start", "measure": "amount", "value": 11, "days": 2},
        {"kind": "before_target", "measure": "amount", "value": 1, "daysEarly": -1},
        {"kind": "ahead_of_schedule", "percent": 101, "elapsedPercent": 10},
        {"kind": "on_pace", "weeks": 0},
        {"kind": "finish_active_days", "days": 3, "windowDays": 2},
        {"kind": "finish_streak", "days": 0},
        {"kind": "weekly_rhythm", "activeDays": 8, "weeks": 1},
        {"kind": "anniversary", "years": 0},
        {"kind": "personal_best", "improvements": 0},
        {"kind": "period_total", "value": -1, "period": "month"},
        {"kind": "comeback", "inactiveDays": 0},
        {"kind": "comeback_streak", "inactiveDays": -1, "streakDays": 1},
        {"kind": "comeback_activity", "inactiveDays": 1, "activeDays": 2, "windowDays": 1},
        {"kind": "chapter", "chapter": 3},
        {"kind": "chapter_sequence", "firstChapter": 2, "lastChapter": 1},
    ],
)
def test_catalog_domain_rejects_invalid_presets(criteria: Criteria) -> None:
    with pytest.raises(ValidationError):
        bind_criterion(
            criteria,
            method=TrackingMethod.QUANTITY,
            target=10,
            start=date(2024, 1, 1),
            deadline=date(2024, 2, 1),
            mode=None,
            chapter_ids=(),
        )
