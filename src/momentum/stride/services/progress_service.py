"""Progress service — orchestrates progress and milestone operations."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from contextlib import AbstractContextManager
from datetime import date, datetime
from uuid import UUID

from momentum.stride.domain import rules
from momentum.stride.domain.enums import (
    CountChapterMode,
    EventType,
    MilestoneStatus,
    TrackingMethod,
)
from momentum.stride.domain.errors import (
    InvalidDuration,
    InvalidProgressValue,
    JourneyArchived,
    JourneyHistoryConflict,
    ProgressEventNotFound,
    ProgressOperationConflict,
)
from momentum.stride.domain.journey_compiler import log_order, uses_named_chapters
from momentum.stride.domain.models import Journey, ProgressEvent
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.repositories.progress_repository import ProgressRepository
from momentum.stride.services.reward_service import JourneyCompilationService


class ProgressService:
    """Application-level operations for progress tracking.

    The service layer owns transaction boundaries and keeps milestone state
    and milestone completion events synchronized.

    The service does not own or expose the database connection. Repositories
    retain the connection they were created with, while the injected
    transaction manager controls atomicity.
    """

    def __init__(
        self,
        journey_repo: JourneyRepository,
        milestone_repo: MilestoneRepository,
        progress_repo: ProgressRepository,
        pauses: JourneyPauseRepository,
        transaction_manager: Callable[[], AbstractContextManager[None]],
        compilation: JourneyCompilationService,
        clock: Callable[[], datetime],
    ) -> None:
        self._journeys = journey_repo
        self._milestones = milestone_repo
        self._events = progress_repo
        self._pauses = pauses
        self._transaction_manager = transaction_manager
        self._compilation = compilation
        self._clock = clock

    # ------------------------------------------------------------------
    # Log progress
    # ------------------------------------------------------------------

    def log_progress(
        self,
        journey_name_or_id: str | int,
        *,
        value: float | None = None,
        duration_seconds: int | None = None,
        occurred_at: datetime | None = None,
        note: str | None = None,
        milestone_id: int | None = None,
        operation_id: UUID | None = None,
    ) -> ProgressEvent:
        """Record one progress event. A keyed retry resolves before lifecycle validation."""
        with self._transaction_manager():
            journey = self._get_journey(journey_name_or_id)
            if operation_id is not None:
                # Hash caller intent, including omission of the default event time. Receipts
                # survive deletion without retaining the event's note or request body.
                payload = [
                    journey.id,
                    float(value) if value is not None else None,
                    duration_seconds,
                    occurred_at.isoformat() if occurred_at else None,
                    note,
                    milestone_id,
                ]
                digest = hashlib.sha256(json.dumps(payload).encode()).hexdigest()
                receipt = self._events.get_operation(operation_id)
                if receipt is not None:
                    original_digest, event_id = receipt
                    if original_digest != digest:
                        raise ProgressOperationConflict(
                            "Operation ID already used with different input."
                        )
                    if event_id is None:
                        raise ProgressOperationConflict("The original progress event was deleted.")
                    return self._events.get_by_id(event_id)

            rules.validate_journey_accepts_progress(journey)
            stamp = (occurred_at or self._clock()).replace(microsecond=0)
            self._validate_occurrence(journey, stamp)
            event = self._record_progress(
                journey, value, duration_seconds, stamp, note, milestone_id
            )
            self._compilation.compile(journey, new_event=event)
            if operation_id is not None:
                self._events.record_operation(operation_id, digest, event.id)
            return event

    def _record_progress(
        self,
        journey: Journey,
        value: float | None,
        duration_seconds: int | None,
        occurred_at: datetime,
        note: str | None,
        milestone_id: int | None,
    ) -> ProgressEvent:
        resolved_value: float | None = None
        resolved_duration: int | None = None

        if duration_seconds is not None and not journey.is_duration_based:
            raise InvalidProgressValue("Only duration journeys accept duration_seconds.")

        if journey.tracking_method == TrackingMethod.COUNT:
            if value is not None and value != 1:
                raise InvalidProgressValue(
                    "Count journeys accept exactly 1 per event.",
                )

            resolved_value = 1.0

            if journey.chapter_mode == CountChapterMode.INDIVIDUAL:
                if milestone_id is None:
                    raise InvalidProgressValue(
                        "Choose the chapter being completed for this count journey.",
                    )
                return self._record_milestone(journey, milestone_id, occurred_at, note)

            if milestone_id is not None:
                raise InvalidProgressValue(
                    "Repeating count journeys do not accept a milestone ID.",
                )

        elif journey.tracking_method == TrackingMethod.QUANTITY:
            if milestone_id is not None:
                raise InvalidProgressValue("Quantity journeys do not use chapters.")
            if value is None:
                raise InvalidProgressValue(
                    "Quantity journeys require a progress value.",
                )

            rules.validate_progress_value(
                value,
                TrackingMethod.QUANTITY,
            )

            resolved_value = value

        elif journey.tracking_method == TrackingMethod.DURATION:
            if value is not None or milestone_id is not None:
                raise InvalidProgressValue(
                    "Duration journeys accept time without an amount or chapter."
                )
            if duration_seconds is None:
                raise InvalidDuration(
                    "Duration journeys require duration_seconds.",
                )

            rules.validate_duration_seconds(
                duration_seconds,
            )

            resolved_duration = duration_seconds

        else:
            raise InvalidProgressValue(
                "Milestone journeys use milestone completion operations to record progress.",
            )

        return self._events.create(
            journey_id=journey.id,
            event_type=EventType.PROGRESS,
            value=resolved_value,
            duration_seconds=resolved_duration,
            occurred_at=occurred_at,
            note=note,
        )

    # ------------------------------------------------------------------
    # Milestone completion
    # ------------------------------------------------------------------

    def complete_milestone(
        self,
        journey_name_or_id: str | int,
        milestone_id: int,
        *,
        occurred_at: datetime | None = None,
        note: str | None = None,
    ) -> ProgressEvent:
        """Complete a milestone and create its completion event atomically.

        If the completed milestone is the final outstanding milestone,
        the journey is also marked completed.
        """
        with self._transaction_manager():
            journey = self._get_journey(journey_name_or_id)
            rules.validate_journey_accepts_progress(journey)
            stamp = (occurred_at or self._clock()).replace(microsecond=0)
            self._validate_occurrence(journey, stamp)
            event = self._record_milestone(journey, milestone_id, stamp, note)
            self._compilation.compile(journey, new_event=event)
            return event

    def _record_milestone(
        self, journey: Journey, milestone_id: int, occurred_at: datetime, note: str | None
    ) -> ProgressEvent:
        if not uses_named_chapters(journey):
            raise InvalidProgressValue("This journey does not use named chapters.")
        milestone = self._milestones.get_by_id(milestone_id)
        rules.validate_milestone_belongs_to_journey(milestone, journey)
        rules.validate_milestone_can_complete(milestone)
        event = self._events.create(
            journey_id=journey.id,
            milestone_id=milestone.id,
            event_type=EventType.PROGRESS
            if journey.is_count_based
            else EventType.MILESTONE_COMPLETED,
            value=1.0,
            occurred_at=occurred_at,
            note=note,
        )
        self._milestones.update(
            milestone.id,
            status=MilestoneStatus.COMPLETED,
            completed_at=event.occurred_at,
        )
        return event

    def reopen_milestone(
        self,
        journey_name_or_id: str | int,
        milestone_id: int,
    ) -> None:
        """Reopen a milestone and remove its completion event atomically."""
        with self._transaction_manager():
            journey = self._get_journey(journey_name_or_id)

            if journey.is_archived:
                raise JourneyArchived(journey.name)

            milestone = self._milestones.get_by_id(milestone_id)

            rules.validate_milestone_belongs_to_journey(
                milestone,
                journey,
            )

            rules.validate_milestone_can_reopen(milestone)

            completion_event = self._events.find_event_for_milestone(
                milestone_id,
            )

            if completion_event is not None:
                self._events.delete(completion_event.id)

            self._milestones.update(
                milestone_id,
                status=MilestoneStatus.PENDING,
                clear_completed_at=True,
            )

            self._compilation.compile(journey)

    # ------------------------------------------------------------------
    # History
    # ------------------------------------------------------------------

    def get_history(
        self,
        journey_name_or_id: str | int,
        *,
        limit: int | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> list[ProgressEvent]:
        """Return progress history for a journey."""
        journey = self._get_journey(journey_name_or_id)

        if start_date is not None and end_date is not None and end_date < start_date:
            raise InvalidProgressValue(
                "History end date cannot be before start date.",
            )

        return self._events.list_for_journey(
            journey.id,
            limit=limit,
            start_date=start_date,
            end_date=end_date,
        )

    # ------------------------------------------------------------------
    # Edit event
    # ------------------------------------------------------------------

    def edit_event(
        self,
        event_id: int,
        *,
        journey_id: int | None = None,
        value: float | None = None,
        clear_value: bool = False,
        duration_seconds: int | None = None,
        clear_duration: bool = False,
        occurred_at: datetime | None = None,
        note: str | None = None,
        clear_note: bool = False,
    ) -> ProgressEvent:
        """Edit a log or, when scoped to a journey, a milestone checkpoint."""
        with self._transaction_manager():
            event = self._events.get_by_id(event_id)

            if journey_id is not None and event.journey_id != journey_id:
                raise ProgressEventNotFound(event_id)

            if event.event_type == EventType.MILESTONE_COMPLETED:
                if journey_id is None:
                    raise InvalidProgressValue(
                        "Milestone completion events cannot be edited as normal progress events.",
                    )
                if (
                    value is not None
                    or clear_value
                    or duration_seconds is not None
                    or clear_duration
                ):
                    raise InvalidProgressValue("Only the time and note of a milestone can change.")

            journey = self._journeys.get_by_id(event.journey_id)

            if journey.is_archived:
                raise JourneyArchived(journey.name)

            updated_value = event.value
            updated_duration = event.duration_seconds

            if clear_value:
                updated_value = None
            elif value is not None:
                updated_value = value

            if clear_duration:
                updated_duration = None
            elif duration_seconds is not None:
                updated_duration = duration_seconds

            if event.event_type == EventType.PROGRESS:
                self._validate_event_payload(
                    journey.tracking_method,
                    value=updated_value,
                    duration_seconds=updated_duration,
                )

            if occurred_at is not None:
                occurred_at = occurred_at.replace(microsecond=0)
                if occurred_at.isoformat() != event.occurred_at.isoformat():
                    self._validate_occurrence(journey, occurred_at)

            updated = self._events.update(
                event_id,
                value=value,
                clear_value=clear_value,
                duration_seconds=duration_seconds,
                clear_duration=clear_duration,
                occurred_at=occurred_at,
                note=note,
                clear_note=clear_note,
            )
            if (
                updated.milestone_id is not None
                and updated.occurred_at.isoformat() != event.occurred_at.isoformat()
            ):
                self._milestones.update(updated.milestone_id, completed_at=updated.occurred_at)
            self._compilation.compile(journey)
            return updated

    # ------------------------------------------------------------------
    # Delete event
    # ------------------------------------------------------------------

    def delete_event(
        self,
        event_id: int,
    ) -> None:
        """Delete an event atomically.

        Deleting a milestone completion also reopens that milestone.
        """
        with self._transaction_manager():
            event = self._events.get_by_id(event_id)
            journey = self._journeys.get_by_id(event.journey_id)

            if journey.is_archived:
                raise JourneyArchived(journey.name)

            self._delete_event(event, journey)

            self._compilation.compile(journey)

    def rewind(self, journey_id: int, event_id: int, *, expected_ids: list[int]) -> None:
        """Remove an explicitly reviewed chronological suffix in a single transaction."""
        with self._transaction_manager():
            journey = self._journeys.get_by_id(journey_id)
            if journey.is_archived:
                raise JourneyArchived(journey.name)

            events = self._rewind_events(journey.id, event_id)
            if len(events) != len(expected_ids) or {event.id for event in events} != set(
                expected_ids
            ):
                raise JourneyHistoryConflict("The trail changed. Review the checkpoints again.")

            for event in events:
                self._delete_event(event, journey)
            self._compilation.compile(journey)

    def get_checkpoints(self, journey_id: int) -> list[ProgressEvent]:
        return sorted(self.get_history(journey_id), key=log_order)

    def preview_rewind(self, journey_id: int, event_id: int) -> list[int]:
        journey = self._journeys.get_by_id(journey_id)
        if journey.is_archived:
            raise JourneyArchived(journey.name)
        return [event.id for event in self._rewind_events(journey.id, event_id)]

    def _rewind_events(self, journey_id: int, event_id: int) -> list[ProgressEvent]:
        checkpoint = self._events.get_by_id(event_id)
        if checkpoint.journey_id != journey_id:
            raise ProgressEventNotFound(event_id)
        cutoff = log_order(checkpoint)
        return [
            event
            for event in sorted(
                self._events.list_for_journey(journey_id), key=log_order, reverse=True
            )
            if log_order(event) >= cutoff
        ]

    def _delete_event(self, event: ProgressEvent, journey: Journey) -> None:
        if event.milestone_id is not None:
            milestone = self._milestones.get_by_id(event.milestone_id)
            rules.validate_milestone_belongs_to_journey(milestone, journey)
            if milestone.is_completed:
                self._milestones.update(
                    milestone.id,
                    status=MilestoneStatus.PENDING,
                    clear_completed_at=True,
                )
        self._events.delete(event.id)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _validate_occurrence(self, journey: Journey, stamp: datetime) -> None:
        if any(pause.contains(stamp) for pause in self._pauses.list_for_journey(journey.id)):
            raise InvalidProgressValue("Record progress at a time when the journey was active.")

    def _get_journey(
        self,
        name_or_id: str | int,
    ) -> Journey:
        """Resolve a journey identifier."""
        if isinstance(name_or_id, int):
            return self._journeys.get_by_id(name_or_id)

        normalized = name_or_id.strip()

        if normalized.isdigit():
            return self._journeys.get_by_id(int(normalized))

        return self._journeys.get_by_name(normalized)

    @staticmethod
    def _validate_event_payload(
        tracking_method: TrackingMethod,
        *,
        value: float | None,
        duration_seconds: int | None,
    ) -> None:
        """Validate an edited event against its journey tracking method."""
        if tracking_method == TrackingMethod.COUNT:
            if value != 1.0 or duration_seconds is not None:
                raise InvalidProgressValue(
                    "Count progress events must have value=1 and no duration.",
                )
            return

        if tracking_method == TrackingMethod.QUANTITY:
            if value is None:
                raise InvalidProgressValue(
                    "Quantity progress events require a value.",
                )

            rules.validate_progress_value(
                value,
                TrackingMethod.QUANTITY,
            )

            if duration_seconds is not None:
                raise InvalidProgressValue(
                    "Quantity progress events cannot contain duration.",
                )

            return

        if tracking_method == TrackingMethod.DURATION:
            if duration_seconds is None:
                raise InvalidProgressValue(
                    "Duration progress events require duration_seconds.",
                )

            rules.validate_duration_seconds(
                duration_seconds,
            )

            if value is not None:
                raise InvalidProgressValue(
                    "Duration progress events must not contain value.",
                )

            return

        raise InvalidProgressValue(
            "Milestone journeys do not use normal progress events.",
        )
