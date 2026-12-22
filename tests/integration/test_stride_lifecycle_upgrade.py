"""Storage guarantees for explicit journey starts and persistent pauses."""

import sqlite3
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import pytest

from momentum.storage.database import Database
from momentum.storage.migrations import MIGRATIONS, run_migrations
from momentum.stride.domain.errors import JourneyHistoryConflict
from momentum.stride.domain.journey_calendar import JourneyPause
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import JourneyRepository

LIFECYCLE_MIGRATION = next(migration for migration in MIGRATIONS if migration.version == 16)
PRE_LIFECYCLE_MIGRATIONS = tuple(migration for migration in MIGRATIONS if migration.version < 16)


def test_upgrade_preserves_journey_evidence_and_initializes_open_pauses(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "lifecycle.db"
    with monkeypatch.context() as old_schema:
        old_schema.setattr("momentum.storage.migrations.MIGRATIONS", PRE_LIFECYCLE_MIGRATIONS)
        with Database(path) as db:
            db.conn.execute(
                """INSERT INTO journeys (
                       id, name, tracking_method, target_value, status, archived_from_status,
                       start_date, created_at, updated_at
                   ) VALUES
                       (3, 'Paused', 'count', 5, 'paused', NULL,
                        '2026-02-01', '2026-01-29', '2026-02-07T08:00:00'),
                       (4, 'Archived', 'count', 5, 'archived', 'active',
                        '2026-02-01', '2026-01-29', '2026-02-08T08:00:00'),
                       (5, 'Finished', 'count', 1, 'archived', 'completed',
                        '2026-02-01', '2026-02-01', '2026-02-05T08:00:00'),
                       (99, 'Removed', 'count', 8, 'active', NULL,
                        '2026-02-01', '2026-01-29', '2026-02-01')"""
            )
            db.conn.execute("DELETE FROM journeys WHERE id = 99")
            db.conn.execute(
                """INSERT INTO milestones (id, journey_id, name, position, created_at)
                   VALUES (11, 5, 'First step', 0, '2026-02-01')"""
            )
            db.conn.execute(
                """INSERT INTO progress_events (
                       id, journey_id, milestone_id, event_type, value, occurred_at, created_at
                   ) VALUES (12, 5, 11, 'progress', 1, '2026-02-03', '2026-02-03')"""
            )
            db.conn.execute(
                """UPDATE journeys SET completed_at = '2026-02-03', completion_event_id = 12
                   WHERE id = 5"""
            )
            db.conn.execute(
                """INSERT INTO journey_achievements (
                       id, journey_id, title, stone, position, created_at, criterion,
                       completed_at, completion_event_id
                   ) VALUES (13, 5, 'First step', 'lodestar', 0, '2026-02-01',
                       '{"version":1,"kind":"total_progress","threshold":1}', '2026-02-03', 12)"""
            )
            db.conn.execute(
                """INSERT INTO stride_journey_compilations (journey_id, last_event_id, total)
                   VALUES (5, 12, '1')"""
            )
            db.conn.execute(
                """INSERT INTO stride_progress_operations (operation_id, request_digest, event_id)
                   VALUES ('old-command', 'original-digest', 12)"""
            )

    with Database(path) as db:
        conn = db.conn
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert tuple(
            conn.execute(
                """SELECT j.status, j.archived_from_status, j.started_at, e.id, m.id, a.id,
                          c.total, o.request_digest
                   FROM journeys j
                   JOIN progress_events e ON e.id = j.completion_event_id
                   JOIN milestones m ON m.id = e.milestone_id
                   JOIN journey_achievements a ON a.completion_event_id = e.id
                   JOIN stride_journey_compilations c ON c.last_event_id = e.id
                   JOIN stride_progress_operations o ON o.event_id = e.id
                   WHERE j.id = 5"""
            ).fetchone()
        ) == ("archived", "completed", "2026-02-01T00:00:00", 12, 11, 13, "1", "original-digest")
        pauses = JourneyPauseRepository(conn)
        assert pauses.list_for_journey(3) == [JourneyPause(datetime(2026, 2, 7, 8))]
        assert pauses.list_for_journey(4) == [JourneyPause(datetime(2026, 2, 8, 8))]
        assert pauses.list_for_journey(5) == []
        created = conn.execute(
            """INSERT INTO journeys
                   (name, tracking_method, target_value, status, start_date, created_at, updated_at)
               VALUES ('Planned', 'count', 5, 'planned',
                       '2026-02-10', '2026-02-09', '2026-02-09')"""
        )
        assert created.lastrowid == 100
        assert conn.execute("SELECT started_at FROM journeys WHERE id = 100").fetchone()[0] is None
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("UPDATE journeys SET started_at = '2026-02-09' WHERE id = 100")


def test_rebuild_foreign_key_violation_rolls_back_and_restores_enforcement(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = Database(tmp_path / "failed-lifecycle.db")
    with monkeypatch.context() as old_schema:
        old_schema.setattr("momentum.storage.migrations.MIGRATIONS", PRE_LIFECYCLE_MIGRATIONS)
        db.connect()

    broken = replace(
        LIFECYCLE_MIGRATION,
        statements=(
            *LIFECYCLE_MIGRATION.statements,
            """INSERT INTO stride_journey_pauses (journey_id, paused_at)
               VALUES (999, '2026-02-01T10:00:00')""",
        ),
    )
    try:
        monkeypatch.setattr(
            "momentum.storage.migrations.MIGRATIONS", (*PRE_LIFECYCLE_MIGRATIONS, broken)
        )
        with pytest.raises(RuntimeError, match="Foreign key check failed"):
            run_migrations(db.conn)
        assert db.conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert db.conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0] == 15
        assert "started_at" not in {
            row[1] for row in db.conn.execute("PRAGMA table_info(journeys)")
        }
    finally:
        db.close()


def test_restart_group_migration_keeps_preexisting_journeys_independent(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "restart-groups.db"
    with monkeypatch.context() as old_schema:
        old_schema.setattr(
            "momentum.storage.migrations.MIGRATIONS",
            (*PRE_LIFECYCLE_MIGRATIONS, LIFECYCLE_MIGRATION),
        )
        with Database(path) as db:
            db.conn.execute(
                """INSERT INTO journeys (
                       id, name, tracking_method, target_value, status, start_date,
                       created_at, updated_at, completed_at
                   ) VALUES (4, 'Original', 'count', 1, 'completed', '2026-02-01',
                             '2026-02-01', '2026-02-02', '2026-02-02')"""
            )

    with Database(path) as db:
        journeys = JourneyRepository(db.conn)
        original = journeys.get_by_id(4)
        assert original.is_completed and original.completed_at == datetime(2026, 2, 2)
        assert original.restart_group_id is None
        assert original.run_number is None
        assert journeys.list_restart_group(original.id) == [original]
        journeys.number_original_run(original.id)
        copy = journeys.create(
            name=original.name,
            description="",
            tracking_method=original.tracking_method,
            target_value=original.target_value,
            unit=original.unit,
            start_date=original.start_date,
            restart_group_id=original.id,
            run_number=2,
        )
        root, restarted = journeys.list_restart_group(original.id)
        assert (root.run_number, restarted.run_number) == (1, 2)
        assert journeys.get_by_name(original.name) == root
        journeys.delete(original.id)
        assert journeys.list_restart_group(original.id) == [copy]

    with Database(path) as db:
        assert JourneyRepository(db.conn).list_restart_group(original.id) == [copy]


def test_run_number_upgrade_preserves_existing_branches_and_titles(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "existing-runs.db"
    with monkeypatch.context() as old_schema:
        old_schema.setattr(
            "momentum.storage.migrations.MIGRATIONS",
            tuple(migration for migration in MIGRATIONS if migration.version <= 17),
        )
        with Database(path) as db:
            db.conn.execute(
                """INSERT INTO journeys (
                       id, name, tracking_method, target_value, status, start_date,
                       created_at, updated_at, restart_group_id
                   ) VALUES
                       (4, 'Reading', 'count', 1, 'completed', '2026-02-01',
                        '2026-02-01', '2026-02-02', NULL),
                       (9, 'Unrelated', 'count', 1, 'planned', '2026-02-01',
                        '2026-02-01', '2026-02-01', NULL),
                       (14, 'Reading (Run 2)', 'count', 1, 'active', '2026-02-02',
                        '2026-02-02', '2026-02-02', 4),
                       (23, 'Second edition', 'count', 1, 'planned', '2026-02-03',
                        '2026-02-03', '2026-02-03', 4)"""
            )

    with Database(path) as db:
        journeys = JourneyRepository(db.conn)
        runs = journeys.list_restart_group(4)
        assert [(run.id, run.name, run.run_number) for run in runs] == [
            (4, "Reading", 1),
            (14, "Reading (Run 2)", 2),
            (23, "Second edition", 3),
        ]
        assert journeys.get_by_id(9).run_number is None
        assert db.conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_pause_timestamps_and_interval_constraints_survive_reopening(db: Database) -> None:
    db.conn.execute(
        """INSERT INTO journeys
               (id, name, tracking_method, target_value, start_date, created_at, updated_at)
           VALUES (1, 'Count journey', 'count', 10, '2026-02-01', '2026-02-01', '2026-02-01')"""
    )
    pauses = JourneyPauseRepository(db.conn)
    paused_at = datetime.fromisoformat("2026-02-03T20:10:00.123456+05:30")
    resumed_at = datetime.fromisoformat("2026-02-03T14:40:00.123457+00:00")
    pauses.pause(1, paused_at)
    with pytest.raises(sqlite3.IntegrityError):
        db.conn.execute(
            """INSERT INTO stride_journey_pauses (journey_id, paused_at)
               VALUES (1, '2026-02-03T16:00:00+00:00')"""
        )
    with pytest.raises(JourneyHistoryConflict, match="before the corresponding pause"):
        pauses.resume(1, datetime.fromisoformat("2026-02-03T14:40:00.123455+00:00"))
    pauses.resume(1, resumed_at)
    with pytest.raises(JourneyHistoryConflict, match="before the previous resume"):
        pauses.pause(1, paused_at)
    another_pause = datetime(2026, 2, 10, 10)
    with pytest.raises(RuntimeError), db.transaction():
        pauses.pause(1, another_pause)
        raise RuntimeError("abort update")
    assert pauses.list_for_journey(1) == [JourneyPause(paused_at, resumed_at)]
    pauses.pause(1, another_pause)

    with Database(db.db_path) as reopened:
        assert JourneyPauseRepository(reopened.conn).list_for_journey(1) == [
            JourneyPause(paused_at, resumed_at),
            JourneyPause(another_pause),
        ]
        reopened.conn.execute("DELETE FROM journeys WHERE id = 1")
        assert JourneyPauseRepository(reopened.conn).list_for_journey(1) == []
