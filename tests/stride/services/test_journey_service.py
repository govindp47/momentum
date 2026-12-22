"""Tests for JourneyService."""

from __future__ import annotations

import sqlite3
from datetime import UTC, date, datetime

import pytest

from momentum.app.context import AppContext
from momentum.config import AppConfig
from momentum.storage.database import Database
from momentum.stride.domain.enums import JourneyStatus, TrackingMethod
from momentum.stride.domain.errors import (
    DuplicateJourneyName,
    InvalidLifecycleTransition,
    InvalidMilestoneState,
    InvalidTarget,
    JourneyArchived,
    JourneyNotFound,
    ValidationError,
)
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.services.journey_service import JourneyService


def _service(db: Database) -> JourneyService:
    return AppContext(AppConfig(db.db_path.parent, db.db_path), db).stride_journey_service


class TestJourneyServiceCreate:
    def test_create_basic_journey(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="Run 1000 km",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=1000,
            unit="km",
        )

        assert journey.name == "Run 1000 km"
        assert journey.status == JourneyStatus.PLANNED
        assert journey.tracking_method == TrackingMethod.QUANTITY
        assert journey.target_value == 1000.0
        assert journey.unit == "km"

    def test_create_with_description(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="Run",
            description="Complete a running goal",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=1000,
            unit="km",
        )

        assert journey.description == "Complete a running goal"

    def test_create_with_target_date(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="Run",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=1000,
            unit="km",
            target_date=date(2026, 12, 31),
        )

        assert journey.target_date == date(2026, 12, 31)

    def test_start_date_defaults_to_today(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        assert journey.start_date == date.today()

    def test_explicit_start_date_is_preserved(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
            start_date=date(2026, 1, 1),
        )

        assert journey.start_date == date(2026, 1, 1)

    def test_create_with_milestones(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="Master DS",
            tracking_method=TrackingMethod.MILESTONE,
            target_value=3,
            milestone_names=[
                "Networking",
                "Replication",
                "Consistency",
            ],
        )

        milestones = service.get_milestones(journey)

        assert len(milestones) == 3
        assert [milestone.name for milestone in milestones] == [
            "Networking",
            "Replication",
            "Consistency",
        ]
        assert [milestone.position for milestone in milestones] == [0, 1, 2]

    def test_duplicate_name_raises(self, db: Database) -> None:
        service = _service(db)

        service.create_journey(
            name="Unique",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        with pytest.raises(DuplicateJourneyName):
            service.create_journey(
                name="Unique",
                tracking_method=TrackingMethod.COUNT,
                target_value=10,
            )

    def test_database_duplicate_is_translated_with_cause(
        self,
        db: Database,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        service = _service(db)
        service.create_journey(
            name="Unique",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )
        monkeypatch.setattr(JourneyRepository, "find_by_name", lambda _self, _name: None)

        with pytest.raises(DuplicateJourneyName) as captured:
            service.create_journey(
                name="Unique",
                tracking_method=TrackingMethod.COUNT,
                target_value=10,
            )

        assert isinstance(captured.value.__cause__, sqlite3.IntegrityError)

    def test_empty_name_raises(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(ValidationError):
            service.create_journey(
                name="",
                tracking_method=TrackingMethod.COUNT,
                target_value=10,
            )

    def test_whitespace_name_raises(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(ValidationError):
            service.create_journey(
                name="   ",
                tracking_method=TrackingMethod.COUNT,
                target_value=10,
            )

    def test_invalid_initial_milestone_uses_domain_error(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(InvalidMilestoneState):
            service.create_journey(
                name="Milestone journey",
                tracking_method=TrackingMethod.MILESTONE,
                target_value=1,
                milestone_names=["   "],
            )

    def test_zero_target_raises(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(InvalidTarget):
            service.create_journey(
                name="J",
                tracking_method=TrackingMethod.COUNT,
                target_value=0,
            )

    def test_negative_target_raises(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(InvalidTarget):
            service.create_journey(
                name="J",
                tracking_method=TrackingMethod.COUNT,
                target_value=-1,
            )


class TestJourneyServiceLifecycle:
    def test_start_records_actual_day_and_is_single_use(self, db: Database) -> None:
        stamp = datetime(2026, 3, 4, 14, tzinfo=UTC)
        context = AppContext(
            AppConfig(db.db_path.parent, db.db_path), db, stride_clock=lambda: stamp
        )
        service = context.stride_journey_service
        journey = service.create_journey(
            name="Morning Practice",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
            start_date=date(2026, 3, 1),
            target_date=date(2026, 3, 2),
        )
        assert journey.status == JourneyStatus.PLANNED
        assert journey.started_at is None
        started = service.start(journey.id)
        assert started.status == JourneyStatus.ACTIVE
        assert started.started_at == stamp
        assert started.start_date == stamp.date()
        assert started.target_date == date(2026, 3, 2)
        with pytest.raises(InvalidLifecycleTransition):
            service.start(journey.id)

    def test_repeated_pause_intervals_write_atomically(self, db: Database) -> None:
        now = [datetime(2026, 4, 1, 8, tzinfo=UTC)]
        context = AppContext(
            AppConfig(db.db_path.parent, db.db_path), db, stride_clock=lambda: now[0]
        )
        service = context.stride_journey_service
        pauses = JourneyPauseRepository(db.conn)
        journey = service.create_journey(
            name="J", tracking_method=TrackingMethod.COUNT, target_value=10
        )
        service.start(journey.id)

        db.conn.execute(
            """CREATE TEMP TRIGGER fail_pause_status BEFORE UPDATE OF status ON journeys
               WHEN NEW.status = 'paused' BEGIN SELECT RAISE(ABORT, 'injected'); END"""
        )
        with pytest.raises(sqlite3.IntegrityError, match="injected"):
            service.pause(journey.id)
        assert service.get_journey(journey.id).is_active
        assert pauses.list_for_journey(journey.id) == []
        db.conn.execute("DROP TRIGGER fail_pause_status")

        for start, end in ((2, 5), (6, 15)):
            now[0] = datetime(2026, 4, start, 10, tzinfo=UTC)
            assert service.pause(journey.id).is_paused
            with pytest.raises(InvalidLifecycleTransition):
                service.pause(journey.id)
            now[0] = datetime(2026, 4, end, 10, tzinfo=UTC)
            assert service.resume(journey.id).is_active
        recorded = pauses.list_for_journey(journey.id)
        assert [
            (p.paused_at.day, p.resumed_at.day if p.resumed_at else None) for p in recorded
        ] == [(2, 5), (6, 15)]

    def test_completed_journey_cannot_be_paused_or_manually_reopened(
        self, context: AppContext
    ) -> None:
        service = context.stride_journey_service
        journey = service.create_journey(
            name="J", tracking_method=TrackingMethod.COUNT, target_value=1
        )
        service.start(journey.id)
        context.stride_progress_service.log_progress(journey.id)
        assert service.get_journey(journey.id).is_completed

        with pytest.raises(InvalidLifecycleTransition):
            service.pause(journey.id)
        with pytest.raises(InvalidLifecycleTransition):
            service.reopen(journey.id)

    def test_get_journey_by_name(self, db: Database) -> None:
        service = _service(db)

        service.create_journey(
            name="Named",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        journey = service.get_journey("Named")

        assert journey.name == "Named"

    def test_get_journey_not_found(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(JourneyNotFound):
            service.get_journey("Nonexistent")

    def test_empty_journey_reference_uses_domain_error(self, db: Database) -> None:
        service = _service(db)

        with pytest.raises(ValidationError):
            service.get_journey("   ")


class TestJourneyServiceEdit:
    def test_edit_name(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="Old",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        updated = service.edit_journey(
            journey.name,
            new_name="New",
        )

        assert updated.name == "New"

    def test_edit_description(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        updated = service.edit_journey(
            journey.name,
            description="Updated description",
        )

        assert updated.description == "Updated description"

    def test_edit_target(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=100,
            unit="km",
        )

        updated = service.edit_journey(
            journey.name,
            target_value=250,
        )

        assert updated.target_value == 250.0

    def test_edit_target_date(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.QUANTITY,
            target_value=100,
            unit="km",
        )

        updated = service.edit_journey(
            journey.name,
            target_date=date(2026, 12, 31),
        )

        assert updated.target_date == date(2026, 12, 31)

    def test_edit_archived_raises(self, db: Database) -> None:
        service = _service(db)

        journey = service.create_journey(
            name="J",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        service.start(journey.id)
        service.archive(journey.name)

        with pytest.raises(JourneyArchived):
            service.edit_journey(
                journey.name,
                new_name="New",
            )

    def test_edit_duplicate_name_raises(self, db: Database) -> None:
        service = _service(db)

        service.create_journey(
            name="Existing",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        journey = service.create_journey(
            name="Original",
            tracking_method=TrackingMethod.COUNT,
            target_value=10,
        )

        with pytest.raises(DuplicateJourneyName):
            service.edit_journey(
                journey.name,
                new_name="Existing",
            )
