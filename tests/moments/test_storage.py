"""Schema constraints and upgrade coverage for the Moments journal."""

import sqlite3
from pathlib import Path

import pytest

from momentum.storage.database import Database
from momentum.storage.migrations import MIGRATIONS, run_migrations


def test_v9_upgrade_preserves_existing_data(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "v9.db"
    with monkeypatch.context() as patch:
        patch.setattr(
            "momentum.storage.migrations.MIGRATIONS", tuple(m for m in MIGRATIONS if m.version <= 9)
        )
        with Database(path) as old, old.transaction():
            old.conn.execute(
                """INSERT INTO journeys
                   (id, name, tracking_method, target_value, start_date, created_at, updated_at)
                   VALUES (3, 'Existing', 'count', 4, '2026-01-01', '2026-01-02', '2026-01-02')"""
            )
            old.conn.execute(
                """INSERT INTO journey_achievements
                   (id, journey_id, title, condition, threshold, stone, position, created_at)
                   VALUES (7, 3, 'Half', 'total_progress', 2, 'lodestar', 0, '2026-01-02')"""
            )
            assert old.conn.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0] == 9
    with Database(path) as db:
        run_migrations(db.conn)
        assert (
            db.conn.execute("SELECT COUNT(*) FROM schema_migrations WHERE version = 10").fetchone()[
                0
            ]
            == 1
        )
        assert tuple(db.conn.execute("SELECT id, name FROM journeys").fetchone()) == (3, "Existing")
        assert tuple(
            db.conn.execute("SELECT id, journey_id, title FROM journey_achievements").fetchone()
        ) == (7, 3, "Half")
        assert db.conn.execute("SELECT COUNT(*) FROM moment_transactions").fetchone()[0] == 0
        assert db.conn.execute("PRAGMA foreign_key_check").fetchall() == []


INSERT = """
    INSERT INTO moment_transactions (
        kind, source_context, source_type, source_id, entitlement_key, reason, policy_version,
        base_amount, boost_bps, amount, effective_at, recorded_at, reverses_id
    ) VALUES (?, 'test', 'item', '1', ?, 'finish', 1, 10, ?, ?, '2026-01-01T00:00:00+00:00',
              '2026-01-01T00:00:00+00:00', ?)
"""


def test_fresh_schema_enforces_immutable_awards_and_correction_chain(db: Database) -> None:
    conn = db.conn
    root = ("award", "one", 10_000, 10, None)
    conn.execute(INSERT, root)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(INSERT, root)
    for sql in (
        "UPDATE moment_transactions SET amount = 12",
        "DELETE FROM moment_transactions",
        "INSERT OR REPLACE INTO moment_transactions SELECT * FROM moment_transactions",
    ):
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            conn.execute(sql)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(INSERT.replace("INSERT INTO", "INSERT OR REPLACE INTO"), root)
    for invalid in (
        ("award", "two", 10_000, 11, None),  # incorrect rounded amount
        ("award", "two", 10_000.5, 10, None),  # noninteger boost
        ("reversal", "one", 10_000, -10, 99),  # missing parent
        ("reversal", "wrong-key", 10_000, -10, 1),
        ("reversal", "one", 9_999, -10, 1),  # same amount, different boost
        ("reinstatement", "one", 10_000, 10, 1),  # positive parent
    ):
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(INSERT, invalid)
    undo = ("reversal", "one", 10_000, -10, 1)
    conn.execute(INSERT, undo)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(INSERT, undo)
    assert [
        tuple(row)
        for row in conn.execute("SELECT amount, reverses_id FROM moment_transactions ORDER BY id")
    ] == [(10, None), (-10, 1)]
