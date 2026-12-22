"""Ledger balance scoring and signal ranking across short and cumulative windows."""

from __future__ import annotations

from calendar import month_abbr
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from functools import reduce
from itertools import pairwise
from math import ceil, floor
from operator import add
from typing import Literal

from momentum.ledger.domain.models import Task

Tone = Literal["positive", "neutral", "attention", "critical"]


@dataclass(frozen=True, slots=True)
class BalanceSignal:
    key: str
    title: str
    value: str
    detail: str
    tone: Tone
    rank: float
    subject_id: int | None = None


@dataclass(frozen=True, slots=True)
class BalanceAnalysis:
    score: float | None
    level: str
    highlights: list[BalanceSignal]
    unavailable_reason: str | None = None


@dataclass(frozen=True, slots=True)
class _Window:
    shares: tuple[float, ...]
    score: float
    month: date | None = None

    @property
    def month_label(self) -> str:
        assert self.month is not None
        return f"{month_abbr[self.month.month]} {self.month.year}"


def balance_ranges(start: date, end: date, count: int) -> list[tuple[date, date]]:
    """Split an inclusive date span using the same boundaries as its daily buckets."""
    days = (end - start).days + 1
    return [
        (
            start + timedelta(days=ceil(index * days / count)),
            start + timedelta(days=ceil((index + 1) * days / count) - 1),
        )
        for index in range(count)
    ]


def _window(amounts: Sequence[int | float], month: date | None = None) -> _Window | None:
    total = reduce(add, amounts, 0.0)
    if total <= 0:
        return None
    shares = tuple(amount / total * 100 for amount in amounts)
    ideal = 100 / len(shares)
    variation = reduce(add, (abs(share - ideal) for share in shares), 0.0) / 2
    return _Window(shares, max(0, min(100, 100 * (1 - variation / (100 - ideal)))), month)


def _rounded(value: float) -> int:
    whole = floor(value)
    return whole + int(value - whole >= 0.5)


def _percent(value: float) -> str:
    return f"{_rounded(value * 10) / 10:g}%"


def _level(score: float) -> tuple[str, Tone]:
    if score >= 85:
        return "Well balanced", "positive"
    if score >= 70:
        return "Generally balanced", "neutral"
    if score >= 50:
        return "Uneven", "attention"
    return "Concentrated", "critical"


def _highest_signals(candidates: list[BalanceSignal], *, cumulative: bool) -> list[BalanceSignal]:
    selected: list[BalanceSignal] = []
    titles: set[str] = set()
    subjects: set[int] = set()
    for signal in sorted(candidates, key=lambda row: row.rank, reverse=True):
        if signal.title in titles or (
            signal.subject_id is not None and signal.subject_id in subjects
        ):
            continue
        selected.append(signal)
        titles.add(signal.title)
        if signal.subject_id is not None:
            subjects.add(signal.subject_id)
        if len(selected) == 5:
            break
    for index in range(len(selected) + 1, 6):
        selected.append(
            BalanceSignal(
                f"pattern-forming-{index}",
                "Pattern Forming",
                "More history needed" if cumulative else "More signal needed",
                "A longer range will reveal another durable signal"
                if cumulative
                else "The next few days will sharpen this view",
                "neutral",
                0,
            )
        )
    return selected


def _arcs(
    tasks: Sequence[Task], early: Sequence[float], recent: Sequence[float], *, cumulative: bool
) -> list[BalanceSignal]:
    ideal = 100 / len(tasks)
    minimum = max(3, ideal * 0.15)
    result = []
    for task, before, after in zip(tasks, early, recent, strict=True):
        gain = abs(before - ideal) - abs(after - ideal)
        if gain < 3:
            continue
        transition = f"{_percent(before)} → {_percent(after)}"
        if before < ideal * 0.8 and after - before >= minimum:
            result.append(
                BalanceSignal(
                    f"comeback-{'arc' if cumulative else 'pulse'}-{task.id}",
                    "Comeback Arc" if cumulative else "Comeback Pulse",
                    task.name,
                    transition + (", closing the gap" if cumulative else " in the latest stretch"),
                    "positive",
                    80 + min(18, gain),
                    task.id,
                )
            )
        if before > ideal * 1.3 and before - after >= minimum:
            result.append(
                BalanceSignal(
                    f"focus-release-{task.id}",
                    "Focus Release",
                    task.name,
                    transition + (", easing concentration" if cumulative else ", easing the pull"),
                    "positive",
                    81 + min(18, gain),
                    task.id,
                )
            )
    return result


