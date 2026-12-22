"""Stride source mutations, eligibility, operation replay, and immutable Moments."""

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from functools import partial
from pathlib import Path
from threading import Barrier
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from momentum.api.app import create_app
from momentum.app.context import AppContext
from momentum.cli.main import app as cli
from momentum.config import AppConfig, get_config
from momentum.moments.domain.models import PostingKind
from momentum.storage.database import Database
from momentum.storage.migrations import MIGRATIONS
from momentum.stride.domain.enums import (
    AchievementCondition,
    AchievementStone,
    CountChapterMode,
    TrackingMethod,
)
from momentum.stride.domain.errors import (
    InvalidLifecycleTransition,
    InvalidMilestoneState,
    ProgressOperationConflict,
)
from momentum.stride.domain.models import AchievementDraft, CatalogAchievementDraft, Journey
from momentum.stride.repositories.achievement_repository import AchievementRepository

STAMP = datetime(2026, 1, 15, 12)
START = STAMP - timedelta(days=7)
NOW = datetime(2026, 3, 1, 12, tzinfo=UTC)
OP = UUID("00000000-0000-4000-8000-000000000001")


@pytest.fixture
def ctx(db: Database) -> AppContext:
    return AppContext(
        AppConfig(db.db_path.parent, db.db_path),
        db,
        stride_clock=lambda: START,
        moments_clock=lambda: NOW,
    )


def goal(
    threshold: float, kind: AchievementCondition = AchievementCondition.TOTAL_PROGRESS
) -> AchievementDraft:
    return AchievementDraft("Goal", "", kind, threshold, AchievementStone.CONCORD)


def chapters(ctx: AppContext, count: int, mode: CountChapterMode, threshold: int) -> Journey:
    draft = ctx.stride_journey_service.create_journey(
        name="Chapters",
        tracking_method=TrackingMethod.COUNT,
        target_value=count,
        start_date=STAMP.date(),
        chapter_mode=mode,
        achievements=[goal(threshold)],
        chapter_names=[f"Part {i}" for i in range(count)]
        if mode == CountChapterMode.INDIVIDUAL
        else None,
    )
    return ctx.stride_journey_service.start(draft.id)


@pytest.mark.parametrize("mode", list(CountChapterMode))
def test_halfway_chapter_plus_achievement_and_retry(
    ctx: AppContext, mode: CountChapterMode
) -> None:
    journey = chapters(ctx, 10, mode, 5)
    milestones = ctx.stride_journey_service.get_milestones(journey)
    logs = ctx.stride_progress_service
    for i in range(4):
        logs.log_progress(
            journey.id, occurred_at=STAMP, milestone_id=milestones[i].id if milestones else None
        )
    assert ctx.moments_service.balance() == 40
    chapter = milestones[4].id if milestones else None
    event = logs.log_progress(journey.id, milestone_id=chapter, occurred_at=STAMP, operation_id=OP)
    postings = ctx.moments_service.history()
    assert [(p.policy.base_amount, p.policy.boost_bps, p.amount) for p in postings[:2]] == [
        (100, 15_000, 150),
        (10, 15_000, 15),
    ]
    assert all(p.policy.version == 1 and p.recorded_at == p.effective_at == NOW for p in postings)
    assert ctx.moments_service.balance() == 205
    assert (
        logs.log_progress(journey.name, milestone_id=chapter, occurred_at=STAMP, operation_id=OP)
        == event
    )
    assert ctx.moments_service.history() == postings
    assert len(logs.get_history(journey.id)) == 5
    definition = AchievementRepository(ctx.connection).list_for_journey(journey.id)[0]
    assert definition.moment_transaction_id == postings[0].id
    assert definition.progress.completed_at == STAMP

    logs.delete_event(event.id)
    assert ctx.moments_service.balance() == 40
    assert {p.reverses_id for p in ctx.moments_service.history()[:2]} == {
        p.id for p in postings[:2]
    }
    with pytest.raises(ProgressOperationConflict, match="deleted"):
        logs.log_progress(journey.id, milestone_id=chapter, occurred_at=STAMP, operation_id=OP)


