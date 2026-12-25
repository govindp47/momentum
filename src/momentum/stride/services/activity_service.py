"""Read Stride activity with its current achievement and Moments evidence."""

from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from momentum.moments.services.moments_service import MomentsService
from momentum.stride.domain.errors import ValidationError
from momentum.stride.domain.models import Journey, ProgressEvent
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.repositories.progress_repository import ProgressRepository
from momentum.stride.services.insights import DailyFocus, Insights, analyze, focus_for
from momentum.stride.services.stats_service import StatsService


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
        stats: StatsService,
    ) -> None:
        self._journeys = journeys
        self._events = events
        self._milestones = milestones
        self._achievements = achievements
        self._moments = moments
        self._transaction = transaction
        self._stats = stats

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

    def insights(
        self,
        timezone: str,
        start: date,
        end: date,
        year: int,
        today: date,
        *,
        journey_id: int | None,
        active_only: bool,
    ) -> Insights:
        if start > end or end > today or (end - start).days >= start.toordinal() - 1:
            raise ValidationError(
                "start_date", "Choose a valid period ending by the reference day."
            )
        if journey_id is not None:
            self._journeys.get_by_id(journey_id)
        rows = [
            row
            for row in self._read(timezone)
            if (journey_id is None or row.journey.id == journey_id)
            and (not active_only or row.journey.is_active)
        ]
        return analyze(rows, start, end, year, today)

    def today(self, timezone: str, day: date) -> list[DailyFocus]:
        zone = _zone(timezone)
        if day.toordinal() < 14:
            raise ValidationError("day", "Choose a day with a full fortnight of history.")
        first = day - timedelta(days=13)
        board: list[DailyFocus] = []
        with self._transaction():
            for journey in self._journeys.list_active():
                recent: list[ActivityEntry] = []
                # Assign dates once using the same zone as the activity trail.
                # A pair of UTC dates may be the same local day, or vice versa.
                active_dates: set[date] = set()
                for event in self._events.list_for_journey(journey.id):
                    stamp = _local(event.occurred_at, zone)
                    if stamp.date() <= day:
                        active_dates.add(stamp.date())
                    if first <= stamp.date() <= day:
                        recent.append(
                            ActivityEntry(str(event.id), journey, stamp, stamp.date(), event=event)
                        )
                dates = sorted(active_dates)
                progress = self._stats.get_progress(journey)
                next_step = None
                if progress.milestones_total:
                    next_step = next(
                        (
                            m.name
                            for m in self._milestones.list_for_journey(journey.id)
                            if m.is_pending
                        ),
                        None,
                    )
                board.append(
                    focus_for(
                        progress,
                        self._stats.get_streak(journey, reference_day=day, recorded_days=dates),
                        self._stats.get_pace(
                            journey, progress, reference_day=day, recorded_days=dates
                        ),
                        next_step,
                        recent,
                        day,
                        self._achievements.list_for_journey(journey.id),
                    )
                )
        priority = ("due", "streak", "pace", "start", "resume", "logged")
        return sorted(
            board,
            key=lambda item: (
                priority.index(item.priority),
                item.progress.journey.target_date or date.max,
                -item.streak.current_streak,
                item.progress.journey.id,
            ),
        )

    def _entries(self, timezone: str) -> list[ActivityEntry]:
        return sorted(self._read(timezone), key=_activity_order, reverse=True)

    def _read(self, timezone: str) -> list[ActivityEntry]:
        zone = _zone(timezone)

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
            local = _local(stamp, zone)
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

        return entries


def _local(stamp: datetime, zone: ZoneInfo) -> datetime:
    return stamp.astimezone(zone) if stamp.tzinfo else stamp.replace(tzinfo=zone)


def _zone(timezone: str) -> ZoneInfo:
    try:
        return ZoneInfo(timezone)
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise ValidationError("timezone", "Choose a valid IANA time zone.") from exc


def _activity_order(entry: ActivityEntry) -> tuple[datetime, int, str, int, str]:
    _, _, kind, source_id = entry.id.split(":")
    return (
        entry.occurred_at.astimezone(UTC),
        entry.journey.id,
        kind,
        int(source_id) if source_id.isdecimal() else 0,
        source_id,
    )
