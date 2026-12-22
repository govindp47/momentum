"""Calendar arithmetic for journeys that can stop and resume their timeline."""

from bisect import bisect_left, bisect_right
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime


@dataclass(frozen=True, slots=True)
class JourneyPause:
    """A half-open interval during which new activity cannot be recorded."""

    paused_at: datetime
    resumed_at: datetime | None = None

    def contains(self, stamp: datetime) -> bool:
        instant = activity_instant(stamp)
        return activity_instant(self.paused_at) <= instant and (
            self.resumed_at is None or instant < activity_instant(self.resumed_at)
        )


def activity_instant(stamp: datetime) -> datetime:
    """Compare lifecycle actions and activity on the server's local time basis."""
    return stamp.astimezone(UTC)


class JourneyCalendar:
    """Map real calendar dates to active-day ordinals and back.

    A pause skips the dates from its start through the day before its resume.
    Activity on a boundary date keeps that day in the timeline. An ongoing
    pause skips through the reference date, since its future end is unknown.
    """

    def __init__(
        self,
        pauses: Iterable[JourneyPause] = (),
        activity_dates: Iterable[date] = (),
        *,
        as_of: date = date.min,
    ) -> None:
        intervals: list[tuple[int, int]] = []
        for pause in pauses:
            start = pause.paused_at.date().toordinal()
            end = (
                pause.resumed_at.date().toordinal()
                if pause.resumed_at is not None
                else as_of.toordinal() + 1
            )
            if start < end:
                intervals.append((start, end))

        # Same-day transitions can make calendar ranges overlap or touch.
        merged: list[tuple[int, int]] = []
        for start, end in sorted(intervals):
            if merged and start <= merged[-1][1]:
                merged_start, merged_end = merged[-1]
                merged[-1] = (merged_start, max(merged_end, end))
            else:
                merged.append((start, end))

        kept = sorted({day.toordinal() for day in activity_dates}) if merged else []
        self._starts: list[int] = []
        self._ends: list[int] = []
        self._removed = [0]
        self._boundaries: list[int] = []
        for start, end in merged:
            for index in range(bisect_left(kept, start), bisect_left(kept, end)):
                day = kept[index]
                self._skip(start, day)
                start = day + 1
            self._skip(start, end)

    def _skip(self, start: int, end: int) -> None:
        if start < end:
            self._starts.append(start)
            self._ends.append(end)
            self._boundaries.append(start - self._removed[-1])
            self._removed.append(self._removed[-1] + end - start)

    def ordinal(self, day: date) -> int:
        """Return a day index counting only the tracked dates before this date."""
        day_number = day.toordinal()
        index = bisect_right(self._starts, day_number) - 1
        if index < 0:
            return day_number
        skipped = self._removed[index] + min(day_number, self._ends[index]) - self._starts[index]
        return day_number - skipped

    def through(self, day: date) -> int:
        """Return the active-day ordinal at or immediately before a calendar date."""
        day_number = day.toordinal()
        index = bisect_right(self._starts, day_number) - 1
        excluded = index >= 0 and day_number < self._ends[index]
        return self.ordinal(day) - int(excluded)

    def date_at(self, ordinal: int) -> date:
        """Return the real date corresponding to an active-day ordinal."""
        skipped = self._removed[bisect_right(self._boundaries, ordinal)]
        return date.fromordinal(ordinal + skipped)
