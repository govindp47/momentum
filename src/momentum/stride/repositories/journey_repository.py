"""Journey repository — persistence operations for the journeys table."""

from __future__ import annotations

import json
import sqlite3
from datetime import date, datetime

from momentum.stride.domain.enums import (
    CountChapterMode,
    JourneyCategory,
    JourneyStatus,
    TrackingMethod,
)
from momentum.stride.domain.errors import JourneyNotFound
from momentum.stride.domain.models import Journey


def is_journey_name_conflict(error: sqlite3.IntegrityError) -> bool:
    """Recognize the database rule that reserves each name for one group."""
    return (
        error.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_TRIGGER
        and str(error) == "Journey name belongs to another group"
    )


def _row_to_journey(row: sqlite3.Row) -> Journey:
    """Convert a database row into a domain Journey."""
    return Journey(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        tracking_method=TrackingMethod(row["tracking_method"]),
        target_value=float(row["target_value"]),
        unit=row["unit"],
        status=JourneyStatus(row["status"]),
        start_date=date.fromisoformat(row["start_date"]),
        target_date=(
            date.fromisoformat(row["target_date"]) if row["target_date"] is not None else None
        ),
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
        archived_from_status=(
            JourneyStatus(row["archived_from_status"])
            if row["archived_from_status"] is not None
            else None
        ),
        category=JourneyCategory(row["category"]),
        quick_add_values=tuple(float(value) for value in json.loads(row["quick_add_values"])),
        chapter_mode=(
            CountChapterMode(row["chapter_mode"]) if row["chapter_mode"] is not None else None
        ),
        chapter_blueprint=row["chapter_blueprint"],
        completed_at=datetime.fromisoformat(row["completed_at"]) if row["completed_at"] else None,
        completion_event_id=row["completion_event_id"],
        historical_goal_met=bool(row["historical_goal_met"]),
        boost_policy_version=int(row["boost_policy_version"]),
        started_at=datetime.fromisoformat(row["started_at"]) if row["started_at"] else None,
        restart_group_id=row["restart_group_id"],
        run_number=row["run_number"],
    )