def test_auto_completion_both_entry_points_reinstate_at_compiled_boost(ctx: AppContext) -> None:
    journey = chapters(ctx, 1, CountChapterMode.INDIVIDUAL, 1)
    journeys, logs = ctx.stride_journey_service, ctx.stride_progress_service
    milestone = journeys.get_milestones(journey)[0]
    event = logs.log_progress(
        journey.id, milestone_id=milestone.id, occurred_at=STAMP, operation_id=OP
    )
    assert (
        logs.log_progress(journey.id, milestone_id=milestone.id, occurred_at=STAMP, operation_id=OP)
        == event
    )
    roots = ctx.moments_service.history()
    assert [p.amount for p in roots] == [2000, 200, 20]
    assert journeys.get_journey(journey.id).is_completed
    journeys.archive(journey.id)
    assert journeys.reopen(journey.id).is_completed
    assert ctx.moments_service.history() == roots

    logs.reopen_milestone(journey.id, milestone.id)
    assert journeys.get_journey(journey.id).is_active
    reversals = ctx.moments_service.history()[:3]
    assert [p.amount for p in reversals] == [-2000, -200, -20]
    # The replacement event has a different ID and the target now gives a lower boost.
    extra = ctx.stride_milestone_service.add_milestone(journey, name="Next")
    replacement = logs.complete_milestone(journey.id, milestone.id, occurred_at=STAMP)
    assert replacement.id != event.id and journeys.get_journey(journey.id).is_active
    restored = ctx.moments_service.history()[:2]
    assert [p.amount for p in restored] == [150, 15]
    assert all(p.kind == PostingKind.REINSTATEMENT for p in restored)
    assert [p.reverses_id for p in restored] == [p.id for p in reversals[1:]]
    definition = AchievementRepository(ctx.connection).list_for_journey(journey.id)[0]
    assert definition.moment_transaction_id == restored[0].id
    logs.complete_milestone(journey.id, extra.id, occurred_at=STAMP)
    assert journeys.get_journey(journey.id).is_completed
    assert ctx.moments_service.history()[0].reverses_id == reversals[0].id
    assert ctx.moments_service.balance() == 2185


def test_backdating_and_editing_reprice_at_each_qualifying_event(ctx: AppContext) -> None:
    journey = ctx.stride_journey_service.create_journey(
        name="Distance",
        tracking_method=TrackingMethod.QUANTITY,
        target_value=20,
        unit="km",
        start_date=STAMP.date(),
        achievements=[
            goal(10),
            goal(6, AchievementCondition.SINGLE_LOG),
            goal(2, AchievementCondition.STREAK_DAYS),
        ],
    )
    ctx.stride_journey_service.start(journey.id)
    logs = ctx.stride_progress_service
    last = logs.log_progress(journey.id, value=4, occurred_at=STAMP)
    early = logs.log_progress(journey.id, value=6, occurred_at=STAMP - timedelta(days=1))
    repo = AchievementRepository(ctx.connection)
    definitions = repo.list_for_journey(journey.id)
    assert [d.progress.event_id for d in definitions] == [last.id, early.id, last.id]
    assert all(d.moment_transaction_id is not None for d in definitions)
    assert [p.amount for p in ctx.moments_service.history()] == [150, 150, 100]
    logs.edit_event(early.id, value=20, occurred_at=STAMP - timedelta(days=3))
    changed = repo.list_for_journey(journey.id)
    assert [d.progress.event_id for d in changed] == [early.id, early.id, None]
    assert all(
        after.moment_transaction_id != before.moment_transaction_id
        for after, before in zip(changed[:2], definitions[:2], strict=True)
    )
    assert ctx.moments_service.balance() == 2400
    logs.edit_event(early.id, occurred_at=STAMP - timedelta(days=1))
    assert ctx.moments_service.history()[0].amount == 200
    assert ctx.moments_service.history()[0].kind == PostingKind.REINSTATEMENT
    logs.delete_event(early.id)
    assert ctx.moments_service.balance() == 0


