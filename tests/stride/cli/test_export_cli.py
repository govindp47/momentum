"""End-to-end CLI tests for Momentum export commands."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

from momentum.cli.main import app

runner = CliRunner()

pytestmark = pytest.mark.usefixtures("isolated_db")


def _create_quantity_journey(name: str) -> None:
    result = runner.invoke(
        app,
        [
            "stride",
            "journey",
            "create",
            name,
            "--method",
            "quantity",
            "--target",
            "100",
            "--unit",
            "km",
            "--no-prompt",
        ],
    )

    assert result.exit_code == 0, result.output
    started = runner.invoke(app, ["stride", "journey", "start", name])
    assert started.exit_code == 0, started.output


def _log_run(note: str) -> None:
    result = runner.invoke(
        app,
        [
            "stride",
            "progress",
            "log",
            "Run",
            "--value",
            "5.25",
            "--date",
            "2024-01-10",
            "--time",
            "07:30",
            "--note",
            note,
        ],
    )
    assert result.exit_code == 0, result.output


class TestExportJSONCLI:
    def test_export_json(self, tmp_path: Path) -> None:
        _create_quantity_journey("Run")
        _create_quantity_journey("Cycle")
        _log_run("Morning loop")
        output = tmp_path / "export.json"

        result = runner.invoke(
            app,
            [
                "stride",
                "export",
                "json",
                "--output",
                str(output),
                "--journey",
                "Run",
            ],
        )

        assert result.exit_code == 0, result.output
        payload = json.loads(output.read_text(encoding="utf-8"))
        assert payload["format"] == "stride"
        assert payload["version"] == 2
        (record,) = payload["journeys"]
        journey = record["journey"]
        assert (journey["name"], journey["unit"], journey["target_value"]) == ("Run", "km", 100)
        (event,) = record["progress_events"]
        assert event["journey_id"] == journey["id"]
        assert event["event_type"] == "progress"
        assert event["value"] == 5.25
        assert event["occurred_at"] == "2024-01-10T07:30:00"
        assert event["note"] == "Morning loop"


class TestExportCSVCLI:
    def test_export_csv(self, tmp_path: Path) -> None:
        _create_quantity_journey("Run")
        note = "Morning loop, via the park\nSecond lap"
        _log_run(note)

        result = runner.invoke(
            app,
            [
                "stride",
                "export",
                "csv",
                "--output",
                str(tmp_path),
            ],
        )

        assert result.exit_code == 0, result.output

        (export,) = tmp_path.glob("*.csv")
        assert export.name == "1_run.csv"
        with export.open(newline="", encoding="utf-8") as file:
            (row,) = csv.DictReader(file)
        assert row["journey_id"] == "1"
        assert row["event_type"] == "progress"
        assert row["value"] == "5.25"
        assert row["milestone_id"] == row["duration_seconds"] == ""
        assert row["occurred_at"] == "2024-01-10T07:30:00"
        assert row["note"] == note
