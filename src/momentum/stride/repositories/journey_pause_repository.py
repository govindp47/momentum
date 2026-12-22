"""Persistence for each journey's ordered pause and resume timestamps."""

import sqlite3
from datetime import datetime

from momentum.stride.domain.errors import JourneyHistoryConflict
from momentum.stride.domain.journey_calendar import JourneyPause, activity_instant


class JourneyPauseRepository:
    """Store pause intervals within the caller's lifecycle transaction."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def list_for_journey(self, journey_id: int) -> list[JourneyPause]:
        rows = self._conn.execute(
            """SELECT paused_at, resumed_at FROM stride_journey_pauses
               WHERE journey_id = ? ORDER BY id""",
            (journey_id,),
        )
        return [
            JourneyPause(
                datetime.fromisoformat(paused_at),
                datetime.fromisoformat(resumed_at) if resumed_at is not None else None,
            )
            for paused_at, resumed_at in rows
        ]

    def pause(self, journey_id: int, paused_at: datetime) -> None:
        """Open a new interval after any earlier interval has closed."""
        previous = self._conn.execute(
            """SELECT resumed_at FROM stride_journey_pauses
               WHERE journey_id = ? ORDER BY id DESC LIMIT 1""",
            (journey_id,),
        ).fetchone()
        if previous is not None:
            if previous[0] is None:
                raise JourneyHistoryConflict("This journey already has an open pause.")
            if activity_instant(paused_at) < activity_instant(datetime.fromisoformat(previous[0])):
                raise JourneyHistoryConflict("A pause cannot begin before the previous resume.")
        self._conn.execute(
            "INSERT INTO stride_journey_pauses (journey_id, paused_at) VALUES (?, ?)",
            (journey_id, paused_at.isoformat()),
        )

    def resume(self, journey_id: int, resumed_at: datetime) -> None:
        """Close the current interval, retaining both of its calendar timestamps."""
        row = self._conn.execute(
            """SELECT id, paused_at FROM stride_journey_pauses
               WHERE journey_id = ? AND resumed_at IS NULL""",
            (journey_id,),
        ).fetchone()
        if row is None:
            raise JourneyHistoryConflict("This journey does not have an open pause.")
        paused_at = datetime.fromisoformat(row["paused_at"])
        if activity_instant(resumed_at) < activity_instant(paused_at):
            raise JourneyHistoryConflict("A resume cannot occur before the corresponding pause.")
        self._conn.execute(
            "UPDATE stride_journey_pauses SET resumed_at = ? WHERE id = ?",
            (resumed_at.isoformat(), row["id"]),
        )
