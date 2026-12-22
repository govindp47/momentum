"""Persistence operations for user-configured journey achievements."""

from __future__ import annotations

import json
import sqlite3
from datetime import date, datetime

from momentum.stride.domain.achievement_evaluation import (
    AchievementLog,
    AchievementProgress,
    ThresholdCriterion,
    WeeklyActivityProgress,
)
from momentum.stride.domain.catalog_criteria import CatalogCriterion
from momentum.stride.domain.enums import AchievementCondition, AchievementStone
from momentum.stride.domain.models import AchievementDefinition


def encode_criterion_v1(criterion: ThresholdCriterion) -> str:
    return json.dumps(
        {
            "version": criterion.version,
            "kind": criterion.kind.value,
            "threshold": criterion.threshold,
        }
    )


def encode_progress_v1(progress: AchievementProgress) -> str:
    payload: dict[str, object] = {"version": progress.version, "value": progress.value}
    weekly = progress.weekly_activity
    if weekly is not None:
        payload["weekly_activity"] = {
            "week_start": weekly.week_start.isoformat(),
            "value": weekly.value,
            "target": weekly.target,
        }
    return json.dumps(payload)


def list_achievement_logs_v1(conn: sqlite3.Connection, journey_id: int) -> list[AchievementLog]:
    """Read the same evidence for migration replay and live progress updates."""
    rows = conn.execute(
        """SELECT id, occurred_at, value FROM progress_events
           WHERE journey_id = ? AND event_type = 'progress'""",
        (journey_id,),
    ).fetchall()
    return [
        AchievementLog(event_id, datetime.fromisoformat(stamp), value or 0.0)
        for event_id, stamp, value in rows
    ]


def _row_to_definition(row: sqlite3.Row) -> AchievementDefinition:
    criterion = json.loads(row["criterion"])
    progress = json.loads(row["progress"])
    version = criterion.pop("version")
    decoded: ThresholdCriterion | CatalogCriterion
    if version == 1:
        decoded = ThresholdCriterion(
            AchievementCondition(criterion["kind"]), float(criterion["threshold"])
        )
    elif version == 2:
        chapter_ids = tuple(criterion.pop("chapter_ids", []))
        decoded = CatalogCriterion(criterion, chapter_ids)
    else:
        raise ValueError("Unsupported Stride achievement criterion version.")
    if progress["version"] != 1:
        raise ValueError("Unsupported Stride achievement state version.")
    weekly = progress.get("weekly_activity")
    return AchievementDefinition(
        id=row["id"],
        journey_id=row["journey_id"],
        title=row["title"],
        description=row["description"],
        criterion=decoded,
        stone=AchievementStone(row["stone"]),
        position=int(row["position"]),
        created_at=datetime.fromisoformat(row["created_at"]),
        progress=AchievementProgress(
            float(progress["value"]),
            datetime.fromisoformat(row["completed_at"]) if row["completed_at"] else None,
            row["completion_event_id"],
            WeeklyActivityProgress(
                date.fromisoformat(weekly["week_start"]),
                int(weekly["value"]),
                int(weekly["target"]),
            )
            if weekly is not None
            else None,
        ),
        historical_completed_at=(
            datetime.fromisoformat(row["historical_completed_at"])
            if row["historical_completed_at"]
            else None
        ),
        moment_transaction_id=row["moment_transaction_id"],
    )


class AchievementRepository:
    """Store and retrieve custom achievement definitions."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def create(
        self,
        *,
        journey_id: int,
        title: str,
        description: str,
        criterion: ThresholdCriterion | CatalogCriterion,
        created_at: datetime,
        stone: AchievementStone,
        position: int,
    ) -> AchievementDefinition:
        row = self._conn.execute(
            """
            INSERT INTO journey_achievements (
                journey_id,
                title,
                description,
                criterion,
                stone,
                position,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *
            """,
            (
                journey_id,
                title,
                description,
                encode_criterion_v1(criterion)
                if isinstance(criterion, ThresholdCriterion)
                else json.dumps(
                    {**criterion.criteria, "version": 2, "chapter_ids": criterion.chapter_ids}
                ),
                stone.value,
                position,
                created_at.isoformat(timespec="seconds"),
            ),
        ).fetchone()
        if row is None:
            raise RuntimeError("Failed to create the achievement definition.")
        return _row_to_definition(row)

    def get_by_id(self, definition_id: int) -> AchievementDefinition:
        row = self._conn.execute(
            """
            SELECT *
            FROM journey_achievements
            WHERE id = ?
            """,
            (definition_id,),
        ).fetchone()
        if row is None:
            raise RuntimeError(f"Achievement definition {definition_id} was not found.")
        return _row_to_definition(row)

    def list_for_journey(self, journey_id: int) -> list[AchievementDefinition]:
        rows = self._conn.execute(
            """
            SELECT *
            FROM journey_achievements
            WHERE journey_id = ?
            ORDER BY position, id
            """,
            (journey_id,),
        ).fetchall()
        return [_row_to_definition(row) for row in rows]

    def save_progress(self, results: list[tuple[int, AchievementProgress]]) -> None:
        """Update live evidence while retaining historical eligibility and posting linkage."""
        self._conn.executemany(
            """UPDATE journey_achievements SET progress = :progress, completed_at = :completed_at,
                      completion_event_id = :event_id
               WHERE id = :id AND (progress != :progress OR completed_at IS NOT :completed_at
                                   OR completion_event_id IS NOT :event_id)""",
            (
                {
                    "id": definition_id,
                    "progress": encode_progress_v1(progress),
                    "completed_at": progress.completed_at.isoformat()
                    if progress.completed_at
                    else None,
                    "event_id": progress.event_id,
                }
                for definition_id, progress in results
            ),
        )

    def link_posting(self, definition_id: int, posting_id: int | None) -> None:
        self._conn.execute(
            "UPDATE journey_achievements SET moment_transaction_id = ? WHERE id = ?",
            (posting_id, definition_id),
        )
