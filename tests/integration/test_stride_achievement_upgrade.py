"""Populated v9 replay, rollback, and repeated startup through production entry points."""

import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from momentum.api.app import create_app
from momentum.app.context import AppContext
from momentum.cli.main import app as cli
from momentum.config import AppConfig, get_config
from momentum.storage.database import Database
from momentum.storage.migrations import MIGRATIONS
from momentum.stride.domain.achievement_evaluation import AchievementProgress
from momentum.stride.domain.enums import AchievementCondition, AchievementStone, TrackingMethod
from momentum.stride.domain.models import AchievementDraft
from momentum.stride.repositories.achievement_repository import AchievementRepository


@pytest.fixture
def v9(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AppConfig:
    monkeypatch.setenv("MOMENTUM_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("MOMENTUM_ENVIRONMENT", "test")
    config = get_config()
    with monkeypatch.context() as patch:
        patch.setattr(
            "momentum.storage.migrations.MIGRATIONS", tuple(m for m in MIGRATIONS if m.version <= 9)
        )
        with Database(config.db_path) as db, db.transaction():
            db.conn.executemany(
                """INSERT INTO journeys (id, name, tracking_method, target_value, status,
                       archived_from_status, start_date, created_at, updated_at)
                   VALUES (?, ?, 'count', 100, ?, ?, '2026-01-01', '2026-01-05', '2026-12-01')""",
                [(7, "Archived", "archived", "completed"), (8, "Finished", "completed", None)],
            )
            insert = """INSERT INTO journey_achievements
                    (id, journey_id, position, title, description, condition, threshold, stone, created_at)
                    VALUES (?, ?, ?, ?, 'Original description', ?, ?, 'verdure', '2026-01-05T12:30:00')"""
            db.conn.executemany(
                insert,
                [
                    (
                        100 - i,
                        7,
                        i,
                        f"Goal {i}",
                        "total_progress",
                        2.0000000000000004 if i == 2 else i + 1,
                    )
                    for i in range(23)
                ],
            )
            db.conn.executemany(
                insert,
                [
                    (130, 8, 0, "One count", "single_log", 0.75),
                    (131, 8, 1, "Two days", "streak_days", 2),
                    (200, 8, 2, "Deleted", "single_log", 1),
                ],
            )
            db.conn.execute("DELETE FROM journey_achievements WHERE id=200")
            db.conn.executemany(
                """INSERT INTO progress_events(id, journey_id, event_type, value, occurred_at, created_at)
                   VALUES (?, ?, 'progress', 1, ?, '2026-02-01')""",
                [
                    (10, 7, "2026-01-02T15:00:00"),
                    (12, 7, "2026-01-02T15:00:00"),
                    (15, 8, "2026-01-03T12:00:00"),
                    (18, 8, "2026-01-02T11:00:00"),
                ],
            )
    return config


@pytest.mark.parametrize("first_adapter", ["api", "cli"])
def test_upgrade_and_repeat_startup(v9: AppConfig, first_adapter: str) -> None:
    def open_api() -> None:
        with TestClient(create_app(config_factory=lambda: v9)) as client:
            assert client.get("/api/v1/stride/achievements").status_code == 401

    def open_cli() -> None:
        result = CliRunner().invoke(cli, ["stride", "achievements", "show", "Finished"])
        assert result.exit_code == 0, result.output
        assert "One count" in result.output and "Two days" in result.output

    if first_adapter == "api":
        open_api()
        open_cli()
    else:
        open_cli()
        open_api()

    with AppContext(v9) as context:
        repo = AchievementRepository(context.connection)
        archived = context.stride_journey_service.get_journey(7)
        assert archived.is_archived and archived.boost_policy_version == 1
        assert archived.start_date == date(2026, 1, 1) and archived.created_at.date() == date(
            2026, 1, 5
        )
        definitions = repo.list_for_journey(7)
        assert [d.id for d in definitions] == list(range(100, 77, -1))
        first, second, third = definitions[:3]
        assert first.progress.event_id == 10 and second.progress.event_id == 12
        assert (
            second.progress.completed_at
            == second.historical_completed_at
            == datetime(2026, 1, 2, 15)
        )
        assert third.threshold == 2.0000000000000004 and third.progress == AchievementProgress(2)
        assert third.historical_completed_at is None
        assert all(d.moment_transaction_id is None for d in definitions)
        assert repo.get_by_id(130).progress == AchievementProgress(
            0.75, datetime(2026, 1, 2, 11), 18
        )
        assert repo.get_by_id(131).progress == AchievementProgress(2, datetime(2026, 1, 3), 15)
        assert context.moments_service.balance() == 0 and context.moments_service.history() == []
        assert context.connection.execute("PRAGMA foreign_key_check").fetchall() == []

        export = context.stride_export_service.export_json(journey=archived)
        assert export.content
        payload = json.loads(export.content)
        assert payload["version"] == 2
        assert payload["journeys"][0]["achievements"][2] == {
            "id": 98,
            "journey_id": 7,
            "title": "Goal 2",
            "description": "Original description",
            "stone": "verdure",
            "position": 2,
            "condition": "total_progress",
            "threshold": 2.0000000000000004,
            "created_at": "2026-01-05T12:30:00",
        }
        new = context.stride_journey_service.create_journey(
            name="New journey",
            tracking_method=TrackingMethod.COUNT,
            target_value=2,
            start_date=date(2026, 2, 1),
            achievements=[
                AchievementDraft(
                    "Later", "", AchievementCondition.SINGLE_LOG, 1.0, AchievementStone.CRUCIBLE
                )
            ],
        )
        assert repo.list_for_journey(new.id)[0].id == 201

        # A subsequent correction may clear live eligibility, but never the import baseline.
        context.stride_progress_service.delete_event(15)
        changed = repo.get_by_id(131)
        assert changed.progress == AchievementProgress(1)
        assert changed.historical_completed_at == datetime(2026, 1, 3)
    with AppContext(v9) as restarted:
        saved = AchievementRepository(restarted.connection).get_by_id(131)
        assert saved == changed
        assert restarted.moments_service.history() == []


@pytest.mark.parametrize("interrupt", [False, True])
def test_upgrade_preserves_fractional_historical_goal_and_corrected_chapter_date(
    v9: AppConfig, monkeypatch: pytest.MonkeyPatch, interrupt: bool
) -> None:
    with sqlite3.connect(v9.db_path) as conn:
        conn.execute(
            """INSERT INTO journeys
                   (id, name, tracking_method, unit, target_value, status, archived_from_status,
                    start_date, created_at, updated_at)
               VALUES (9, 'Historical distance', 'quantity', 'km', 0.8, 'archived', 'completed',
                       '2026-01-01', '2026-01-01', '2026-01-04')"""
        )
        conn.executemany(
            """INSERT INTO progress_events
                   (journey_id, event_type, value, occurred_at, created_at)
               VALUES (9, 'progress', ?, ?, '2026-01-04')""",
            [(0.1, "2026-01-02"), (0.7, "2026-01-03")],
        )
        conn.execute(
            """INSERT INTO journeys
                   (id, name, tracking_method, chapter_mode, target_value, status, start_date,
                    created_at, updated_at)
               VALUES (10, 'Historical chapters', 'count', 'individual', 1, 'completed',
                       '2026-01-01', '2026-01-01', '2026-01-05')"""
        )
        conn.execute(
            """INSERT INTO milestones
                   (id, journey_id, name, position, status, created_at, completed_at)
               VALUES (1, 10, 'Chapter', 0, 'completed', '2026-01-01', '2026-01-05')"""
        )
        conn.execute(
            """INSERT INTO progress_events
                   (journey_id, milestone_id, event_type, value, occurred_at, created_at)
               VALUES (10, 1, 'progress', 1, '2026-01-02', '2026-01-05')"""
        )
    if interrupt:
        with monkeypatch.context() as patch:
            patch.setattr(
                "momentum.storage.migrations.MIGRATIONS",
                tuple(migration for migration in MIGRATIONS if migration.version <= 13),
            )
            with Database(v9.db_path) as db:
                db.conn.execute(
                    """CREATE TRIGGER interrupt_v14 AFTER UPDATE OF historical_goal_met ON journeys
                       BEGIN SELECT RAISE(ABORT, 'injected'); END"""
                )
        with pytest.raises(RuntimeError, match="Migration v14 failed"), AppContext(v9):
            pass
        with sqlite3.connect(v9.db_path) as conn:
            assert conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone() == (13,)
            assert conn.execute("SELECT completed_at FROM milestones WHERE id = 1").fetchone() == (
                "2026-01-05",
            )
            conn.execute("DROP TRIGGER interrupt_v14")

    for _ in range(2):
        with AppContext(v9) as context:
            journeys = context.stride_journey_service
            assert journeys.get_journey(9).historical_goal_met
            journey = journeys.get_journey(10)
            assert journeys.get_milestones(journey)[0].completed_at == datetime(2026, 1, 2)
            assert context.moments_service.history() == []
    with AppContext(v9) as context:
        restored = context.stride_journey_service.reopen(9)
        assert restored.is_completed and restored.completed_at is None
        context.stride_journey_service.refresh_achievements(9)
        assert context.moments_service.history() == []


def test_interrupted_replay_rolls_back_schema_data_and_version(v9: AppConfig) -> None:
    # Fail on the second journey, after the first journey's definitions have been copied.
    with sqlite3.connect(v9.db_path) as conn:
        conn.execute("UPDATE progress_events SET occurred_at='invalid' WHERE id=15")
    with pytest.raises(ValueError, match="isoformat"), Database(v9.db_path):
        pass
    with sqlite3.connect(v9.db_path) as conn:
        assert conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone() == (10,)
        assert conn.execute(
            "SELECT COUNT(*) FROM journey_achievements WHERE threshold > 0"
        ).fetchone() == (25,)
        assert (
            conn.execute(
                "SELECT name FROM sqlite_master WHERE name='journey_achievements_v9'"
            ).fetchone()
            is None
        )
        conn.execute("UPDATE progress_events SET occurred_at='2026-01-03T12:00:00' WHERE id=15")
    with AppContext(v9) as restarted:
        assert len(AchievementRepository(restarted.connection).list_for_journey(7)) == 23
        assert (
            restarted.connection.execute(
                "SELECT COUNT(*) FROM schema_migrations WHERE version=11"
            ).fetchone()[0]
            == 1
        )
        assert restarted.moments_service.history() == []


def test_simultaneous_connections_share_one_completed_replay(v9: AppConfig) -> None:
    ready = Barrier(2)

    def start() -> AchievementProgress:
        ready.wait(timeout=5)
        with Database(v9.db_path) as db:
            return AchievementRepository(db.conn).get_by_id(131).progress

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(start)
        second = pool.submit(start)
        assert (
            first.result(timeout=10)
            == second.result(timeout=10)
            == AchievementProgress(2, datetime(2026, 1, 3), 15)
        )


def test_v12_upgrade_preserves_old_completion_and_posting_evidence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "upgrade.db"
    with monkeypatch.context() as patch:
        patch.setattr(
            "momentum.storage.migrations.MIGRATIONS",
            tuple(m for m in MIGRATIONS if m.version <= 12),
        )
        with Database(path) as db:
            db.conn.execute(
                """INSERT INTO journeys (id,name,tracking_method,target_value,unit,status,start_date,created_at,updated_at)
                   VALUES (4,'Old goal','quantity',10,'km','completed','2024-01-01','2024-01-01','2024-02-14')"""
            )
            db.conn.execute(
                """INSERT INTO journey_achievements(journey_id,title,stone,position,created_at,criterion,
                       progress,completed_at,historical_completed_at)
                   VALUES (4,'Old rule','concord',0,'2024-01-01',
                           '{"version":1,"kind":"total_progress","threshold":4.5}',
                           '{"version":1,"value":4.5}','2024-01-03','2024-01-03')"""
            )
            db.conn.execute(
                """INSERT INTO moment_transactions (kind,source_context,source_type,source_id,
                       entitlement_key,reason,policy_version,base_amount,boost_bps,amount,effective_at,recorded_at)
                   VALUES ('award','stride','journey_achievement','2','journey:4:journey_achievement:2',
                           'achievement',1,100,15000,150,'2024-01-04T12:00:00+00:00','2024-01-04T12:00:00+00:00')"""
            )
            db.conn.execute(
                """INSERT INTO journey_achievements(journey_id,title,stone,position,created_at,criterion,
                       progress,completed_at,moment_transaction_id)
                   VALUES (4,'Paid rule','concord',1,'2024-01-01',
                           '{"version":1,"kind":"single_log","threshold":5}',
                           '{"version":1,"value":5}','2024-01-04',1)"""
            )
    for _ in range(2):
        with AppContext(AppConfig(tmp_path, path)) as ctx:
            details = ctx.stride_achievement_service.details(4)
            assert details.progress.journey.is_completed
            assert details.progress.journey.completed_at is None
            assert details.achievements[0].required == 4.5
            assert details.achievements[0].definition.progress.completed_at == datetime(2024, 1, 3)
            assert details.achievements[1].moments_earned == 150
            postings = ctx.moments_service.history()
            assert [(p.id, p.amount) for p in postings] == [(1, 150)]
            assert ctx.connection.execute("PRAGMA foreign_key_check").fetchall() == []
