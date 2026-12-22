"""Public contracts for configured criteria, their rewards, and explicit calendar refresh."""

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from momentum.api.app import create_app
from momentum.app.context import AppContext
from momentum.config import AppConfig
from momentum.stride.domain.achievement_evaluation import AchievementLog
from momentum.stride.domain.catalog_criteria import CatalogCriterion
from momentum.stride.domain.catalog_evaluation import (
    EvaluationHistory,
    EvaluationPlan,
    evaluate_catalog,
)


@pytest.fixture
def api(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[TestClient, AppContext, list[datetime]]]:
    now = [datetime(2024, 1, 1, 6)]
    config = AppConfig(tmp_path, tmp_path / "catalog.db", environment="test")

    def build(cfg: AppConfig) -> AppContext:
        return AppContext(
            cfg, stride_clock=lambda: now[0], moments_clock=lambda: now[0].replace(tzinfo=UTC)
        )

    monkeypatch.setattr("momentum.app.lifespan.AppContext", build)
    app = create_app(lambda: config)
    with TestClient(app) as client:
        yield client, app.state.context, now


def login(client: TestClient) -> None:
    credentials = {"username": "owner", "password": "correct horse battery"}
    assert (
        client.post("/api/v1/auth/signup", json={**credentials, "name": "Owner"}).status_code == 201
    )
    assert client.post("/api/v1/auth/login", json=credentials).status_code == 200


JOURNEYS = "/api/v1/stride/journeys"
MOMENTS = "/api/v1/moments"
DISTANCE = {
    "name": "Distance",
    "category": "health_fitness",
    "unit": "km",
    "tracking_method": "quantity",
    "target_value": 10,
    "start_date": "2024-01-01",
    "target_date": "2024-01-29",
}
LEGACY = {"title": "Absolute", "stone": "verdure", "condition": "total_progress", "threshold": 5}


def typed(rule: dict[str, object], name: str = "Goal") -> dict[str, object]:
    return {"title": name, "stone": "concord", "criteria": rule}


def create(client: TestClient, definitions: list[dict[str, object]], **overrides: object) -> str:
    response = client.post(JOURNEYS, json={**DISTANCE, **overrides, "achievements": definitions})
    assert response.status_code == 201, response.text
    journey = response.json()
    assert journey["status"] == "planned"
    url = f"{JOURNEYS}/{journey['id']}"
    assert client.post(f"{url}/start").status_code == 200
    return url


