"""End-to-end API coverage for Stride journey lifecycle and pause-aware compilation."""

from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from momentum.api.app import create_app
from momentum.app.context import AppContext
from momentum.config import AppConfig
from momentum.stride.domain.models import Milestone
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository

BASE = "/api/v1/stride/journeys"


@pytest.fixture
def lifecycle_api(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[TestClient, AppContext, list[datetime]]]:
    now = [datetime(2026, 1, 1, 9, tzinfo=UTC)]
    config = AppConfig(tmp_path, tmp_path / "stride-lifecycle.db", environment="test")
    context = AppContext(config, stride_clock=lambda: now[0], moments_clock=lambda: now[0])
    monkeypatch.setattr("momentum.app.lifespan.AppContext", lambda _: context)

    with TestClient(create_app(lambda: config)) as client:
        credentials = {"username": "owner", "password": "correct horse battery"}
        assert (
            client.post(
                "/api/v1/auth/signup", json={**credentials, "name": "Momentum Owner"}
            ).status_code
            == 201
        )
        assert client.post("/api/v1/auth/login", json=credentials).status_code == 200
        yield client, context, now


def create_journey(client: TestClient, **fields: object) -> str:
    created = client.post(
        BASE,
        json={
            "name": "Journey lifecycle",
            "category": "creative_projects",
            "tracking_method": "count",
            "target_value": 2,
            "unit": "times",
            "chapter_mode": "repeating",
            "chapter_blueprint": "Progress",
            **fields,
        },
    )
    assert created.status_code == 201
    return f"{BASE}/{created.json()['id']}"