def test_automatic_completion_tracks_duration_edits_and_target_changes(ctx: AppContext) -> None:
    journeys, logs = ctx.stride_journey_service, ctx.stride_progress_service
    journey = journeys.create_journey(
        name="Study",
        tracking_method=TrackingMethod.DURATION,
        unit="hours",
        target_value=2,
        start_date=STAMP.date(),
    )
    journeys.start(journey.id)
    event = logs.log_progress(journey.id, duration_seconds=3600, occurred_at=STAMP)
    assert journeys.get_journey(journey.id).is_active
    assert ctx.moments_service.history() == []
    logs.edit_event(event.id, duration_seconds=7200)
    assert journeys.get_journey(journey.id).completion_event_id == event.id
    assert ctx.moments_service.balance() == 2000
    journeys.edit_journey(journey.id, target_value=3)
    assert journeys.get_journey(journey.id).is_active
    assert ctx.moments_service.balance() == 0
    journeys.edit_journey(journey.id, target_value=2)
    assert journeys.get_journey(journey.id).is_completed
    assert ctx.moments_service.balance() == 2000
    with pytest.raises(InvalidLifecycleTransition):
        journeys.reopen(journey.id)
    logs.delete_event(event.id)
    assert journeys.get_journey(journey.id).is_active
    assert journeys.get_journey(journey.id).completion_event_id is None
    assert [p.amount for p in ctx.moments_service.history()] == [
        -2000,
        2000,
        -2000,
        2000,
    ]


def test_retry_after_edit_returns_live_event_and_a_key_is_application_wide(ctx: AppContext) -> None:
    journeys, logs = ctx.stride_journey_service, ctx.stride_progress_service
    journey = chapters(ctx, 2, CountChapterMode.REPEATING, 1)
    other = journeys.create_journey(
        name="Other", tracking_method=TrackingMethod.COUNT, target_value=2, start_date=STAMP.date()
    )
    original = logs.log_progress(journey.id, operation_id=OP)
    edited = logs.edit_event(original.id, note="Updated", occurred_at=STAMP)
    assert logs.log_progress(journey.id, operation_id=OP) == edited
    with pytest.raises(ProgressOperationConflict, match="different input"):
        logs.log_progress(other.id, operation_id=OP)
    assert len(logs.get_history(journey.id)) == 1
    assert logs.get_history(other.id) == []
    assert ctx.moments_service.balance() == 165


@pytest.mark.parametrize(
    "mutation", ["target", "event", "delete_event", "add_milestone", "delete_milestone"]
)
def test_reward_failure_rolls_back_eligibility_changing_write(
    ctx: AppContext, mutation: str
) -> None:
    journeys, logs = ctx.stride_journey_service, ctx.stride_progress_service
    milestones = ctx.stride_milestone_service
    if mutation in ("add_milestone", "delete_milestone"):
        journey = journeys.create_journey(
            name="Build",
            tracking_method=TrackingMethod.MILESTONE,
            target_value=1,
            start_date=STAMP.date(),
            milestone_names=["Last"],
        )
        journeys.start(journey.id)
        first = milestones.list_milestones(journey.id)[0]
        logs.complete_milestone(journey.id, first.id, occurred_at=STAMP)
        if mutation == "delete_milestone":
            pending = milestones.add_milestone(journey, name="Extra")
    else:
        journey = journeys.create_journey(
            name="Distance",
            tracking_method=TrackingMethod.QUANTITY,
            unit="km",
            target_value=10,
            start_date=STAMP.date(),
        )
        journeys.start(journey.id)
        event = logs.log_progress(journey.id, value=10, occurred_at=STAMP)

    before_journey = journeys.get_journey(journey.id)
    before_milestones = milestones.list_milestones(journey.id)
    before_logs = logs.get_history(journey.id)
    before_postings = ctx.moments_service.history()
    ctx.connection.execute(
        """CREATE TEMP TRIGGER fail_post AFTER INSERT ON moment_transactions
           BEGIN SELECT RAISE(ABORT, 'injected'); END"""
    )
    with pytest.raises(sqlite3.IntegrityError, match="injected"):
        if mutation == "add_milestone":
            milestones.add_milestone(journey, name="Extra")
        elif mutation == "delete_milestone":
            milestones.delete_milestone(journey, pending.id)
        elif mutation == "target":
            journeys.edit_journey(journey.id, target_value=11)
        elif mutation == "event":
            logs.edit_event(event.id, value=9)
        else:
            logs.delete_event(event.id)

    assert journeys.get_journey(journey.id) == before_journey
    assert milestones.list_milestones(journey.id) == before_milestones
    assert logs.get_history(journey.id) == before_logs
    assert ctx.moments_service.history() == before_postings