class JourneyRepository:
    """Data access for the journeys table.

    Repositories do not commit transactions. Transaction ownership belongs
    to the application/service layer.
    """

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    def create(
        self,
        *,
        name: str,
        description: str,
        tracking_method: TrackingMethod,
        target_value: float,
        unit: str | None,
        start_date: date,
        target_date: date | None = None,
        category: JourneyCategory = JourneyCategory.CREATIVE_PROJECTS,
        quick_add_values: tuple[float, ...] = (),
        chapter_mode: CountChapterMode | None = None,
        chapter_blueprint: str | None = None,
        status: JourneyStatus = JourneyStatus.ACTIVE,
        restart_group_id: int | None = None,
        run_number: int | None = None,
    ) -> Journey:
        """Persist a new journey."""
        now = datetime.now().isoformat(timespec="seconds")

        cursor = self._conn.execute(
            """
            INSERT INTO journeys (
                name,
                description,
                tracking_method,
                target_value,
                unit,
                start_date,
                target_date,
                category,
                quick_add_values,
                chapter_mode,
                chapter_blueprint,
                status,
                created_at,
                updated_at,
                restart_group_id,
                run_number
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                name,
                description,
                tracking_method.value,
                target_value,
                unit,
                start_date.isoformat(),
                target_date.isoformat() if target_date else None,
                category.value,
                json.dumps(quick_add_values),
                chapter_mode.value if chapter_mode is not None else None,
                chapter_blueprint,
                status.value,
                now,
                now,
                restart_group_id,
                run_number,
            ),
        )

        journey_id = cursor.lastrowid
        if journey_id is None:
            raise RuntimeError("Failed to obtain ID for newly created journey.")

        return self.get_by_id(journey_id)

    def get_by_id(self, journey_id: int) -> Journey:
        """Return a journey by ID or raise JourneyNotFound."""
        row = self._conn.execute(
            """
            SELECT *
            FROM journeys
            WHERE id = ?
            """,
            (journey_id,),
        ).fetchone()

        if row is None:
            raise JourneyNotFound(journey_id)

        return _row_to_journey(row)

    def get_by_name(self, name: str) -> Journey:
        """Return a journey by exact name or raise JourneyNotFound."""
        journey = self.find_by_name(name)

        if journey is None:
            raise JourneyNotFound(name)

        return journey

    def find_by_name(self, name: str) -> Journey | None:
        """Return the first journey with this name, preserving its original name lookup."""
        row = self._conn.execute(
            """
            SELECT *
            FROM journeys
            WHERE name = ?
            ORDER BY id
            LIMIT 1
            """,
            (name,),
        ).fetchone()

        return _row_to_journey(row) if row is not None else None

    def list_all(self) -> list[Journey]:
        """Return all journeys ordered by creation time."""
        rows = self._conn.execute(
            """
            SELECT *
            FROM journeys
            ORDER BY created_at, id
            """
        ).fetchall()

        return [_row_to_journey(row) for row in rows]

    def list_active(self) -> list[Journey]:
        """Return all active journeys."""
        return self.list_by_status(JourneyStatus.ACTIVE)

    def list_restart_group(self, group_id: int) -> list[Journey]:
        """Return the original journey and all restarts in creation order."""
        rows = self._conn.execute(
            """
            SELECT *
            FROM journeys
            WHERE id = ? OR restart_group_id = ?
            ORDER BY id
            """,
            (group_id, group_id),
        ).fetchall()
        return [_row_to_journey(row) for row in rows]

    def number_original_run(self, journey_id: int) -> None:
        """Assign run one without changing the original journey's edit timestamp."""
        self._conn.execute(
            "UPDATE journeys SET run_number = 1 WHERE id = ?",
            (journey_id,),
        ).close()

    def list_by_status(self, status: JourneyStatus) -> list[Journey]:
        """Return all journeys having the given lifecycle status."""
        rows = self._conn.execute(
            """
            SELECT *
            FROM journeys
            WHERE status = ?
            ORDER BY created_at, id
            """,
            (status.value,),
        ).fetchall()

        return [_row_to_journey(row) for row in rows]

    def update(
        self,
        journey_id: int,
        *,
        name: str | None = None,
        description: str | None = None,
        target_value: float | None = None,
        unit: str | None = None,
        clear_unit: bool = False,
        target_date: date | None = None,
        clear_target_date: bool = False,
        status: JourneyStatus | None = None,
        started_at: datetime | None = None,
        completed_at: datetime | None = None,
        completion_event_id: int | None = None,
        category: JourneyCategory | None = None,
        start_date: date | None = None,
        quick_add_values: tuple[float, ...] | None = None,
        chapter_blueprint: str | None = None,
    ) -> Journey:
        """Update supplied journey fields.

        Business validation is intentionally handled by the service layer.
        This method only persists the requested changes.
        """
        current = self.get_by_id(journey_id)

        updated_name = name if name is not None else current.name
        updated_description = description if description is not None else current.description
        updated_target_value = target_value if target_value is not None else current.target_value

        if clear_unit:
            updated_unit = None
        elif unit is not None:
            updated_unit = unit
        else:
            updated_unit = current.unit

        if clear_target_date:
            updated_target_date = None
        elif target_date is not None:
            updated_target_date = target_date
        else:
            updated_target_date = current.target_date

        updated_status = status if status is not None else current.status

        if completed_at is None and updated_status == JourneyStatus.COMPLETED:
            completed_at = current.completed_at
            completion_event_id = current.completion_event_id

        now = datetime.now().isoformat(timespec="seconds")

        self._conn.execute(
            """
            UPDATE journeys
            SET
                name = ?,
                description = ?,
                target_value = ?,
                unit = ?,
                target_date = ?,
                category = ?,
                start_date = ?,
                quick_add_values = ?,
                chapter_blueprint = ?,
                status = ?,
                started_at = COALESCE(?, started_at),
                completed_at = ?,
                completion_event_id = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                updated_name,
                updated_description,
                updated_target_value,
                updated_unit,
                (updated_target_date.isoformat() if updated_target_date is not None else None),
                (category if category is not None else current.category).value,
                (start_date if start_date is not None else current.start_date).isoformat(),
                json.dumps(
                    quick_add_values if quick_add_values is not None else current.quick_add_values
                ),
                chapter_blueprint if chapter_blueprint is not None else current.chapter_blueprint,
                updated_status.value,
                started_at.isoformat() if started_at is not None else None,
                completed_at.isoformat() if completed_at else None,
                completion_event_id,
                now,
                journey_id,
            ),
        )

        return self.get_by_id(journey_id)

    def archive(self, journey_id: int) -> Journey:
        """Archive a journey while preserving its current lifecycle state."""
        self.get_by_id(journey_id)
        now = datetime.now().isoformat(timespec="seconds")

        self._conn.execute(
            """
            UPDATE journeys
            SET
                archived_from_status = status,
                status = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                JourneyStatus.ARCHIVED.value,
                now,
                journey_id,
            ),
        )

        return self.get_by_id(journey_id)

    def restore(self, journey_id: int, status: JourneyStatus) -> Journey:
        """Restore an archived journey to the status selected by the lifecycle service."""
        self.get_by_id(journey_id)
        now = datetime.now().isoformat(timespec="seconds")

        self._conn.execute(
            """
            UPDATE journeys
            SET
                status = ?,
                archived_from_status = NULL,
                updated_at = ?
            WHERE id = ?
            """,
            (
                status.value,
                now,
                journey_id,
            ),
        )

        return self.get_by_id(journey_id)

    def delete(self, journey_id: int) -> None:
        """Delete a journey.

        Referential cleanup is delegated to the database foreign-key
        configuration.
        """
        self.get_by_id(journey_id)

        self._conn.execute(
            """
            DELETE FROM journeys
            WHERE id = ?
            """,
            (journey_id,),
        )
