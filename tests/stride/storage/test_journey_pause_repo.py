"""Storage guarantees for journey pause intervals."""

import sqlite3
from datetime import datetime

import pytest

from momentum.storage.database import Database
from momentum.stride.domain.errors import JourneyHistoryConflict
from momentum.stride.domain.journey_calendar import JourneyPause
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository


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