def test_legacy_milestone_target_and_stale_journey_reference(ctx: AppContext) -> None:
    journeys, milestones = ctx.stride_journey_service, ctx.stride_milestone_service
    journey = journeys.create_journey(
        name="Build",
        tracking_method=TrackingMethod.MILESTONE,
        target_value=100,
        start_date=STAMP.date(),
        milestone_names=["Finish"],
    )
    journeys.start(journey.id)
    first = journeys.get_milestones(journey)[0]
    ctx.stride_progress_service.complete_milestone(journey.id, first.id, occurred_at=STAMP)
    assert [p.amount for p in ctx.moments_service.history()] == [2000]
    pending = milestones.add_milestone(journey, name="Extra")
    assert journeys.get_journey(journey.id).is_active and ctx.moments_service.balance() == 0
    milestones.delete_milestone(journey, pending.id)
    assert ctx.moments_service.history()[0].kind == PostingKind.REINSTATEMENT
    journeys.archive(journey.id)
    with pytest.raises(InvalidMilestoneState, match="archived"):
        milestones.add_milestone(journey, name="Stale write")
    assert len(journeys.get_milestones(journey)) == 1


def test_concurrent_keyed_submissions_from_separate_connections(ctx: AppContext) -> None:
    journey = chapters(ctx, 2, CountChapterMode.REPEATING, 1)
    barrier = Barrier(2)

    def submit() -> int:
        with AppContext(ctx.config, moments_clock=lambda: NOW) as worker:
            barrier.wait(timeout=5)
            return worker.stride_progress_service.log_progress(
                journey.id, operation_id=OP, occurred_at=STAMP
            ).id

    with ThreadPoolExecutor(max_workers=2) as pool:
        submissions = [pool.submit(submit) for _ in range(2)]
        assert len({submission.result(timeout=10) for submission in submissions}) == 1
    assert len(ctx.stride_progress_service.get_history(journey.id)) == 1
    assert ctx.moments_service.balance() == 165
    with pytest.raises(ProgressOperationConflict, match="different input"):
        ctx.stride_progress_service.log_progress(
            journey.id, operation_id=OP, occurred_at=STAMP, note="changed"
        )


