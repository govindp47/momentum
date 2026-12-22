"""SQLite posting journal. The caller owns its transaction."""

import json
import sqlite3
from datetime import datetime

from momentum.moments.domain.models import (
    MomentPosting,
    MomentSource,
    PostingConflict,
    PostingKind,
    PostingNotFound,
    RewardPolicy,
)


def _posting(row: sqlite3.Row) -> MomentPosting:
    return MomentPosting(
        id=row["id"],
        kind=PostingKind(row["kind"]),
        source=MomentSource(row["source_context"], row["source_type"], row["source_id"]),
        entitlement_key=row["entitlement_key"],
        policy=RewardPolicy(
            row["reason"], row["policy_version"], row["base_amount"], row["boost_bps"]
        ),
        amount=row["amount"],
        effective_at=datetime.fromisoformat(row["effective_at"]),
        recorded_at=datetime.fromisoformat(row["recorded_at"]),
        reverses_id=row["reverses_id"],
    )


class MomentsRepository:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._conn = connection

    def award(
        self,
        source: MomentSource,
        entitlement_key: str,
        policy: RewardPolicy,
        effective_at: datetime,
        recorded_at: datetime,
    ) -> MomentPosting:
        """Insert once per context and entitlement, returning the original on replay."""
        self._conn.execute(
            """
            INSERT INTO moment_transactions (
                kind, source_context, source_type, source_id, entitlement_key,
                reason, policy_version, base_amount, boost_bps, amount, effective_at, recorded_at
            )
            SELECT 'award', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE NOT EXISTS (
                SELECT 1 FROM moment_transactions
                WHERE kind = 'award' AND source_context = ? AND entitlement_key = ?
            )
            """,
            (
                source.context,
                source.record_type,
                source.record_id,
                entitlement_key,
                policy.reason,
                policy.version,
                policy.base_amount,
                policy.boost_bps,
                policy.amount,
                effective_at.isoformat(),
                recorded_at.isoformat(),
                source.context,
                entitlement_key,
            ),
        )
        row = self._conn.execute(
            """
            SELECT * FROM moment_transactions
            WHERE kind = 'award' AND source_context = ? AND entitlement_key = ?
            """,
            (source.context, entitlement_key),
        ).fetchone()
        return _posting(row)

    def correct(
        self,
        kind: PostingKind,
        posting_id: int,
        effective_at: datetime,
        recorded_at: datetime,
        policy: RewardPolicy | None = None,
    ) -> MomentPosting:
        """Write a correction, retaining the snapshot unless Stride reprices a reinstatement."""
        self._conn.execute(
            """
            INSERT INTO moment_transactions (
                kind, source_context, source_type, source_id, entitlement_key, reason,
                policy_version, base_amount, boost_bps, amount,
                effective_at, recorded_at, reverses_id
            )
            SELECT ?, source_context, source_type, source_id, entitlement_key, reason,
                   policy_version, base_amount, COALESCE(?, boost_bps), COALESCE(?, -amount),
                   ?, ?, id
            FROM moment_transactions
            WHERE id = ? AND (amount > 0) = ?
              AND NOT EXISTS (SELECT 1 FROM moment_transactions WHERE reverses_id = ?)
            """,
            (
                kind.value,
                policy.boost_bps if policy else None,
                policy.amount if policy else None,
                effective_at.isoformat(),
                recorded_at.isoformat(),
                posting_id,
                kind == PostingKind.REVERSAL,
                posting_id,
            ),
        )
        row = self._conn.execute(
            "SELECT * FROM moment_transactions WHERE reverses_id = ?", (posting_id,)
        ).fetchone()
        if row is not None:
            return _posting(row)
        target = self._conn.execute(
            "SELECT id FROM moment_transactions WHERE id = ?", (posting_id,)
        ).fetchone()
        if target is None:
            raise PostingNotFound(f"Moments posting {posting_id} does not exist.")
        raise PostingConflict(f"Posting {posting_id} cannot receive a {kind.value}.")

    def latest_for_source(self, context: str, key_prefix: str) -> list[MomentPosting]:
        rows = self._conn.execute(
            """SELECT m.* FROM moment_transactions AS m
               JOIN (
                   SELECT MAX(id) AS id FROM moment_transactions
                   WHERE source_context = ? AND entitlement_key GLOB ?
                   GROUP BY entitlement_key
               ) AS latest ON latest.id = m.id
               ORDER BY m.id""",
            (context, key_prefix + "*"),
        )
        return [_posting(row) for row in rows]

    def latest(self, context: str, entitlement_key: str) -> MomentPosting | None:
        row = self._conn.execute(
            """SELECT * FROM moment_transactions WHERE source_context = ? AND entitlement_key = ?
               ORDER BY id DESC LIMIT 1""",
            (context, entitlement_key),
        ).fetchone()
        return _posting(row) if row is not None else None

    def get_many(self, ids: list[int]) -> dict[int, MomentPosting]:
        if not ids:
            return {}
        rows = self._conn.execute(
            "SELECT * FROM moment_transactions WHERE id IN (SELECT value FROM json_each(?))",
            (json.dumps(ids),),
        ).fetchall()
        return {row["id"]: _posting(row) for row in rows}

    def balance(self) -> int:
        # A lifetime total may exceed SQLite's signed 64-bit SUM accumulator.
        return sum(
            int(row[0]) for row in self._conn.execute("SELECT amount FROM moment_transactions")
        )

    def total_for_source(self, context: str, key_prefix: str) -> int:
        return sum(
            int(row[0])
            for row in self._conn.execute(
                """SELECT amount FROM moment_transactions
                   WHERE source_context = ? AND entitlement_key GLOB ?""",
                (context, key_prefix + "*"),
            )
        )

    def history(self, limit: int, before_id: int | None) -> list[MomentPosting]:
        """Read older postings by descending insertion ID, independent of effective time."""
        if before_id is None:
            rows = self._conn.execute(
                "SELECT * FROM moment_transactions ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        else:
            rows = self._conn.execute(
                "SELECT * FROM moment_transactions WHERE id < ? ORDER BY id DESC LIMIT ?",
                (before_id, limit),
            ).fetchall()
        return [_posting(row) for row in rows]