def _longest_run(windows: Sequence[_Window | None], matches: Callable[[_Window], bool]) -> int:
    longest = current = 0
    previous_month: date | None = None
    for window in windows:
        if window is None:
            current = 0
            continue
        month = window.month
        if previous_month is not None and month is not None:
            elapsed = (month.year - previous_month.year) * 12 + month.month - previous_month.month
            if elapsed != 1:
                current = 0
        current = current + 1 if matches(window) else 0
        longest = max(current, longest)
        previous_month = month
    return longest


def _runs(windows: Sequence[_Window | None], *, cumulative: bool) -> list[BalanceSignal]:
    harmony = _longest_run(windows, lambda window: window.score >= 70)
    concentration = _longest_run(windows, lambda window: window.score < 50)
    unit = "months" if cumulative else "weeks"
    result = []
    if harmony >= 2:
        result.append(
            BalanceSignal(
                "harmony-era" if cumulative else "harmony-streak",
                "Harmony Era" if cumulative else "Harmony Streak",
                f"{harmony} {unit}",
                "Longest sustained balanced chapter"
                if cumulative
                else "Sustained a healthy balance range",
                "positive",
                72 + harmony * 6,
            )
        )
    if concentration >= 2:
        result.append(
            BalanceSignal(
                "concentration-era" if cumulative else "red-flag-stretch",
                "Concentration Era" if cumulative else "Red-Flag Stretch",
                f"{concentration} {unit}",
                "Longest chapter pulled toward too few areas"
                if cumulative
                else "Focus stayed concentrated for too long",
                "critical",
                86 + concentration * 7,
            )
        )
    return result