def test_authenticated_exact_contracts_and_cursor(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = api
    for url in (f"{MOMENTS}/balance", f"{MOMENTS}/history", f"{JOURNEYS}/1/achievements"):
        assert client.get(url).status_code == 401
    assert client.post(f"{JOURNEYS}/1/achievements/refresh").status_code == 401
    login(client)
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}
    assert client.get(f"{MOMENTS}/history").json() == {"items": [], "next_before_id": None}
    assert client.get(f"{JOURNEYS}/99/achievements").status_code == 404
    for query in ("limit=0", "limit=201", "before_id=0", "before_id=9223372036854775808"):
        assert client.get(f"{MOMENTS}/history?{query}").status_code == 422

    rule = {"kind": "progress", "measure": "percent", "value": 50}
    url = create(client, [LEGACY, typed(rule)])
    now[0] = datetime(2024, 1, 3, 12)
    event = client.post(f"{url}/progress", json={"value": 5, "occurred_at": "2024-01-02T09:00:00"})
    assert event.status_code == 201
    stamp = "2024-01-03T12:00:00Z"

    def posting(i: int) -> dict[str, object]:
        return {
            "id": i,
            "kind": "award",
            "source_context": "stride",
            "source_type": "journey_achievement",
            "source_id": str(i),
            "entitlement_key": f"journey:1:journey_achievement:{i}",
            "reason": "achievement",
            "policy_version": 1,
            "base_amount": 100,
            "boost_bps": 15000,
            "amount": 150,
            "effective_at": stamp,
            "recorded_at": stamp,
            "reverses_id": None,
        }

    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 300}
    assert client.get(f"{MOMENTS}/history?limit=1").json() == {
        "items": [posting(2)],
        "next_before_id": 2,
    }
    assert client.get(f"{MOMENTS}/history?limit=1&before_id=2").json() == {
        "items": [posting(1)],
        "next_before_id": None,
    }
    details = client.get(f"{url}/achievements").json()
    expected = []
    for i, draft in enumerate((LEGACY, typed(rule)), 1):
        expected.append(
            {
                "id": i,
                "key": f"custom:{i}",
                "title": draft["title"],
                "description": "",
                "stone": draft["stone"],
                "position": i - 1,
                "created_at": "2024-01-01T06:00:00",
                "criterion": (
                    {"version": 1, "kind": "total_progress", "threshold": 5}
                    if i == 1
                    else {"version": 2, "criteria": rule, "chapter_ids": []}
                ),
                "progress": {"value": 5, "target": 5},
                "completed_at": "2024-01-02T09:00:00",
                "completion_event_id": event.json()["id"],
                "moment_transaction_id": i,
                "moments_earned": 150,
            }
        )
    assert details == {
        "journey_id": 1,
        "boost": {
            "policy_version": 1,
            "boost_bps": 15000,
            "current_value": 5,
            "target_value": 10,
            "achievement_moments": 150,
        },
        "achievements": expected,
    }
    legacy = client.get("/api/v1/stride/achievements?journey=1").json()
    assert (
        set(legacy[0])
        == set(legacy[1])
        == {
            "key",
            "title",
            "description",
            "journey_id",
            "journey_name",
            "unlocked_at",
            "is_unlocked",
            "stone",
            "condition",
            "threshold",
        }
    )
    assert legacy[0]["threshold"] == 5 and legacy[1]["condition"] is None
    exported = json.loads(client.get("/api/v1/stride/export/json?journey=1").json()["content"])
    assert exported["version"] == 3
    absolute, catalog = exported["journeys"][0]["achievements"]
    assert absolute["condition"] == "total_progress" and absolute["threshold"] == 5
    assert "criteria" not in absolute
    assert catalog["criteria"] == rule and catalog["criterion_version"] == 2
    assert client.patch(url, json={"target_value": 20}).status_code == 200
    updated = client.get(f"{url}/achievements").json()["achievements"]
    assert updated[0]["criterion"] == expected[0]["criterion"]
    assert updated[0]["completion_event_id"] == expected[0]["completion_event_id"]
    assert updated[0]["moments_earned"] == 100
    assert updated[1]["progress"] == {"value": 5, "target": 10}
    assert updated[1]["moments_earned"] == 0 and updated[1]["completed_at"] is None
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 100}
    assert client.patch(url, json={"target_value": 5}).status_code == 200
    restored = client.get(f"{url}/achievements").json()["achievements"]
    assert [item["moments_earned"] for item in restored] == [200, 200]


def test_validation_rejects_mixed_shapes_unknown_keys_and_impossible_rules(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    login(client)
    invalid = [
        ({**LEGACY, "criteria": {"kind": "log_count", "count": 2}}, 422),
        (typed({"kind": "log_count", "count": True}), 422),
        (typed({"kind": "log_count", "count": "2"}), 422),
        (typed({"kind": "log_count", "count": 1, "days": 4}), 422),
        (typed({"kind": "log_count", "count": 1.5}), 422),
        (typed({"kind": "other"}), 422),
        (typed({"kind": "activity", "period": "hour", "pattern": "distinct", "count": 2}), 422),
        ({"title": "Missing", "stone": "concord", "threshold": 2}, 422),
        (typed({"kind": "progress", "measure": "percent", "value": 101}), 400),
        (
            typed({"kind": "activity", "period": "month", "pattern": "distinct", "count": 2**53}),
            400,
        ),
        (typed({"kind": "chapter", "chapter": 1}), 400),
        (typed({"kind": "weekly_rhythm", "activeDays": 8, "weeks": 1}), 400),
        (
            typed(
                {"kind": "comeback_activity", "activeDays": 3, "windowDays": 2, "inactiveDays": 1}
            ),
            400,
        ),
        (typed({"kind": "ahead_of_schedule", "percent": 40, "elapsedPercent": 40}), 400),
    ]
    for draft, status in invalid:
        response = client.post(JOURNEYS, json={**DISTANCE, "achievements": [LEGACY, draft]})
        assert response.status_code == status, (draft, response.text)
    oversized = typed({"kind": "period_total", "period": "month", "value": "OVERFLOW"})
    raw = json.dumps({**DISTANCE, "achievements": [oversized]}).replace('"OVERFLOW"', "1e999")
    response = client.post(JOURNEYS, content=raw, headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert response.json() == {"detail": "Criterion values must be finite numbers."}
    assert client.get(JOURNEYS).json() == []


def test_closed_weeks_only_advance_on_write_or_explicit_refresh(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, ctx, now = api
    login(client)
    url = create(client, [typed({"kind": "on_pace", "weeks": 2})])
    assert (
        client.post(
            f"{url}/progress", json={"value": 5, "occurred_at": "2024-01-01T07:00:00"}
        ).status_code
        == 201
    )
    now[0] = datetime(2024, 1, 15)
    before = ctx.connection.total_changes
    assert client.get(f"{url}/achievements").json()["achievements"][0]["progress"]["value"] == 0
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}
    assert client.get(f"{MOMENTS}/history").json()["items"] == []
    assert ctx.connection.total_changes == before
    for _ in range(2):
        assert client.post(f"{url}/achievements/refresh").status_code == 204
    assert (
        client.get(f"{url}/achievements").json()["achievements"][0]["completed_at"]
        == "2024-01-15T00:00:00"
    )
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 150}
    assert client.patch(url, json={"clear_target_date": True}).status_code == 200
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}