# Every coupled write, including each of the three postings on a final chapter.
@pytest.mark.parametrize(
    "clause",
    [
        "UPDATE OF status ON milestones",
        "INSERT ON progress_events",
        "UPDATE OF status ON journeys",
        "UPDATE OF progress ON journey_achievements",
        "UPDATE OF moment_transaction_id ON journey_achievements",
        "INSERT ON moment_transactions WHEN NEW.reason = 'chapter'",
        "INSERT ON moment_transactions WHEN NEW.reason = 'achievement'",
        "INSERT ON moment_transactions WHEN NEW.reason = 'journey'",
        "UPDATE ON stride_journey_compilations",
        "INSERT ON stride_progress_operations",
    ],
)
def test_interrupted_award_rolls_back_and_key_can_retry(ctx: AppContext, clause: str) -> None:
    journey = chapters(ctx, 1, CountChapterMode.INDIVIDUAL, 1)
    chapter = ctx.stride_journey_service.get_milestones(journey)[0]
    ctx.connection.execute(
        f"CREATE TEMP TRIGGER fail_write AFTER {clause} BEGIN SELECT RAISE(ABORT, 'injected'); END"
    )

    def log() -> None:
        ctx.stride_progress_service.log_progress(
            journey.id, milestone_id=chapter.id, operation_id=OP, occurred_at=STAMP
        )

    with pytest.raises(sqlite3.IntegrityError, match="injected"):
        log()
    assert ctx.stride_journey_service.get_journey(journey.id).is_active
    assert ctx.stride_journey_service.get_milestones(journey)[0].is_pending
    assert ctx.stride_progress_service.get_history(journey.id) == []
    assert not ctx.connection.execute("SELECT 1 FROM stride_progress_operations").fetchall()
    definition = AchievementRepository(ctx.connection).list_for_journey(journey.id)[0]
    assert definition.progress.value == 0 and definition.moment_transaction_id is None
    assert ctx.moments_service.history() == []
    ctx.connection.execute("DROP TRIGGER fail_write")
    log()
    assert ctx.moments_service.balance() == 2220


@pytest.mark.parametrize(
    "clause",
    [
        "DELETE ON progress_events",
        "UPDATE OF status ON milestones",
        "UPDATE OF status ON journeys",
        "UPDATE OF event_id ON stride_progress_operations",
        "UPDATE OF progress ON journey_achievements",
        "UPDATE OF moment_transaction_id ON journey_achievements",
        "INSERT ON moment_transactions WHEN NEW.reason = 'chapter'",
        "INSERT ON moment_transactions WHEN NEW.reason = 'achievement'",
        "INSERT ON moment_transactions WHEN NEW.reason = 'journey'",
    ],
)
def test_interrupted_undo_restores_evidence_receipt_and_postings(
    ctx: AppContext, clause: str
) -> None:
    journey = chapters(ctx, 1, CountChapterMode.INDIVIDUAL, 1)
    chapter = ctx.stride_journey_service.get_milestones(journey)[0]
    logs = ctx.stride_progress_service
    event = logs.log_progress(
        journey.id, milestone_id=chapter.id, operation_id=OP, occurred_at=STAMP
    )
    definition = AchievementRepository(ctx.connection).list_for_journey(journey.id)[0]
    roots = ctx.moments_service.history()
    ctx.connection.execute(
        f"CREATE TEMP TRIGGER fail_undo AFTER {clause} BEGIN SELECT RAISE(ABORT, 'injected'); END"
    )
    with pytest.raises(sqlite3.IntegrityError, match="injected"):
        logs.delete_event(event.id)
    assert (
        logs.log_progress(journey.id, milestone_id=chapter.id, operation_id=OP, occurred_at=STAMP)
        == event
    )
    assert ctx.stride_journey_service.get_journey(journey.id).is_completed
    assert ctx.stride_journey_service.get_milestones(journey)[0].is_completed
    assert AchievementRepository(ctx.connection).get_by_id(definition.id) == definition
    assert ctx.moments_service.history() == roots
    ctx.connection.execute("DROP TRIGGER fail_undo")
    logs.delete_event(event.id)
    assert ctx.moments_service.balance() == 0


