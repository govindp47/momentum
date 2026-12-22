"""Achievement projections follow progress writes in the same transaction."""

import sqlite3
from datetime import date, datetime

import pytest

from momentum.app.context import AppContext
from momentum.stride.domain.achievement_evaluation import AchievementProgress
from momentum.stride.domain.enums import (
    AchievementCondition,
    AchievementStone,
    CountChapterMode,
    TrackingMethod,
)
from momentum.stride.domain.models import AchievementDraft
from momentum.stride.repositories.achievement_repository import AchievementRepository


def test_backdated_edits_and_deletion_replace_evidence_atomically(context: AppContext) -> None:
    repo = AchievementRepository(context.connection)
    journey = context.stride_journey_service.create_journey(
        name="Distance",
        tracking_method=TrackingMethod.QUANTITY,
        target_value=30,
        unit="km",
        start_date=date(2026, 1, 1),
        achievements=[
            AchievementDraft(
                "First ten", "", AchievementCondition.TOTAL_PROGRESS, 10.0, AchievementStone.VERDURE
            )
        ],
    )
    context.stride_journey_service.start(journey.id)
    definition = repo.list_for_journey(journey.id)[0]
    log = context.stride_progress_service
    first = log.log_progress(journey.id, value=6, occurred_at=datetime(2026, 1, 7))
    assert repo.get_by_id(definition.id).progress == AchievementProgress(6)
    second = log.log_progress(journey.id, value=5, occurred_at=datetime(2026, 1, 3))
    assert repo.get_by_id(definition.id).progress == AchievementProgress(
        10, first.occurred_at, first.id
    )
    log.edit_event(second.id, value=12)
    assert repo.get_by_id(definition.id).progress == AchievementProgress(
        10, second.occurred_at, second.id
    )

    context.connection.execute(
        """CREATE TRIGGER fail_projection BEFORE UPDATE OF progress ON journey_achievements
           BEGIN SELECT RAISE(ABORT, 'projection failure'); END"""
    )
    with pytest.raises(sqlite3.IntegrityError, match="projection failure"):
        log.delete_event(second.id)
    assert {event.id for event in log.get_history(journey.id)} == {first.id, second.id}
    assert repo.get_by_id(definition.id).progress.event_id == second.id
    context.connection.execute("DROP TRIGGER fail_projection")
    log.delete_event(second.id)
    assert repo.get_by_id(definition.id).progress == AchievementProgress(6)
    assert repo.get_by_id(definition.id).historical_completed_at is None
    assert [entry.amount for entry in context.moments_service.history()] == [-100, 100]
    assert repo.get_by_id(definition.id).moment_transaction_id is None


def test_count_chapters_qualify_through_both_entry_points(context: AppContext) -> None:
    repo = AchievementRepository(context.connection)
    draft = AchievementDraft(
        "One log", "", AchievementCondition.SINGLE_LOG, 1, AchievementStone.CONCORD
    )
    journey = context.stride_journey_service.create_journey(
        name="Chapters",
        tracking_method=TrackingMethod.COUNT,
        target_value=1,
        chapter_mode=CountChapterMode.INDIVIDUAL,
        chapter_names=["One"],
        achievements=[draft],
        start_date=date(2026, 1, 1),
    )
    chapter = context.stride_journey_service.get_milestones(journey)[0]
    context.stride_journey_service.start(journey.id)
    definition = repo.list_for_journey(journey.id)[0]
    log = context.stride_progress_service
    stamp = datetime(2026, 1, 10, 9)
    first = log.complete_milestone(journey.id, chapter.id, occurred_at=stamp)
    assert repo.get_by_id(definition.id).progress == AchievementProgress(1, stamp, first.id)
    log.reopen_milestone(journey.id, chapter.id)
    assert repo.get_by_id(definition.id).progress == AchievementProgress()
    second = log.log_progress(journey.id, milestone_id=chapter.id, occurred_at=stamp)
    assert repo.get_by_id(definition.id).progress == AchievementProgress(1, stamp, second.id)

    legacy = context.stride_journey_service.create_journey(
        name="Milestones",
        tracking_method=TrackingMethod.MILESTONE,
        target_value=1,
        milestone_names=["End"],
        achievements=[draft],
        start_date=date(2026, 1, 1),
    )
    context.stride_journey_service.start(legacy.id)
    milestone = context.stride_journey_service.get_milestones(legacy)[0]
    log.complete_milestone(legacy.id, milestone.id, occurred_at=stamp)
    assert repo.list_for_journey(legacy.id)[0].progress == AchievementProgress()
