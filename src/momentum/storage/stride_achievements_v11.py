"""Version 11 data migration. Replay v9 absolute thresholds before enabling persisted reads."""

import sqlite3

from momentum.stride.domain.achievement_evaluation import (
    ThresholdCriterion,
    evaluate_achievements_v1,
)
from momentum.stride.domain.enums import AchievementCondition
from momentum.stride.repositories.achievement_repository import (
    encode_criterion_v1,
    encode_progress_v1,
    list_achievement_logs_v1,
)


def backfill_stride_achievements_v11(conn: sqlite3.Connection) -> None:
    """Copy each journey and its historical baseline inside the schema migration transaction."""
    journeys = conn.execute(
        "SELECT DISTINCT journey_id FROM journey_achievements_v9 ORDER BY journey_id"
    ).fetchall()
    for (journey_id,) in journeys:
        rows = conn.execute(
            """SELECT id, condition, threshold FROM journey_achievements_v9
               WHERE journey_id = ? ORDER BY position, id""",
            (journey_id,),
        ).fetchall()
        criteria = [
            ThresholdCriterion(AchievementCondition(kind), float(target))
            for _, kind, target in rows
        ]
        progress = evaluate_achievements_v1(criteria, list_achievement_logs_v1(conn, journey_id))
        for row, criterion, result in zip(rows, criteria, progress, strict=True):
            completed = result.completed_at.isoformat() if result.completed_at else None
            conn.execute(
                """INSERT INTO journey_achievements (
                       id, journey_id, title, description, stone, position, created_at,
                       criterion, progress, completed_at, completion_event_id,
                       historical_completed_at
                   )
                   SELECT id, journey_id, title, description, stone, position, created_at,
                          ?, ?, ?, ?, ?
                   FROM journey_achievements_v9 WHERE id = ?""",
                (
                    encode_criterion_v1(criterion),
                    encode_progress_v1(result),
                    completed,
                    result.event_id,
                    completed,
                    row[0],
                ),
            )

    # Preserve AUTOINCREMENT's high-water mark even if the highest IDs were deleted.
    conn.execute("DELETE FROM sqlite_sequence WHERE name = 'journey_achievements'")
    conn.execute(
        """INSERT INTO sqlite_sequence (name, seq)
           SELECT 'journey_achievements', seq FROM sqlite_sequence
           WHERE name = 'journey_achievements_v9'"""
    )
    conn.execute("DROP TABLE journey_achievements_v9")
