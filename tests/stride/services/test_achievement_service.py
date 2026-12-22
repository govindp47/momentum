"""Tests for AchievementService."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from momentum.app.context import AppContext
from momentum.stride.domain.enums import AchievementCondition, AchievementStone, TrackingMethod
from momentum.stride.domain.models import AchievementDraft, Journey
from momentum.stride.services.achievement_service import AchievementService


def _achievement_service(context: AppContext) -> AchievementService:
    """Return the application-configured achievement service."""
    return context.stride_achievement_service


class TestAchievements:
    def test_custom_streak_and_single_log_achievements(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="Custom rewards",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=100,
            unit="km",
            achievements=[
                AchievementDraft(
                    title="Two-day rhythm",
                    description="",
                    condition=AchievementCondition.STREAK_DAYS,
                    threshold=2,
                    stone=AchievementStone.EMBERWAKE,
                ),
                AchievementDraft(
                    title="Five at once",
                    description="",
                    condition=AchievementCondition.SINGLE_LOG,
                    threshold=5,
                    stone=AchievementStone.CRUCIBLE,
                ),
            ],
        )
        journey = context.stride_journey_service.start(journey.id)
        today = date.today()
        for day, value in ((today - timedelta(days=1), 1.0), (today, 5.0)):
            context.stride_progress_service.log_progress(
                journey.id,
                value=value,
                occurred_at=datetime(day.year, day.month, day.day, 12),
            )

        achievements = context.stride_achievement_service.get_achievements(journey)

        assert [achievement.title for achievement in achievements] == [
            "Two-day rhythm",
            "Five at once",
        ]
        assert all(achievement.is_unlocked for achievement in achievements)
        assert [achievement.stone for achievement in achievements] == [
            AchievementStone.EMBERWAKE,
            AchievementStone.CRUCIBLE,
        ]

    def test_no_achievements_with_no_data(
        self,
        context: AppContext,
    ) -> None:
        service = _achievement_service(context)

        achievements = service.get_achievements()

        keys = {achievement.key for achievement in achievements}

        assert "journeys_1" not in keys
        assert "events_10" not in keys

    def test_first_journey_achievement(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        service = _achievement_service(context)

        achievements = service.get_achievements()
        keys = {achievement.key for achievement in achievements}

        assert "journeys_1" in keys

    def test_first_step_requires_actual_progress(
        self,
        running_journey: Journey,
        context: AppContext,
    ) -> None:
        service = _achievement_service(context)

        achievements = service.get_achievements(
            running_journey,
        )

        keys = {achievement.key for achievement in achievements}

        assert f"{running_journey.id}:first_step" not in keys

        context.stride_progress_service.log_progress(
            running_journey.id,
            value=1.0,
        )

        achievements = service.get_achievements(
            running_journey,
        )

        keys = {achievement.key for achievement in achievements}

        assert f"{running_journey.id}:first_step" in keys

    def test_halfway_achievement(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="Small",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )
        journey = context.stride_journey_service.start(journey.id)

        for _ in range(5):
            context.stride_progress_service.log_progress(journey.id)

        service = _achievement_service(context)

        achievements = service.get_achievements(journey)
        keys = {achievement.key for achievement in achievements}

        assert f"{journey.id}:halfway" in keys

    def test_completed_achievement(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="Finish",
            tracking_method=TrackingMethod.COUNT,
            target_value=3,
        )
        journey = context.stride_journey_service.start(journey.id)

        for _ in range(3):
            context.stride_progress_service.log_progress(journey.id)

        service = _achievement_service(context)

        achievements = service.get_achievements(journey)
        keys = {achievement.key for achievement in achievements}

        assert f"{journey.id}:finished" in keys

    def test_streak_achievement(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="Streaker",
            tracking_method=TrackingMethod.COUNT,
            target_value=100,
        )
        journey = context.stride_journey_service.start(journey.id)

        today = date.today()

        for offset in range(6, -1, -1):
            day = today - timedelta(days=offset)

            context.stride_progress_service.log_progress(
                journey.id,
                occurred_at=datetime(
                    day.year,
                    day.month,
                    day.day,
                ),
            )

        service = _achievement_service(context)

        achievements = service.get_achievements(journey)
        keys = {achievement.key for achievement in achievements}

        assert f"{journey.id}:streak_7" in keys

    def test_no_duplicate_achievements(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )
        journey = context.stride_journey_service.start(journey.id)

        context.stride_progress_service.log_progress(journey.id)

        service = _achievement_service(context)

        achievements = service.get_achievements(journey)
        keys = [achievement.key for achievement in achievements]

        assert len(keys) == len(set(keys))

    def test_global_event_count_achievement(
        self,
        context: AppContext,
    ) -> None:
        journey = context.stride_journey_service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=100,
        )
        journey = context.stride_journey_service.start(journey.id)

        for _ in range(10):
            context.stride_progress_service.log_progress(journey.id)

        service = _achievement_service(context)

        achievements = service.get_achievements()
        keys = {achievement.key for achievement in achievements}

        assert "events_10" in keys

    def test_milestone_completion_counts_as_activity(
        self,
        milestone_journey: Journey,
        context: AppContext,
    ) -> None:
        achievement_service = _achievement_service(context)

        milestone = context.stride_milestone_service.add_milestone(
            milestone_journey,
            name="First milestone",
        )

        context.stride_progress_service.complete_milestone(
            milestone_journey.id,
            milestone.id,
        )

        achievements = achievement_service.get_achievements(
            milestone_journey,
        )

        keys = {achievement.key for achievement in achievements}

        assert f"{milestone_journey.id}:first_step" in keys
