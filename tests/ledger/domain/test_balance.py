"""Tests for the Ledger balance signals displayed in Insights."""

from datetime import date, datetime

import pytest

from momentum.ledger.domain.balance import cumulative_balance, short_balance
from momentum.ledger.domain.models import Task


@pytest.fixture
def commitments() -> list[Task]:
    return [
        Task(task_id, name, f"Practice {name}", datetime(2024, 1, 1))
        for task_id, name in enumerate(("Walk", "Read", "Draw"), start=1)
    ]


def test_short_balance_ranks_the_strongest_comeback_once(commitments: list[Task]) -> None:
    analysis = short_balance(
        commitments,
        totals=(26, 4, 5),
        thirds=[(10, 0, 1), (10, 0, 1), (6, 4, 3)],
        weeks=[(7, 0, 1), (7, 0, 0), (7, 1, 1), (4, 2, 2), (1, 1, 1)],
    )

    assert analysis.score == pytest.approx(38.57142857)
    assert analysis.level == "Concentrated"
    focus, comeback = [signal for signal in analysis.highlights if signal.subject_id is not None]
    assert (focus.title, focus.value) == ("Focus Release", "Walk")
    assert (comeback.title, comeback.value) == ("Comeback Pulse", "Read")
    assert comeback.detail == "0% → 30.8% in the latest stretch"


def test_monthly_balance_uses_latest_checkpoint_and_breaks_streak_at_missing_month(
    commitments: list[Task],
) -> None:
    analysis = cumulative_balance(
        commitments,
        [
            (date(2024, 1, 31), (30, 30, 30)),
            (date(2024, 1, 15), (100, 0, 0)),
            (date(2024, 3, 31), (40, 30, 30)),
            (date(2024, 4, 30), (40, 30, 30)),
        ],
    )

    signals = {signal.key: signal for signal in analysis.highlights}
    assert signals["long-range-rhythm"].detail == "90/100 across 3 months"
    assert signals["balance-peak"].value == "Jan 2024"
    assert signals["harmony-era"].value == "2 months"