def short_balance(
    tasks: Sequence[Task],
    totals: Sequence[int],
    thirds: Sequence[Sequence[int]],
    weeks: Sequence[Sequence[int]],
) -> BalanceAnalysis:
    if len(tasks) < 2:
        return BalanceAnalysis(
            None,
            "Awaiting a pattern",
            [],
            "Select at least two commitments to evaluate your current balance.",
        )
    overall = _window(totals)
    if overall is None:
        return BalanceAnalysis(
            None,
            "Awaiting a pattern",
            [],
            "There is not enough activity in the last 30 days to read your balance yet.",
        )

    level, tone = _level(overall.score)
    candidates = [
        BalanceSignal(
            "thirty-day-rhythm",
            "30-Day Rhythm",
            level,
            f"{_rounded(overall.score)}/100 balance score",
            tone,
            110,
        )
    ]
    early, recent = _window(thirds[0]), _window(thirds[-1])
    if early and recent:
        candidates.extend(_arcs(tasks, early.shares, recent.shares, cumulative=False))
    windows = [_window(amounts) for amounts in weeks]
    candidates.extend(_runs(windows, cumulative=False))

    ideal = 100 / len(tasks)
    shares = list(zip(tasks, overall.shares, strict=True))
    quiet_task, quiet = min(shares, key=lambda item: item[1])
    dominant_task, dominant = max(shares, key=lambda item: item[1])
    if quiet < ideal * 0.55:
        candidates.append(
            BalanceSignal(
                f"quiet-corner-{quiet_task.id}",
                "Quiet Corner",
                quiet_task.name,
                f"{_percent(quiet)} share — needs more room now",
                "critical" if quiet == 0 else "attention",
                70 + min(22, (ideal - quiet) / ideal * 22),
                quiet_task.id,
            )
        )
    if dominant > ideal * 1.55:
        candidates.append(
            BalanceSignal(
                f"focus-magnet-{dominant_task.id}",
                "Focus Magnet",
                dominant_task.name,
                f"{_percent(dominant)} share — pulling attention inward",
                "attention",
                72 + min(22, (dominant - ideal) / ideal * 18),
                dominant_task.id,
            )
        )
    top_two = sum(sorted(overall.shares, reverse=True)[:2])
    threshold = max(70, 200 / len(tasks) * 1.2)
    if len(tasks) >= 3 and top_two > threshold:
        candidates.append(
            BalanceSignal(
                "two-way-pull",
                "Two-Way Pull",
                f"{_percent(top_two)} combined",
                "Two commitments are shaping most of this month",
                "attention",
                68 + min(24, top_two - threshold),
            )
        )

    balanced = sum(ideal * 0.7 <= share <= ideal * 1.3 for share in overall.shares)
    ratio = balanced / len(tasks)
    candidates.append(
        BalanceSignal(
            "balanced-core",
            "Balanced Core" if ratio >= 0.7 else "Narrow Core",
            f"{balanced} of {len(tasks)}",
            "Most commitments sit near an even share"
            if ratio >= 0.7
            else "Only a few commitments sit near the center",
            "positive" if ratio >= 0.7 else "neutral" if ratio >= 0.4 else "attention",
            58 + ratio * 24,
        )
    )

    turns = [
        (b.score - a.score, index)
        for index, (a, b) in enumerate(pairwise(windows), 2)
        if a is not None and b is not None
    ]
    change, week = max(turns, key=lambda row: row[0], default=(0.0, 0))
    if change >= 5:
        candidates.append(
            BalanceSignal(
                "turning-week",
                "Turning Week",
                f"Week {week}",
                f"Balance lifted {_rounded(change)} points",
                "positive",
                64 + min(24, change),
            )
        )

    center_task, center = min(shares, key=lambda item: abs(item[1] - ideal))
    candidates.append(
        BalanceSignal(
            f"center-thread-{center_task.id}",
            "Center Thread",
            center_task.name,
            f"{_percent(center)} share — closest to balance",
            "neutral",
            38,
            center_task.id,
        )
    )
    peak = max(
        (window for window in windows if window), key=lambda window: window.score, default=None
    )
    if peak is not None:
        candidates.append(
            BalanceSignal(
                "weekly-high-water",
                "High-Water Week",
                f"{_rounded(peak.score)}/100",
                "Strongest short balance window",
                "positive" if peak.score >= 70 else "neutral",
                34 + peak.score / 10,
            )
        )
    return BalanceAnalysis(overall.score, level, _highest_signals(candidates, cumulative=False))