def test_snapshot_queries_do_not_grow_with_achievement_count(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, ctx, _ = api
    login(client)

    def measure(count: int) -> int:
        url = create(
            client,
            [typed({"kind": "log_count", "count": 1}, str(i)) for i in range(count)],
            name=f"Size {count}",
        )
        assert client.post(f"{url}/progress", json={"value": 1}).status_code == 201
        statements: list[str] = []
        ctx.connection.set_trace_callback(statements.append)
        try:
            response = client.get(f"{url}/achievements")
        finally:
            ctx.connection.set_trace_callback(None)
        assert response.status_code == 200
        items = response.json()["achievements"]
        assert [d["title"] for d in items] == [str(i) for i in range(count)]
        assert all(
            d["moment_transaction_id"] is not None and d["moments_earned"] == 100 for d in items
        )
        selects = [s.lower() for s in statements if s.strip().upper().startswith("SELECT")]
        assert sum("from moment_transactions" in s for s in selects) == 1
        assert sum("from journey_achievements" in s for s in selects) == 1
        return len(selects)

    assert measure(1) == measure(64)


def test_chapter_identity_order_and_effective_finish_survive_corrections(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = api
    login(client)
    # Allocate earlier milestone IDs so ordinals and stored identities visibly differ.
    chapter_options = {
        "tracking_method": "count",
        "unit": "parts",
        "target_value": 2,
        "chapter_mode": "individual",
        "chapter_names": ["Part", "Part"],
    }
    create(client, [], name="Earlier", **chapter_options)
    url = create(
        client,
        [
            typed({"kind": "chapter", "chapter": 2}),
            typed({"kind": "chapter_sequence", "firstChapter": 1, "lastChapter": 2}),
            typed({"kind": "finish_streak", "days": 2}),
            typed({"kind": "finish_active_days", "days": 2, "windowDays": 3}),
        ],
        **chapter_options,
    )
    first, last = [m["id"] for m in client.get(f"{url}/milestones").json()]
    assert (first, last) == (3, 4)
    before = client.get(f"{url}/achievements").json()["achievements"]
    assert [d["criterion"]["chapter_ids"] for d in before] == [[last], [first, last], [], []]
    now[0] = datetime(2024, 1, 20)
    assert (
        client.post(
            f"{url}/progress", json={"milestone_id": first, "occurred_at": "2024-01-04T10:00:00"}
        ).status_code
        == 201
    )
    completed = client.post(
        f"{url}/milestones/{last}/complete", json={"occurred_at": "2024-01-05T11:00:00.123456"}
    )
    assert completed.status_code == 200
    assert (
        client.get(f"{url}/milestones").json()[1]["completed_at"]
        == (completed.json()["occurred_at"])
    )

    def details() -> list[dict[str, object]]:
        return client.get(f"{url}/achievements").json()["achievements"]

    assert [d["completed_at"] for d in details()] == ["2024-01-05T11:00:00"] * 4
    for action in ("archive", "reopen"):
        assert client.post(f"{url}/{action}").status_code == 200
    after_restore = details()
    assert all(d["moments_earned"] == 200 for d in after_restore)
    assert (
        client.patch(
            f"/api/v1/stride/progress/{completed.json()['id']}",
            json={"occurred_at": "2024-01-02T10:00:00"},
        ).status_code
        == 200
    )
    corrected = details()
    assert [d["completed_at"] for d in corrected] == [
        "2024-01-02T10:00:00",
        None,
        None,
        "2024-01-04T10:00:00",
    ]
    assert [d["moments_earned"] for d in corrected] == [150, 0, 0, 200]
    chapters = client.get(f"{url}/milestones").json()
    assert chapters[1]["completed_at"] == "2024-01-02T10:00:00"
    # Removing a required chapter removes the automatic finish anchor.
    assert client.post(f"{url}/milestones/{last}/reopen").status_code == 204
    assert not any(d["completed_at"] for d in details())


def test_named_chapter_edits_preserve_recorded_positions_and_achievement_targets(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    login(client)
    url = create(
        client,
        [typed({"kind": "chapter", "chapter": 4})],
        tracking_method="count",
        unit="books",
        target_value=5,
        chapter_mode="individual",
        chapter_names=["First", "Recorded", "Optional", "Required", "Last"],
    )
    milestones = f"{url}/milestones"
    original = client.get(milestones).json()
    first, recorded, optional, required, last = [chapter["id"] for chapter in original]
    logged = client.post(f"{url}/progress", json={"milestone_id": recorded})
    assert logged.status_code == 201, logged.text
    chapters_with_progress = client.get(milestones).json()

    requests = [
        client.patch(f"{milestones}/{recorded}", json={"name": "Renamed"}),
        client.delete(f"{milestones}/{first}"),
        client.delete(f"{milestones}/{required}"),
        client.post(
            f"{milestones}/reorder",
            json={"ordered_ids": [recorded, first, optional, required, last]},
        ),
    ]
    for response in requests:
        assert response.status_code == 409, response.text
    assert client.get(milestones).json() == chapters_with_progress

    ordered = client.post(
        f"{milestones}/reorder", json={"ordered_ids": [first, recorded, required, last, optional]}
    )
    assert ordered.status_code == 204, ordered.text
    assert client.delete(f"{milestones}/{optional}").status_code == 204
    chapters = client.get(milestones).json()
    assert [chapter["id"] for chapter in chapters] == [first, recorded, required, last]
    assert [chapter["is_completed"] for chapter in chapters] == [False, True, False, False]
    assert client.get(url).json()["target_value"] == 4
    achievement = client.get(f"{url}/achievements").json()["achievements"][0]
    assert achievement["criterion"]["chapter_ids"] == [required]
    balance = client.get(f"{MOMENTS}/balance").json()
    preview = client.get(
        f"{url}/achievement-preview",
        params={"steps": 2, "current_chapter": first, "next_chapter": required},
    )
    assert preview.status_code == 200, preview.text
    assert preview.json() == [[], [achievement["id"]]]
    assert client.get(milestones).json() == chapters
    assert client.get(f"{url}/progress").json() == [logged.json()]
    assert client.get(f"{MOMENTS}/balance").json() == balance


def test_decimal_progress_agrees_with_achievement_and_journey_rewards(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    login(client)
    url = create(
        client,
        [typed({"kind": "progress", "measure": "percent", "value": 50})],
        target_value=1.6,
    )
    for value in (0.1, 0.7):
        assert client.post(f"{url}/progress", json={"value": value}).status_code == 201

    halfway = client.get(f"{url}/achievements").json()
    assert halfway["boost"]["current_value"] == 0.8
    assert halfway["boost"]["boost_bps"] == 15000
    assert halfway["achievements"][0]["moments_earned"] == 150

    assert client.patch(url, json={"target_value": 0.8}).status_code == 200
    assert client.get(url).json()["status"] == "completed"
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 2200}


@pytest.mark.parametrize("method", ["quantity", "count"])
def test_plan_target_cannot_exclude_existing_logs(
    api: tuple[TestClient, AppContext, list[datetime]], method: str
) -> None:
    client, context, _ = api
    login(client)
    count_options = (
        {"chapter_mode": "repeating", "chapter_blueprint": "Round"} if method == "count" else {}
    )
    url = create(
        client,
        [typed({"kind": "log_count", "count": 1})],
        tracking_method=method,
        target_value=4,
        **count_options,
    )
    events = [client.post(f"{url}/progress", json={"value": 1}) for _ in range(2)]
    assert [event.status_code for event in events] == [201, 201]
    before = context.moments_service.history()
    rejected = client.patch(url, json={"target_value": 1, "confirm_history_impact": True})
    assert rejected.status_code == 409
    assert client.get(url).json()["target_value"] == 4
    assert context.moments_service.history() == before

    assert client.patch(url, json={"target_value": 2}).status_code == 200
    assert client.get(f"{url}/achievements").json()["achievements"][0]["moments_earned"] == 150
    assert client.delete(f"/api/v1/stride/progress/{events[0].json()['id']}").status_code == 204
    assert client.patch(url, json={"target_value": 1}).status_code == 200
    assert client.get(f"{url}/achievements").json()["achievements"][0]["moments_earned"] == 200


def test_named_chapters_append_after_the_plan_and_reprice_existing_progress(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    login(client)
    url = create(
        client,
        [typed({"kind": "chapter", "chapter": 1})],
        tracking_method="count",
        target_value=1,
        chapter_mode="individual",
        chapter_names=["First"],
    )
    first = client.get(f"{url}/milestones").json()[0]["id"]
    assert client.post(f"{url}/progress", json={"milestone_id": first}).status_code == 201
    assert client.get(f"{url}/achievements").json()["achievements"][0]["moments_earned"] == 200
    assert client.patch(url, json={"chapter_titles": {str(first): "Changed"}}).status_code == 409
    assert client.patch(url, json={"target_value": 2}).status_code == 409
    assert client.post(f"{url}/milestones", json={"name": "Second"}).status_code == 201
    journey = client.get(url).json()
    assert journey["target_value"] == 2 and journey["status"] == "active"
    assert (
        client.post(f"{url}/milestones", json={"name": "Inserted", "position": 1}).status_code
        == 409
    )
    assert client.get(f"{url}/achievements").json()["achievements"][0]["moments_earned"] == 150
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 165}


def test_dashboard_reads_export_and_restart_preserve_reward_and_progress_snapshots(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, context, now = api
    login(client)
    task = client.post(
        "/api/v1/ledger/tasks", json={"name": "Read", "cutoff_message": "Read one page"}
    )
    assert task.status_code == 201
    url = create(client, [typed({"kind": "progress", "measure": "percent", "value": 50})])
    event = client.post(f"{url}/progress", json={"value": 6, "occurred_at": "2024-01-02T09:00:00"})
    assert event.status_code == 201
    assert client.patch(
        f"/api/v1/stride/progress/{event.json()['id']}", json={"value": 4}
    ).is_success

    before = context.moments_service.history()
    assert [posting.amount for posting in before] == [-150, 150]
    for route in ("/api/v1/dashboard", "/api/v1/stride/dashboard"):
        dashboard = client.get(route)
        assert dashboard.status_code == 200
        assert dashboard.json()["journeys"][0]["progress"]["current_value"] == 4
    assert client.get("/api/v1/dashboard").json()["ledger"]["task_stats"][0]["task"]["name"] == (
        "Read"
    )
    for route in (
        f"{url}/achievements",
        "/api/v1/stride/achievements",
        "/api/v1/stride/export/json",
        "/api/v1/stride/export/csv",
        f"{MOMENTS}/history",
    ):
        assert client.get(route).status_code == 200

    with AppContext(context.config) as restarted:
        details = restarted.stride_achievement_service.details(1)
        definition = details.achievements[0].definition
        journey = details.progress.journey

        assert isinstance(definition.criterion, CatalogCriterion)
        logs = [
            AchievementLog(event.id, event.occurred_at, event.value or 0)
            for event in restarted.stride_progress_service.get_history(journey.id)
        ]
        plan = EvaluationPlan(
            journey.start_date, journey.target_date, 10, False, None, now[0].date()
        )
        assert definition.progress == evaluate_catalog(
            definition.criterion, EvaluationHistory(logs), plan
        )
        assert definition.moment_transaction_id is None
        assert restarted.moments_service.history() == before
        assert restarted.moments_service.balance() == sum(posting.amount for posting in before)


def test_weekly_rhythm_records_weekly_days_and_overall_progress(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = api
    login(client)
    url = create(client, [typed({"kind": "weekly_rhythm", "activeDays": 2, "weeks": 2})])

    def progress() -> dict[str, object]:
        return client.get(f"{url}/achievements").json()["achievements"][0]["progress"]

    def expected(weeks: int, monday: str, days: int) -> dict[str, object]:
        return {
            "value": weeks,
            "target": 2,
            "weekly_activity": {"week_start": monday, "value": days, "target": 2},
        }

    assert progress() == expected(0, "2024-01-01", 0)
    now[0] = datetime(2024, 1, 3, 12)
    for stamp in ("2024-01-01T09:00:00", "2024-01-01T10:00:00", "2024-01-02T09:00:00"):
        assert client.post(f"{url}/progress", json={"value": 1, "occurred_at": stamp}).is_success
    assert progress() == expected(1, "2024-01-01", 2)

    now[0] = datetime(2024, 1, 8, 12)
    assert progress() == expected(1, "2024-01-01", 2)
    assert client.post(f"{url}/achievements/refresh").status_code == 204
    assert progress() == expected(1, "2024-01-08", 0)
    event = client.post(f"{url}/progress", json={"value": 1})
    assert event.status_code == 201
    assert progress() == expected(1, "2024-01-08", 1)
    assert client.delete(f"/api/v1/stride/progress/{event.json()['id']}").status_code == 204
    assert progress() == expected(1, "2024-01-08", 0)
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}


def test_finish_activity_requires_the_goal_and_uses_the_qualifying_log(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, now = api
    login(client)
    url = create(client, [typed({"kind": "finish_active_days", "days": 1, "windowDays": 3})])
    assert (
        client.post(
            f"{url}/progress", json={"value": 1, "occurred_at": "2024-01-03T09:00:00"}
        ).status_code
        == 201
    )
    assert client.get(f"{url}/achievements").json()["achievements"][0]["completed_at"] is None
    now[0] = datetime(2024, 1, 5, 18)
    assert client.post(f"{url}/complete").status_code == 404
    assert client.get(url).json()["status"] == "active"
    final = client.post(f"{url}/progress", json={"value": 9, "occurred_at": "2024-01-04T10:00:00"})
    assert final.status_code == 201
    assert (
        client.get(f"{url}/achievements").json()["achievements"][0]["completed_at"]
        == "2024-01-04T10:00:00"
    )
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 2200}
    assert client.post(f"{url}/reopen").status_code == 409
    assert client.delete(f"/api/v1/stride/progress/{final.json()['id']}").status_code == 204
    assert client.get(url).json()["status"] == "active"
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}


def test_openapi_lists_all_picker_kinds(api: tuple[TestClient, AppContext, list[datetime]]) -> None:
    client, _, _ = api
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    discriminator = schemas["CatalogAchievementCreateRequest"]["properties"]["criteria"][
        "discriminator"
    ]
    assert discriminator["propertyName"] == "kind"
    assert set(discriminator["mapping"]) == {
        "progress",
        "single_log",
        "activity",
        "log_count",
        "since_start",
        "before_target",
        "ahead_of_schedule",
        "on_pace",
        "finish_active_days",
        "finish_streak",
        "weekly_rhythm",
        "anniversary",
        "personal_best",
        "period_total",
        "comeback",
        "comeback_streak",
        "comeback_activity",
        "chapter",
        "chapter_sequence",
    }


def test_stride_read_models_use_current_evidence(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    activity_url = "/api/v1/stride/activity"
    assert client.get(activity_url).status_code == 401
    login(client)
    url = create(
        client,
        [typed({"kind": "progress", "measure": "amount", "value": 1})],
        quick_add_values=[1],
    )
    create(client, [], name="Built-in trophies")
    details = client.get(f"{url}/achievements").json()
    achievement_id = details["achievements"][0]["id"]
    preview = client.get(f"{url}/achievement-preview", params={"steps": 2})
    assert preview.status_code == 200, preview.text
    assert preview.json() == [[achievement_id], []]
    assert client.get(f"{url}/checkpoints").json() == []
    assert client.get(f"{MOMENTS}/balance").json() == {"balance": 0}

    for stamp in ("2024-01-01T00:15:00", "2023-12-31T23:00:00Z"):
        response = client.post(f"{url}/progress", json={"value": 1, "occurred_at": stamp})
        assert response.status_code == 201, response.text
    checkpoints = client.get(f"{url}/checkpoints").json()
    earlier, later = [event["id"] for event in checkpoints]
    assert earlier > later
    assert client.get(f"{url}/activity-years").json() == [2024, 2023]

    params = {
        "start_date": "2024-01-01",
        "end_date": "2024-01-01",
        "timezone": "Asia/Kolkata",
        "limit": 1,
    }
    page = client.get(activity_url, params=params)
    assert page.status_code == 200, page.text
    assert page.json()["count"] == 2
    assert page.json()["next_offset"] == 1
    assert page.json()["achievements"] == 1
    assert page.json()["entries"][0]["day"] == "2024-01-01"
    second_page = client.get(activity_url, params={**params, "offset": 1}).json()
    assert second_page["next_offset"] is None
    assert second_page["entries"][0]["event"]["id"] != page.json()["entries"][0]["event"]["id"]
    assert client.get(activity_url, params={**params, "timezone": "../invalid"}).status_code == 400

    collection = client.get("/api/v1/stride/achievements/collection").json()
    earned = next(trophy for trophy in collection if trophy["detail"] is not None)
    assert earned["detail"]["moments_earned"] > 0
    assert earned["earned_at"] == earned["detail"]["completed_at"]
    assert any(
        trophy["detail"] is None and not trophy["award"]["is_unlocked"] for trophy in collection
    )
    assert client.get(f"{url}/moments-total").json() == page.json()["moments"]

    rewind = f"{url}/progress/{earlier}/rewind"
    assert client.get(rewind).json() == [later, earlier]
    assert client.post(rewind, json={"event_ids": [earlier]}).status_code == 409
    assert len(client.get(f"{url}/checkpoints").json()) == 2
    assert client.post(rewind, json={"event_ids": [later, earlier]}).status_code == 204
    assert client.get(f"{url}/moments-total").json() == 0
    assert client.get(activity_url, params=params).json()["count"] == 0


def test_activity_calendar_uses_local_years_and_falls_back_to_the_latest_activity(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    calendar = "/api/v1/stride/activity/calendar"
    kolkata = {"timezone": "Asia/Kolkata", "reference_year": 2025}
    assert client.get(calendar, params=kolkata).status_code == 401
    login(client)
    assert client.get(calendar, params=kolkata).json() == {"year": 2025, "years": [], "entries": []}

    url = create(client, [])
    earlier = client.post(
        f"{url}/progress", json={"value": 1, "occurred_at": "2023-12-30T12:00:00Z"}
    )
    crossing = client.post(
        f"{url}/progress", json={"value": 1, "occurred_at": "2023-12-31T23:00:00Z"}
    )
    assert earlier.status_code == 201, earlier.text
    assert crossing.status_code == 201, crossing.text
    earlier_id, crossing_id = earlier.json()["id"], crossing.json()["id"]

    response = client.get(calendar, params=kolkata)
    assert response.status_code == 200, response.text
    latest = response.json()
    assert latest["year"] == 2024
    assert latest["years"] == [2024, 2023]
    assert [(entry["day"], entry["event"]["id"]) for entry in latest["entries"]] == [
        ("2024-01-01", crossing_id)
    ]
    previous = client.get(calendar, params={**kolkata, "year": 2023}).json()
    assert previous["year"] == 2023
    assert [(entry["day"], entry["event"]["id"]) for entry in previous["entries"]] == [
        ("2023-12-30", earlier_id)
    ]
    assert client.get(calendar, params={**kolkata, "year": 2022}).json() == latest

    utc = client.get(calendar, params={**kolkata, "timezone": "UTC"}).json()
    assert utc["years"] == [2023]
    assert utc["year"] == 2023
    assert [(entry["day"], entry["event"]["id"]) for entry in utc["entries"]] == [
        ("2023-12-31", crossing_id),
        ("2023-12-30", earlier_id),
    ]


def test_review_achievement_draft_validates_without_creating_journey(
    api: tuple[TestClient, AppContext, list[datetime]],
) -> None:
    client, _, _ = api
    login(client)
    review = f"{JOURNEYS}/review-achievements"
    assert (
        client.post(
            review,
            json={
                **DISTANCE,
                "achievements": [typed({"kind": "progress", "measure": "percent", "value": 120})],
            },
        ).status_code
        == 400
    )
    assert (
        client.post(
            review,
            json={
                **DISTANCE,
                "achievements": [typed({"kind": "progress", "measure": "percent", "value": 50})],
            },
        ).status_code
        == 204
    )
    assert client.get(JOURNEYS).json() == []
