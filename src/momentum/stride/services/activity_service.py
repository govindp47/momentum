"""Read Stride activity with its current achievement and Moments evidence."""

from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from momentum.moments.services.moments_service import MomentsService
from momentum.stride.domain.errors import ValidationError
from momentum.stride.domain.models import Journey, ProgressEvent
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.repositories.progress_repository import ProgressRepository


@dataclass(slots=True)
class ActivityEntry:
    id: str
    journey: Journey
    occurred_at: datetime
    day: date
    title: str | None = None
    event: ProgressEvent | None = None
    milestone_name: str | None = None
    achievements: int = 0
    moments: int = 0


@dataclass(frozen=True, slots=True)
class ActivityPage:
    entries: list[ActivityEntry]
    count: int
    achievements: int
    moments: int
    next_offset: int | None


@dataclass(frozen=True, slots=True)
class ActivityCalendar:
    year: int
    years: list[int]
    entries: list[ActivityEntry]


class ActivityService:
    def __init__(
        self,
        journeys: JourneyRepository,
        events: ProgressRepository,
        milestones: MilestoneRepository,
        achievements: AchievementRepository,
        moments: MomentsService,
        transaction: Callable[[], AbstractContextManager[None]],
    ) -> None:
        self._journeys = journeys
        self._events = events
        self._milestones = milestones
        self._achievements = achievements
        self._moments = moments
        self._transaction = transaction

    def journey_moments(self, journey_id: int) -> int:
        self._journeys.get_by_id(journey_id)
        return self._moments.total_for_source("stride", f"journey:{journey_id}:")

    def page(
        self, timezone: str, start_date: date, end_date: date, *, limit: int, offset: int
    ) -> ActivityPage:
        if end_date < start_date:
            raise ValidationError("end_date", "Activity end date cannot be before start date.")
        entries = [row for row in self._entries(timezone) if start_date <= row.day <= end_date]
        end = offset + limit
        return ActivityPage(
            entries[offset:end],
            len(entries),
            sum(row.achievements for row in entries),
            sum(row.moments for row in entries),
            end if end < len(entries) else None,
        )

    def calendar(self, timezone: str, year: int | None, reference_year: int) -> ActivityCalendar:
        entries = self._entries(timezone)
        years = sorted({row.day.year for row in entries}, reverse=True)
        selected = year if year in years else years[0] if years else reference_year
        return ActivityCalendar(
            selected, years, [row for row in entries if row.day.year == selected]
        )

    def _entries(self, timezone: str) -> list[ActivityEntry]:
        try:
            zone = ZoneInfo(timezone)
        except (ValueError, ZoneInfoNotFoundError) as exc:
            raise ValidationError("timezone", "Choose a valid IANA time zone.") from exc

        with self._transaction():
            journeys = {journey.id: journey for journey in self._journeys.list_all()}
            events = self._events.list_activity_events()
            milestone_names = self._milestones.activity_names()
            achievements = self._achievements.list_completed()
            postings = self._moments.latest_for_source("stride", "journey:")

        entries: list[ActivityEntry] = []
        by_source: dict[str, ActivityEntry] = {}

        def add(
            key: str,
            journey: Journey,
            stamp: datetime,
            *,
            title: str | None = None,
            event: ProgressEvent | None = None,
        ) -> ActivityEntry:
            local = stamp.astimezone(zone) if stamp.tzinfo else stamp.replace(tzinfo=zone)
            entry = ActivityEntry(
                key,
                journey,
                local,
                local.date(),
                title,
                event,
                milestone_names.get(event.milestone_id)
                if event is not None and event.milestone_id is not None
                else None,
            )
            entries.append(entry)
            return entry

        for event in events:
            prefix = f"journey:{event.journey_id}:"
            key = f"{prefix}progress_event:{event.id}"
            log_entry = add(key, journeys[event.journey_id], event.occurred_at, event=event)
            by_source[key] = log_entry
            if event.milestone_id is not None:
                by_source[f"{prefix}milestone:{event.milestone_id}"] = log_entry

        for definition in achievements:
            completed_at = definition.progress.completed_at
            if completed_at is None:
                continue
            prefix = f"journey:{definition.journey_id}:"
            key = f"{prefix}journey_achievement:{definition.id}"
            entry = by_source.get(f"{prefix}progress_event:{definition.progress.event_id}")
            if entry is None:
                entry = add(
                    key, journeys[definition.journey_id], completed_at, title=definition.title
                )
            entry.achievements += 1
            by_source[key] = entry

        for posting in postings:
            key = posting.entitlement_key
            if posting.amount <= 0:
                continue
            parts = key.split(":")
            if len(parts) != 4 or not parts[1].isdecimal():
                continue
            journey = journeys.get(int(parts[1]))
            if journey is None:
                continue
            entry = by_source.get(key)
            if entry is None:
                title = {
                    "journey": "Journey completed",
                    "chapter": "Chapter reward",
                }.get(posting.policy.reason, "Achievement reward")
                entry = add(key, journey, posting.effective_at, title=title)
            entry.moments += posting.amount

        return sorted(entries, key=_activity_order, reverse=True)


def _activity_order(entry: ActivityEntry) -> tuple[datetime, int, str, int, str]:
    _, _, kind, source_id = entry.id.split(":")
    return (
        entry.occurred_at.astimezone(UTC),
        entry.journey.id,
        kind,
        int(source_id) if source_id.isdecimal() else 0,
        source_id,
    )
