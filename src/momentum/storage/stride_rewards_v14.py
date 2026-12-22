"""Repair legacy fractional goal baselines before starting decimal-based rewards."""

import sqlite3
from decimal import Decimal


def backfill_fractional_goals_v14(conn: sqlite3.Connection) -> None:
    """Prevent decimal rounding fixes from paying for previously completed journeys."""
    journeys = conn.execute(
        """SELECT j.id, j.target_value FROM journeys AS j
           WHERE j.tracking_method = 'quantity'
             AND j.historical_goal_met = 0 AND j.completed_at IS NULL
             AND (j.status = 'completed'
                  OR (j.status = 'archived' AND j.archived_from_status = 'completed'))
             AND NOT EXISTS (
                 SELECT 1 FROM moment_transactions AS m
                 WHERE m.source_context = 'stride'
                   AND m.entitlement_key = 'journey:' || j.id || ':journey:' || j.id
             )"""
    ).fetchall()
    for journey_id, target in journeys:
        values = conn.execute(
            """SELECT value FROM progress_events
               WHERE journey_id = ? AND event_type = 'progress' AND value IS NOT NULL""",
            (journey_id,),
        )
        total = sum((Decimal(str(value)) for (value,) in values), Decimal(0))
        if float(total) >= target:
            conn.execute("UPDATE journeys SET historical_goal_met = 1 WHERE id = ?", (journey_id,))
