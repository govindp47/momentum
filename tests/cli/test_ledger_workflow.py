"""End-to-end coverage for recording and preserving Ledger history from the CLI."""

from datetime import date

import pytest
from typer.testing import CliRunner

from momentum.app.context import app_context
from momentum.cli.main import app
from momentum.config import get_config


@pytest.mark.usefixtures("isolated_db")
def test_ledger_cli_corrects_an_entry_and_preserves_it_through_archive() -> None:
    runner = CliRunner()
    day = date(2024, 1, 10)
    log_command = ["ledger", "tracking", "log", "--date", day.isoformat()]

    added = runner.invoke(app, ["ledger", "task", "add"], input="Walk\nWalk for 20 minutes\n")
    assert added.exit_code == 0, added.output
    recorded = runner.invoke(app, log_command, input="maybe\nn\n")
    assert recorded.exit_code == 0, recorded.output
    assert "Please enter y or n." in recorded.output

    with app_context(get_config()) as context:
        ((task, entry),) = context.ledger_tracking_service.get_history()
        assert task.name == "Walk"
        assert task.cutoff_message == "Walk for 20 minutes"
        assert entry.date == day
        assert entry.completed is False

    corrected = runner.invoke(app, log_command, input="y\n")
    assert corrected.exit_code == 0, corrected.output
    assert "Already recorded" in corrected.output
    archived = runner.invoke(app, ["ledger", "task", "remove", "Walk"])
    assert archived.exit_code == 0, archived.output
    inactive = runner.invoke(app, log_command)
    assert inactive.exit_code == 0, inactive.output
    assert "No active tasks" in inactive.output
    history = runner.invoke(
        app,
        [
            "ledger",
            "tracking",
            "history",
            "Walk",
            "--from",
            day.isoformat(),
            "--to",
            day.isoformat(),
        ],
    )
    assert history.exit_code == 0, history.output
    assert day.isoformat() in history.output

    restored = runner.invoke(app, ["ledger", "task", "restore", str(task.id)])
    assert restored.exit_code == 0, restored.output
    with app_context(get_config()) as context:
        ((active_task, final_entry),) = context.ledger_tracking_service.get_day_entries(day)
        assert active_task.id == task.id
        assert final_entry is not None
        assert final_entry.task_id == task.id
        assert final_entry.date == day
        assert final_entry.created_at == entry.created_at
        assert final_entry.completed is True