def test_failed_checkpoint_rewind_restores_all_logs_chapters_and_postings(ctx: AppContext) -> None:
    journey = chapters(ctx, 3, CountChapterMode.INDIVIDUAL, 3)
    journeys = ctx.stride_journey_service
    logs = ctx.stride_progress_service
    milestones = journeys.get_milestones(journey)
    first, second, third = [
        logs.log_progress(journey.id, milestone_id=chapter.id, occurred_at=STAMP)
        for chapter in milestones
    ]
    earned = ctx.moments_service.history()
    ctx.connection.execute(
        """CREATE TEMP TRIGGER fail_rewind AFTER INSERT ON moment_transactions
           WHEN NEW.reason = 'achievement' BEGIN SELECT RAISE(ABORT, 'injected'); END"""
    )

    with pytest.raises(sqlite3.IntegrityError, match="injected"):
        logs.rewind(journey.id, second.id, expected_ids=[second.id, third.id])

    assert logs.get_history(journey.id) == [third, second, first]
    assert all(chapter.is_completed for chapter in journeys.get_milestones(journey))
    assert journeys.get_journey(journey.id).is_completed
    assert ctx.moments_service.history() == earned

    ctx.connection.execute("DROP TRIGGER fail_rewind")
    logs.rewind(journey.id, second.id, expected_ids=[second.id, third.id])
    assert logs.get_history(journey.id) == [first]
    assert ctx.moments_service.balance() == 10


def test_mixed_offsets_append_and_full_replay_use_the_same_crossing(ctx: AppContext) -> None:
    journeys, logs = ctx.stride_journey_service, ctx.stride_progress_service
    journey = journeys.create_journey(
        name="Calendar days",
        tracking_method=TrackingMethod.QUANTITY,
        unit="km",
        target_value=20,
        start_date=STAMP.date(),
        achievements=[
            goal(2, AchievementCondition.STREAK_DAYS),
            CatalogAchievementDraft(
                "Two active days",
                "",
                AchievementStone.CONCORD,
                {"kind": "activity", "period": "day", "pattern": "consecutive", "count": 2},
            ),
        ],
    )
    journeys.start(journey.id)
    first = logs.log_progress(
        journey.id, value=4, occurred_at=datetime.fromisoformat("2026-01-16T01:00:00+05:30")
    )
    second = logs.log_progress(
        journey.id, value=6, occurred_at=datetime.fromisoformat("2026-01-15T22:00:00+00:00")
    )
    repo = AchievementRepository(ctx.connection)
    definitions = repo.list_for_journey(journey.id)
    assert [definition.progress.event_id for definition in definitions] == [second.id, second.id]
    initial = ctx.moments_service.history()
    assert [posting.amount for posting in initial] == [150, 150]
    journeys.refresh_achievements(journey.id)
    assert repo.list_for_journey(journey.id) == definitions
    assert ctx.moments_service.history() == initial
    logs.delete_event(first.id)
    assert ctx.moments_service.balance() == 0


