"""Schema constraints for the Moments journal."""

import sqlite3

import pytest

from momentum.storage.database import Database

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