def test_plan_starts_explicitly_and_only_logs_finish_it(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, context, now = lifecycle_api
    path = create_journey(client)
    initial = client.get(path).json()
    assert initial["status"] == "planned"
    assert initial["started_at"] is None and not initial["accepts_progress"]
    assert client.get(BASE, params={"status": "planned"}).json() == [initial]
    assert client.get(BASE, params={"status": "active"}).json() == []
    for action in ("progress", "pause", "resume", "archive", "reopen"):
        assert client.post(f"{path}/{action}", json={}).status_code == 409

    now[0] = datetime(2026, 1, 3, 10, tzinfo=UTC)
    started = client.post(f"{path}/start").json()
    assert started["status"] == "active"
    assert started["started_at"] == "2026-01-03T10:00:00Z"
    assert started["start_date"] == "2026-01-03"
    assert client.post(f"{path}/start").status_code == 409
    assert client.patch(path, json={"start_date": "2026-01-02"}).status_code == 409
    assert client.post(f"{path}/complete").status_code == 404
    assert client.post(f"{path}/progress", json={}).status_code == 201
    assert client.get(path).json()["status"] == "active"

    now[0] = datetime(2026, 1, 4, 11, tzinfo=UTC)
    final = client.post(f"{path}/progress", json={})
    assert final.status_code == 201
    assert client.get(path).json()["status"] == "completed"
    journey = context.stride_journey_service.get_journey(started["id"])
    assert journey.completed_at == now[0] and journey.completion_event_id == final.json()["id"]
    assert client.post(f"{path}/progress", json={}).status_code == 409
    assert client.post(f"{path}/reopen").status_code == 409

    assert client.delete(f"/api/v1/stride/progress/{final.json()['id']}").status_code == 204
    assert client.get(path).json()["status"] == "active"
    assert context.stride_journey_service.get_journey(started["id"]).completed_at is None


def test_restart_copies_configuration_and_opens_one_run_at_a_time(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, context, now = lifecycle_api
    original = create_journey(
        client,
        name="Reading",
        description="Read both chapters",
        category="learning_skills",
        target_date="2026-01-08",
        chapter_mode="individual",
        chapter_blueprint=None,
        chapter_names=["Introduction", "Conclusion"],
        achievements=[
            {
                "title": "Read the conclusion",
                "description": "Finish the final chapter",
                "stone": "concord",
                "criteria": {"kind": "chapter", "chapter": 2},
            },
            {
                "title": "Read twice",
                "stone": "concord",
                "condition": "total_progress",
                "threshold": 2,
            },
        ],
    )
    assert client.get(f"{original}/connected").json() == [client.get(original).json()]
    assert client.post(f"{original}/restart").status_code == 409
    assert client.post(f"{BASE}/999/restart").status_code == 404
    assert client.get(f"{BASE}/999/connected").status_code == 404
    assert client.post(f"{original}/start").status_code == 200
    assert client.post(f"{original}/restart").json() == {
        "detail": "Only completed journeys can be restarted."
    }
    assert client.post(f"{original}/pause").status_code == 200
    assert client.post(f"{original}/restart").status_code == 409
    now[0] = datetime(2026, 1, 3, 9, tzinfo=UTC)
    assert client.post(f"{original}/resume").status_code == 200
    for milestone in client.get(f"{original}/milestones").json():
        assert (
            client.post(f"{original}/progress", json={"milestone_id": milestone["id"]}).status_code
            == 201
        )
    original_journey = client.get(original).json()
    assert original_journey["status"] == "completed"
    assert original_journey["run_number"] is None
    original_logs = client.get(f"{original}/progress").json()
    original_achievements = client.get(f"{original}/achievements").json()
    original_postings = context.moments_service.history()
    original_chapters = client.get(f"{original}/milestones").json()

    unrelated = create_journey(client, name="Other reading")
    now[0] = datetime(2026, 2, 1, 9, tzinfo=UTC)
    restarted = client.post(f"{original}/restart")
    assert restarted.status_code == 201
    second_journey = restarted.json()
    second = f"{BASE}/{second_journey['id']}"
    assert client.get(second).json() == second_journey
    assert second_journey["name"] == "Reading"
    assert second_journey["run_number"] == 2
    assert client.get(f"{BASE}/Reading").json() == {**original_journey, "run_number": 1}
    assert client.patch(unrelated, json={"name": "reading"}).status_code == 409
    assert client.post(f"{original}/restart").status_code == 409
    assert second_journey["status"] == "planned"
    assert second_journey["started_at"] is None
    assert not second_journey["accepts_progress"]
    assert second_journey["start_date"] == "2026-02-01"
    for field in (
        "description",
        "category",
        "tracking_method",
        "target_value",
        "target_date",
        "unit",
        "chapter_mode",
    ):
        assert second_journey[field] == original_journey[field]
    assert second_journey in client.get(BASE, params={"status": "planned"}).json()
    assert client.get(BASE, params={"status": "active"}).json() == []
    assert client.get(f"{second}/progress").json() == []
    assert client.get(f"{second}/stats").json()["progress"]["current_value"] == 0
    assert JourneyPauseRepository(context.connection).list_for_journey(second_journey["id"]) == []
    assert context.moments_service.history() == original_postings

    chapters = client.get(f"{second}/milestones").json()
    for chapter, previous in zip(chapters, original_chapters, strict=True):
        assert chapter["id"] != previous["id"]
        assert chapter["name"] == previous["name"]
        assert chapter["position"] == previous["position"]
        assert chapter["status"] == "pending" and chapter["completed_at"] is None
    definitions = client.get(f"{second}/achievements").json()["achievements"]
    assert definitions[0]["criterion"]["chapter_ids"] == [chapters[1]["id"]]
    for definition, previous in zip(
        definitions, original_achievements["achievements"], strict=True
    ):
        assert definition["id"] != previous["id"]
        assert definition["title"] == previous["title"]
        assert definition["completed_at"] is None and definition["moments_earned"] == 0

    assert (
        client.post(f"{second}/progress", json={"milestone_id": chapters[0]["id"]}).status_code
        == 409
    )
    assert client.patch(second, json={"name": "Reading the second edition"}).status_code == 200
    now[0] = datetime(2026, 2, 2, 9, tzinfo=UTC)
    started = client.post(f"{second}/start").json()
    assert started["status"] == "active"
    assert started["started_at"] == "2026-02-02T09:00:00Z"
    assert started["start_date"] == "2026-02-02"
    assert started["target_date"] == original_journey["target_date"]
    assert client.post(f"{original}/restart").status_code == 409
    assert client.post(f"{second}/pause").status_code == 200
    assert client.post(f"{original}/restart").status_code == 409
    assert client.post(f"{second}/resume").status_code == 200
    for chapter in chapters:
        assert (
            client.post(f"{second}/progress", json={"milestone_id": chapter["id"]}).status_code
            == 201
        )
    assert client.get(second).json()["status"] == "completed"
    assert all(
        entry["completed_at"]
        for entry in client.get(f"{second}/achievements").json()["achievements"]
    )
    from_second = client.post(f"{second}/restart")
    assert from_second.status_code == 201
    assert from_second.json()["status"] == "planned"
    assert from_second.json()["run_number"] == 3
    assert from_second.json()["name"] == "Reading the second edition"
    third = f"{BASE}/{from_second.json()['id']}"
    assert client.post(f"{original}/restart").status_code == 409
    assert client.post(f"{second}/restart").status_code == 409
    paths = (original, second, third)
    expected = [client.get(path).json() for path in paths]
    for path in paths:
        assert client.get(f"{path}/connected").json() == expected
    assert client.get(f"{unrelated}/connected").json() == [client.get(unrelated).json()]
    assert client.get(original).json() == {**original_journey, "run_number": 1}
    assert client.get(f"{original}/progress").json() == original_logs
    assert client.get(f"{original}/achievements").json() == original_achievements
    assert client.post(f"{original}/archive").status_code == 200
    assert client.post(f"{original}/restart").status_code == 409
    assert client.get(f"{third}/connected").json()[0]["status"] == "archived"


def test_simultaneous_restarts_admit_only_one_request(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = lifecycle_api
    first = create_journey(client, target_value=1)
    assert client.post(f"{first}/start").status_code == 200
    assert client.post(f"{first}/progress", json={}).status_code == 201
    second_id = client.post(f"{first}/restart").json()["id"]
    second = f"{BASE}/{second_id}"
    assert client.post(f"{second}/start").status_code == 200
    assert client.post(f"{second}/progress", json={}).status_code == 201

    with ThreadPoolExecutor(max_workers=2) as requests:
        responses = list(requests.map(client.post, (f"{first}/restart", f"{second}/restart")))

    assert sorted(response.status_code for response in responses) == [201, 409]
    runs = client.get(f"{first}/connected").json()
    assert [run["run_number"] for run in runs] == [1, 2, 3]
    assert [run["status"] for run in runs] == ["completed", "completed", "planned"]


def test_restart_rolls_back_if_a_checkpoint_cannot_be_copied(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, context, _ = lifecycle_api
    original = create_journey(
        client,
        target_value=1,
        chapter_mode="individual",
        chapter_blueprint=None,
        chapter_names=["Only chapter"],
    )
    journey_id = client.post(f"{original}/start").json()["id"]
    milestone_id = client.get(f"{original}/milestones").json()[0]["id"]
    assert (
        client.post(f"{original}/progress", json={"milestone_id": milestone_id}).status_code == 201
    )
    completed = client.get(original).json()

    def fail_copy(*args: object, **kwargs: object) -> Milestone:
        raise RuntimeError("Cannot copy checkpoint")

    with monkeypatch.context() as patch:
        patch.setattr(MilestoneRepository, "create", fail_copy)
        with pytest.raises(RuntimeError, match="Cannot copy checkpoint"):
            context.stride_journey_service.restart(journey_id)

    assert client.get(BASE).json() == [completed]
    assert client.get(f"{original}/connected").json() == [completed]
    assert client.post(f"{original}/restart").status_code == 201


@pytest.mark.parametrize("original_status", ["active", "paused", "completed"])
def test_archive_and_restore_preserve_pause_and_awards(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
    original_status: str,
) -> None:
    client, context, now = lifecycle_api
    path = create_journey(client, target_value=1)
    started = client.post(f"{path}/start").json()
    now[0] = datetime(2026, 1, 2, 10, tzinfo=UTC)
    if original_status == "paused":
        assert client.post(f"{path}/pause").status_code == 200
    elif original_status == "completed":
        assert client.post(f"{path}/progress", json={}).status_code == 201
    before = context.moments_service.history()
    now[0] = datetime(2026, 1, 3, 10, tzinfo=UTC)

    assert client.post(f"{path}/archive").json()["status"] == "archived"
    assert client.post(f"{path}/resume").status_code == 409
    now[0] = datetime(2026, 1, 5, 10, tzinfo=UTC)
    restored = client.post(f"{path}/reopen")
    assert restored.status_code == 200
    assert restored.json()["status"] == (
        "completed" if original_status == "completed" else "paused"
    )
    assert restored.json()["started_at"] == started["started_at"]
    assert context.moments_service.history() == before

    pauses = JourneyPauseRepository(context.connection)
    if original_status == "completed":
        assert pauses.list_for_journey(started["id"]) == []
    else:
        (pause,) = pauses.list_for_journey(started["id"])
        assert pause.paused_at.day == (2 if original_status == "paused" else 3)
        assert pause.resumed_at is None
        assert client.post(f"{path}/resume").json()["status"] == "active"
        assert pauses.list_for_journey(started["id"])[0].resumed_at == now[0]


def test_pauses_and_archive_days_are_skipped_during_replay(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, context, now = lifecycle_api
    path = create_journey(
        client,
        target_value=7,
        achievements=[
            {"title": "Seven days", "stone": "concord", "condition": "streak_days", "threshold": 7}
        ],
    )
    journey_id = client.post(f"{path}/start").json()["id"]
    for day in range(1, 6):
        now[0] = datetime(2026, 1, day, 9, tzinfo=UTC)
        assert client.post(f"{path}/progress", json={}).status_code == 201
    now[0] = datetime(2026, 1, 5, 20, tzinfo=UTC)
    assert client.post(f"{path}/pause").json()["status"] == "paused"
    now[0] = datetime(2026, 1, 20, 9, tzinfo=UTC)
    assert client.post(f"{path}/resume").json()["status"] == "active"
    assert (
        client.post(
            f"{path}/progress", json={"occurred_at": "2026-01-09T12:00:00+05:30"}
        ).status_code
        == 400
    )
    assert client.post(f"{path}/progress", json={}).status_code == 201
    now[0] = datetime(2026, 1, 21, 9, tzinfo=UTC)
    assert client.post(f"{path}/archive").json()["status"] == "archived"
    now[0] = datetime(2026, 2, 5, 9, tzinfo=UTC)
    assert client.post(f"{path}/reopen").json()["status"] == "paused"
    assert client.post(f"{path}/resume").json()["status"] == "active"
    final = client.post(f"{path}/progress", json={})
    assert final.status_code == 201
    assert client.get(path).json()["status"] == "completed"

    details = client.get(f"{path}/achievements").json()
    assert details["achievements"][0]["moments_earned"] == 200
    assert details["achievements"][0]["completion_event_id"] == final.json()["id"]
    assert client.get(f"{path}/stats").json()["streak"]["longest_streak"] == 7
    before = context.moments_service.history()
    assert client.post(f"{path}/achievements/refresh").status_code == 204
    assert context.moments_service.history() == before
    assert len(JourneyPauseRepository(context.connection).list_for_journey(journey_id)) == 2


def test_resume_reconciles_deadline_criteria_without_an_extra_log(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = lifecycle_api
    path = create_journey(
        client,
        target_value=10,
        target_date="2026-01-10",
        achievements=[
            {
                "title": "Five active days early",
                "stone": "concord",
                "criteria": {
                    "kind": "before_target",
                    "value": 1,
                    "measure": "amount",
                    "daysEarly": 5,
                },
            }
        ],
    )
    assert client.post(f"{path}/start").status_code == 200
    now[0] = datetime(2026, 1, 3, 9, tzinfo=UTC)
    assert client.post(f"{path}/progress", json={}).status_code == 201
    assert client.get(f"{path}/achievements").json()["achievements"][0]["moments_earned"] == 100

    now[0] = datetime(2026, 1, 4, 9, tzinfo=UTC)
    assert client.post(f"{path}/pause").status_code == 200
    now[0] = datetime(2026, 1, 9, 9, tzinfo=UTC)
    assert client.post(f"{path}/resume").json()["status"] == "active"
    assert client.get(f"{path}/achievements").json()["achievements"][0]["moments_earned"] == 0
    assert len(client.get(f"{path}/progress").json()) == 1


def test_stride_daily_focus_and_period_comparison(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = lifecycle_api
    root = "/api/v1/stride/activity"
    params = {"timezone": "Asia/Kolkata", "day": "2026-01-03"}
    report = {
        "timezone": "Asia/Kolkata",
        "start_date": "2026-01-02",
        "end_date": "2026-01-03",
        "reference_date": "2026-01-03",
        "year": 2026,
    }
    assert client.get(f"{root}/today", params=params).json() == []
    assert client.get(f"{root}/insights", params=report).json()["current"]["totals"]["logs"] == 0
    path = create_journey(client, target_value=10)
    started = client.post(f"{path}/start").json()
    for stamp in (
        datetime(2026, 1, 1, 8, tzinfo=UTC),
        datetime(2026, 1, 1, 19, tzinfo=UTC),
        datetime(2026, 1, 3, 4, tzinfo=UTC),
        datetime(2026, 1, 3, 5, tzinfo=UTC),
    ):
        now[0] = stamp
        assert client.post(f"{path}/progress", json={}).status_code == 201
    focus = client.get(f"{root}/today", params=params).json()[0]
    assert focus["streak"]["current_streak"] == focus["streak"]["active_days"] == 3
    assert focus["streak"]["last_active_date"] == params["day"]
    assert focus["pace"]["days_elapsed"] == 3
    utc_view = client.get(f"{root}/today", params={**params, "timezone": "UTC"}).json()[0]
    assert utc_view["recent_days"][-3:] == [2, 0, 2]
    assert utc_view["streak"]["current_streak"] == 1
    assert utc_view["streak"]["active_days"] == 2
    assert focus["today_logs"] == focus["today_value"] == 2
    assert focus["recent_days"] == [0] * 11 + [1, 1, 2]
    assert focus["priority"] == "logged"
    assert focus["progress"]["percentage"] == 40
    result = client.get(f"{root}/insights", params=report)
    assert result.status_code == 200
    data = result.json()
    assert [(point["day"], point["active_days"], point["logs"]) for point in data["trend"]] == [
        ("2026-01-02", 1, 1),
        ("2026-01-03", 2, 3),
    ]
    assert [point["logs"] for point in data["previous_trend"]] == [0, 1]
    year = client.get(f"{root}/insights", params={**report, "start_date": "2025-01-04"}).json()
    assert len(year["trend"]) == len(year["previous_trend"]) <= 31
    assert year["trend"][-1]["logs"] == year["current"]["totals"]["logs"] == 4
    assert year["trend"][-1]["day"] == report["end_date"]
    assert year["trend"][-1]["moments"] == year["current"]["totals"]["moments"]
    assert data["current"]["totals"]["active_days"] == data["current"]["totals"]["longest_run"] == 2
    assert data["current"]["totals"]["logs"] == 3
    assert data["previous"]["start"] == "2025-12-31"
    assert data["previous"]["totals"]["logs"] == 1
    assert data["journeys"][0]["daily"] == {"2026-01-02": 1, "2026-01-03": 2}
    assert data["journeys"][0]["previous_value"] == 1
    assert data["months"][0]["totals"]["active_days"] == 3
    assert data["rhythm"][4][0] == data["rhythm"][5][1] == 1
    assert client.post(f"{path}/pause").status_code == 200
    assert client.get(f"{root}/today", params=params).json() == []
    assert (
        client.get(f"{root}/insights", params={**report, "active_only": True}).json()["journeys"]
        == []
    )
    assert (
        client.get(f"{root}/insights", params={**report, "journey_id": started["id"]}).json()[
            "journeys"
        ][0]["value"]
        == 3
    )
    for invalid in (
        {"start_date": "2026-02-01"},
        {"timezone": "bad/zone"},
        {"end_date": "2026-01-04"},
    ):
        assert client.get(f"{root}/insights", params={**report, **invalid}).status_code == 400
    assert client.get(f"{root}/insights", params={**report, "journey_id": 9999}).status_code == 404
    assert client.get(f"{root}/today", params={**params, "timezone": "bad/zone"}).status_code == 400


def test_focus_reorders_after_a_log_and_rewind_updates_both_windows(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = lifecycle_api
    root = "/api/v1/stride/activity"
    day = {"day": "2026-01-02", "timezone": "UTC"}
    window = {
        "start_date": day["day"],
        "end_date": day["day"],
        "reference_date": day["day"],
        "timezone": "UTC",
        "year": 2026,
    }
    path = create_journey(
        client,
        name="Two chapters",
        chapter_mode="individual",
        chapter_blueprint=None,
        chapter_names=["Before dawn", "After dark"],
        achievements=[
            {
                "title": "Turn the last page",
                "stone": "concord",
                "condition": "total_progress",
                "threshold": 2,
            },
            {
                "title": "Open the book",
                "stone": "concord",
                "condition": "total_progress",
                "threshold": 1,
            },
        ],
    )
    started = client.post(f"{path}/start").json()
    first, second = client.get(path + "/milestones").json()
    due = create_journey(client, name="Deadline", target_date="2026-01-02")
    assert client.post(due + "/start").status_code == 200
    result = client.post(path + "/progress", json={"milestone_id": first["id"]})
    assert result.status_code == 201
    now[0] = datetime(2026, 1, 2, 8, tzinfo=UTC)
    board = client.get(root + "/today", params=day).json()
    assert [item["priority"] for item in board] == ["due", "streak"]
    assert board[1]["closest_award"] == {
        "title": "Turn the last page",
        "stone": "concord",
        "value": 1,
        "target": 2,
    }
    assert board[1]["next_milestone"] == second["name"]
    assert board[1]["recent_days"][-2:] == [1, 0]
    event = client.post(due + "/progress", json={})
    assert event.status_code == 201
    board = client.get(root + "/today", params=day).json()
    assert [item["priority"] for item in board] == ["streak", "logged"]
    assert client.post(path + "/progress", json={"milestone_id": second["id"]}).status_code == 201
    assert len(client.get(root + "/today", params=day).json()) == 1
    report = client.get(root + "/insights", params=window).json()
    totals = report["current"]["totals"]
    assert totals["active_days"] == 1 and totals["journeys"] == 2
    assert totals["logs"] == 2
    assert report["previous"]["totals"]["logs"] == 1
    assert report["rhythm"][4][1] == 1
    assert len(report["trend"]) == 1
    assert client.delete(f"/api/v1/stride/progress/{event.json()['id']}").status_code == 204
    after = client.get(root + "/insights", params=window).json()
    assert after["current"]["totals"]["logs"] == after["trend"][-1]["logs"] == 1
    assert after["journeys"][0]["journey"]["id"] == started["id"]
    assert (
        after["current"]["totals"]["moments"]
        == client.get(
            root, params={"timezone": "UTC", "start_date": day["day"], "end_date": day["day"]}
        ).json()["moments"]
    )
    assert client.get(root + "/today", params=day).json()[0]["priority"] == "due"


def test_period_values_keep_each_journey_unit(
    lifecycle_api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = lifecycle_api
    root = "/api/v1/stride/activity"
    params = {"day": "2026-01-01", "timezone": "UTC"}
    path = create_journey(
        client,
        name="Swim",
        tracking_method="quantity",
        unit="km",
        chapter_blueprint=None,
        chapter_mode=None,
        target_value=20,
    )
    assert client.post(path + "/start").status_code == 200
    for value in [0.1, 0.2]:
        assert client.post(path + "/progress", json={"value": value}).status_code == 201
    assert client.get(root + "/today", params=params).json()[0]["today_value"] == 0.3
    params2 = {
        "start_date": params["day"],
        "end_date": params["day"],
        "reference_date": params["day"],
        "timezone": "UTC",
        "year": 2026,
    }
    data = client.get(root + "/insights", params=params2).json()
    assert data["journeys"][0]["value"] == data["journeys"][0]["best_value"] == 0.3
    assert data["current"]["totals"]["logs"] == 2
    assert data["rhythm"][3][1] == 1
    assert len(data["months"]) == 1