def cumulative_balance(
    tasks: Sequence[Task], checkpoints: Sequence[tuple[date, Sequence[float]]]
) -> BalanceAnalysis:
    if len(tasks) < 2:
        return BalanceAnalysis(
            None,
            "Awaiting a longer range",
            [],
            "Select at least two commitments to analyze a cumulative balance trend.",
        )

    latest_by_month = {
        (day.year, day.month): (day, shares)
        for day, shares in sorted(checkpoints, key=lambda item: item[0])
    }
    windows = [
        window
        for day, shares in latest_by_month.values()
        if (window := _window(tuple(max(0, value) for value in shares), day)) is not None
    ]
    size = len(windows)
    if size < 3:
        return BalanceAnalysis(
            None,
            "Awaiting a longer range",
            [],
            "At least three months of cumulative balance data are required.",
        )

    latest = windows[-1]
    level, tone = _level(latest.score)
    candidates = [
        BalanceSignal(
            "long-range-rhythm",
            "Long-Range Rhythm",
            level,
            f"{_rounded(latest.score)}/100 across {size} months",
            tone,
            110,
        )
    ]
    width = min(3, size // 3)
    early, recent = windows[:width], windows[-width:]
    candidates.extend(
        _arcs(tasks, _average_shares(early), _average_shares(recent), cumulative=True)
    )
    candidates.extend(_runs(windows, cumulative=True))

    ideal = 100 / len(tasks)
    patterns = [
        (
            task,
            sum(share < ideal * 0.55 for share in shares),
            sum(share > ideal * 1.55 for share in shares),
            _average([abs(s - ideal) for s in shares]),
        )
        for task, shares in zip(
            tasks, zip(*(window.shares for window in windows), strict=True), strict=True
        )
    ]
    minimum = max(2, ceil(size * 0.4))
    task, quiet, _, _ = max(patterns, key=lambda row: (row[1], row[3]))
    if quiet >= minimum:
        candidates.append(
            BalanceSignal(
                f"quiet-drift-{task.id}",
                "Quiet Drift",
                task.name,
                f"Underweighted through {quiet} of {size} months",
                "attention",
                70 + quiet / size * 25,
                task.id,
            )
        )
    task, _, heavy, _ = max(patterns, key=lambda row: (row[2], row[3]))
    if heavy >= minimum:
        candidates.append(
            BalanceSignal(
                f"focus-gravity-{task.id}",
                "Focus Gravity",
                task.name,
                f"Overweighted through {heavy} of {size} months",
                "attention",
                72 + heavy / size * 25,
                task.id,
            )
        )
    change = _average([w.score for w in recent]) - _average([w.score for w in early])
    if abs(change) >= 5:
        sign = "+" if change > 0 else "\N{MINUS SIGN}"
        candidates.append(
            BalanceSignal(
                "balance-momentum",
                "Balance Momentum",
                "Moving inward" if change > 0 else "Drifting outward",
                f"{sign}{_rounded(abs(change))} points from early to recent months",
                "positive" if change > 0 else "attention",
                68 + min(25, abs(change)),
            )
        )

    task, _, _, deviation = min(patterns, key=lambda row: row[3])
    if deviation <= ideal * 0.4:
        candidates.append(
            BalanceSignal(
                f"steady-anchor-{task.id}",
                "Steady Anchor",
                task.name,
                f"Stayed within about {_rounded(deviation)} points of balance",
                "positive",
                58 + max(0, 22 * (1 - deviation / ideal)),
                task.id,
            )
        )
    _structural_turn(candidates, windows)
    strongest = max(windows, key=lambda window: window.score)
    hardest = min(windows, key=lambda window: window.score)
    candidates.extend(
        [
            BalanceSignal(
                "balance-peak",
                "Balance Peak",
                strongest.month_label,
                f"{_rounded(strongest.score)}/100 — strongest alignment",
                "positive" if strongest.score >= 70 else "neutral",
                34 + strongest.score / 10,
            ),
            BalanceSignal(
                "hardest-chapter",
                "Hardest Chapter",
                hardest.month_label,
                f"{_rounded(hardest.score)}/100 — strongest concentration",
                "critical" if hardest.score < 50 else "attention",
                28 + (100 - hardest.score) / 10,
            ),
            BalanceSignal(
                f"closest-thread-{task.id}",
                "Closest Thread",
                task.name,
                "Nearest to an even share across the full range",
                "neutral",
                32,
                task.id,
            ),
        ]
    )
    return BalanceAnalysis(latest.score, level, _highest_signals(candidates, cumulative=True))


def _month_ordinal(window: _Window) -> int:
    assert window.month is not None
    return window.month.year * 12 + window.month.month


def _structural_turn(candidates: list[BalanceSignal], windows: Sequence[_Window]) -> None:
    turns: list[tuple[float, _Window]] = []
    for previous, current, next_window in zip(
        windows[:-2], windows[1:-1], windows[2:], strict=True
    ):
        if (
            _month_ordinal(current) != _month_ordinal(previous) + 1
            or _month_ordinal(next_window) != _month_ordinal(current) + 1
        ):
            continue
        change = current.score - previous.score
        if change >= 7 and next_window.score >= previous.score + change * 0.5:
            turns.append((change, current))
    if turns:
        change, window = max(turns, key=lambda item: item[0])
        candidates.append(
            BalanceSignal(
                "structural-turn",
                "Structural Turn",
                f"{window.month_label} onward",
                f"A {_rounded(change)}-point lift held into the next month",
                "positive",
                74 + min(22, change),
            )
        )


def _average(values: Sequence[float]) -> float:
    # Preserve the running sum used by the original client scoring and its tie-breaks.
    return reduce(add, values, 0.0) / len(values)


def _average_shares(windows: Sequence[_Window]) -> tuple[float, ...]:
    return tuple(
        _average(shares) for shares in zip(*(window.shares for window in windows), strict=True)
    )
