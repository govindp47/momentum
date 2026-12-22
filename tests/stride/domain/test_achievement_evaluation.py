"""Deterministic first crossings and progress for absolute v1 criteria."""

from datetime import datetime

from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    ThresholdCriterion,
    evaluate_achievements_v1,
)
from momentum.stride.domain.enums import AchievementCondition as Condition


def test_shared_history_uses_first_crossing_and_best_progress() -> None:
    def log(event_id: int, stamp: str, value: float) -> AchievementLog:
        return AchievementLog(event_id, datetime.fromisoformat(stamp), value)

    early = log(4, "2026-01-01T23:30:00-02:00", 2)
    # Earlier instant, later local date. The streak still uses the recorded calendar days.
    earlier = log(2, "2026-01-02T00:05:00+01:00", 1)
    tied = log(3, "2026-01-02T00:05:00+01:00", 4)
    late = log(1, "2026-01-08T18:00:00", 8)
    criteria = [
        ThresholdCriterion(Condition.TOTAL_PROGRESS, 5),
        ThresholdCriterion(Condition.SINGLE_LOG, 3),
        ThresholdCriterion(Condition.STREAK_DAYS, 2),
        ThresholdCriterion(Condition.SINGLE_LOG, 9),
        ThresholdCriterion(Condition.TOTAL_PROGRESS, 100),
        ThresholdCriterion(Condition.STREAK_DAYS, 3),
    ]
    expected = [
        AchievementProgress(5, tied.occurred_at, tied.id),
        AchievementProgress(3, tied.occurred_at, tied.id),
        AchievementProgress(2, datetime(2026, 1, 2), earlier.id),
        AchievementProgress(8),
        AchievementProgress(15),
        AchievementProgress(2),
    ]
    assert evaluate_achievements_v1(criteria, [early, late, tied, earlier]) == expected
    assert evaluate_achievements_v1(criteria, []) == [AchievementProgress()] * len(criteria)