def test_v15_upgrade_replays_existing_paid_chapters_and_keeps_legacy_chapters_unpaid(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = AppConfig(tmp_path, tmp_path / "v14.db")
    with monkeypatch.context() as patch:
        patch.setattr(
            "momentum.storage.migrations.MIGRATIONS",
            tuple(m for m in MIGRATIONS if m.version <= 14),
        )
        with Database(config.db_path) as db, db.transaction():
            db.conn.execute(
                """INSERT INTO journeys(id, name, tracking_method, chapter_mode, target_value,
                                         start_date, created_at, updated_at)
                   VALUES (1, 'Rounds', 'count', 'repeating', 4,
                           '2026-01-01', '2026-01-01', '2026-01-01')"""
            )
            db.conn.execute(
                """INSERT INTO progress_events(journey_id, event_type, value, occurred_at, created_at)
                   VALUES (1, 'progress', 1, '2026-01-01T09:00:00', '2026-01-01'),
                          (1, 'progress', 1, '2026-01-02T09:00:00', '2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO moment_transactions(kind, source_context, source_type, source_id,
                         entitlement_key, reason, policy_version, base_amount,
                         boost_bps, amount, effective_at, recorded_at)
                   VALUES ('award', 'stride', 'progress_event', '2', 'journey:1:progress_event:2',
                           'chapter', 1, 10, 20000, 20, ?, ?)""",
                (NOW.isoformat(), NOW.isoformat()),
            )
            db.conn.execute(
                """CREATE TRIGGER interrupt_compilation_upgrade BEFORE UPDATE ON progress_events
                   BEGIN SELECT RAISE(ABORT, 'injected'); END"""
            )
    with pytest.raises(RuntimeError, match="Migration v15 failed"), Database(config.db_path):
        pass
    with sqlite3.connect(config.db_path) as conn:
        assert conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone() == (14,)
        assert not conn.execute(
            "SELECT 1 FROM sqlite_master WHERE name='stride_journey_compilations'"
        ).fetchall()
        conn.execute("DROP TRIGGER interrupt_compilation_upgrade")

    with AppContext(config, moments_clock=lambda: NOW) as context:
        assert context.moments_service.balance() == 20
        context.stride_progress_service.log_progress(1, occurred_at=STAMP)
        assert [posting.amount for posting in context.moments_service.history()] == [
            15,
            15,
            -20,
            20,
        ]
        assert context.connection.execute("PRAGMA foreign_key_check").fetchall() == []
    with AppContext(config, moments_clock=lambda: NOW) as context:
        context.stride_progress_service.log_progress(1, occurred_at=STAMP)
        assert context.moments_service.balance() == 2050
        compiled = context.moments_service.history()
        context.stride_journey_service.refresh_achievements(1)
        assert context.moments_service.history() == compiled


def test_v11_migrated_accomplishments_stay_unpaid_after_restore_and_recompletion(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = AppConfig(tmp_path, tmp_path / "v11.db")
    with monkeypatch.context() as patch:
        patch.setattr(
            "momentum.storage.migrations.MIGRATIONS",
            tuple(m for m in MIGRATIONS if m.version <= 11),
        )
        with Database(config.db_path) as db, db.transaction():
            db.conn.execute(
                """INSERT INTO journeys(id, name, tracking_method, chapter_mode, target_value, status,
                       archived_from_status, start_date, created_at, updated_at)
                   VALUES (5,'Old chapters','count','individual',1,'archived','completed',
                           '2026-01-01','2026-01-01','2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO milestones(id, journey_id, name, position, status, created_at, completed_at)
                   VALUES (6,5,'Last',0,'completed','2026-01-01','2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO progress_events(id, journey_id, milestone_id, event_type, value, occurred_at, created_at)
                   VALUES (7,5,6,'progress',1,'2026-01-02','2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO journey_achievements(journey_id, title, stone, position, created_at,
                       criterion, progress, completed_at, completion_event_id)
                   VALUES (5,'Historical','concord',0,'2026-01-01',
                       '{"version":1,"kind":"single_log","threshold":1}',
                       '{"version":1,"value":1}', '2026-01-02',7)"""
            )
            db.conn.execute(
                """INSERT INTO journeys(id, name, tracking_method, chapter_mode, target_value, status,
                       start_date, created_at, updated_at)
                   VALUES (8,'In progress','count','repeating',2,'active',
                           '2026-01-01','2026-01-01','2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO progress_events(journey_id, event_type, value, occurred_at, created_at)
                   VALUES (8,'progress',1,'2026-01-02','2026-01-02')"""
            )
            db.conn.execute(
                """INSERT INTO journey_achievements(journey_id, title, stone, position, created_at,
                       criterion, progress)
                   VALUES (8,'Still pending','concord',0,'2026-01-01',
                       '{"version":1,"kind":"total_progress","threshold":2}',
                       '{"version":1,"value":1}')"""
            )
            db.conn.execute(
                """CREATE TRIGGER interrupt_upgrade AFTER UPDATE ON journey_achievements
                   BEGIN SELECT RAISE(ABORT, 'injected'); END"""
            )
    with pytest.raises(RuntimeError, match="Migration v12 failed"), Database(config.db_path):
        pass
    with sqlite3.connect(config.db_path) as conn:
        assert conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone() == (11,)
        assert (
            conn.execute(
                "SELECT 1 FROM sqlite_master WHERE name='stride_progress_operations'"
            ).fetchone()
            is None
        )
        conn.execute("DROP TRIGGER interrupt_upgrade")
    with AppContext(config, moments_clock=lambda: NOW) as context:
        assert context.stride_journey_service.reopen(5).is_completed
        context.stride_progress_service.reopen_milestone(5, 6)
        context.stride_progress_service.complete_milestone(5, 6, occurred_at=STAMP)
        assert context.stride_journey_service.get_journey(5).is_completed
        d = AchievementRepository(context.connection).list_for_journey(5)[0]
        assert d.progress.completed_at == STAMP and d.historical_completed_at == datetime(
            2026, 1, 2
        )
        assert d.moment_transaction_id is None
        assert context.moments_service.history() == []
    with AppContext(config, moments_clock=lambda: NOW) as context:
        # An existing, unfinished achievement first crossed after rollout can earn.
        context.stride_progress_service.log_progress(8, occurred_at=STAMP)
        assert [p.amount for p in context.moments_service.history()] == [2000, 200, 20]
        assert context.connection.execute("PRAGMA foreign_key_check").fetchall() == []


def test_api_and_cli_share_earning_and_operation_receipts(
    isolated_db: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    configured_context = partial(AppContext, stride_clock=lambda: START, moments_clock=lambda: NOW)
    monkeypatch.setattr("momentum.app.lifespan.AppContext", configured_context)
    monkeypatch.setattr("momentum.app.context.AppContext", configured_context)
    config = get_config()
    with configured_context(config) as context:
        journey = chapters(context, 2, CountChapterMode.REPEATING, 1)
    url = f"/api/v1/stride/journeys/{journey.id}/progress"
    with TestClient(create_app(lambda: config)) as client:
        credentials = {"username": "owner", "password": "correct horse battery"}
        assert (
            client.post("/api/v1/auth/signup", json={"name": "Owner", **credentials}).status_code
            == 201
        )
        assert client.post("/api/v1/auth/login", json=credentials).status_code == 200
        headers = {"Idempotency-Key": str(OP)}
        payload = {"occurred_at": STAMP.isoformat()}
        posted = client.post(url, headers=headers, json=payload)
        assert posted.status_code == 201
        assert client.post(url, headers=headers, json=payload).json() == posted.json()
        assert (
            client.post(url, headers=headers, json={**payload, "note": "other"}).status_code == 409
        )
        assert (
            client.post(url, headers={"Idempotency-Key": "invalid"}, json=payload).status_code
            == 422
        )

        def cli_log(key: UUID) -> None:
            result = CliRunner().invoke(
                cli,
                [
                    "stride",
                    "progress",
                    "log",
                    journey.name,
                    "--operation-id",
                    str(key),
                    "--date",
                    "2026-01-15",
                    "--time",
                    "12:00",
                ],
            )
            assert result.exit_code == 0, result.output

        cli_log(OP)
        second = UUID(int=2)
        cli_log(second)
        replay = client.post(url, headers={"Idempotency-Key": str(second)}, json=payload)
        assert replay.status_code == 201 and replay.json()["id"] != posted.json()["id"]
        assert client.delete(f"/api/v1/stride/progress/{posted.json()['id']}").status_code == 204
        assert client.post(url, headers=headers, json=payload).status_code == 409
    with AppContext(config) as context:
        assert len(context.stride_progress_service.get_history(journey.id)) == 1
        postings = context.moments_service.history()
        assert all(posting.effective_at == NOW for posting in postings)
        assert [p.amount for p in postings] == [15, -20, -2000, -15, 2000, 20, 150, 15]
