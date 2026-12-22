"""API coverage for the configurable Stride journey creation contract."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from momentum.api.app import create_app
from momentum.config import AppConfig


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    app = create_app(
        config_factory=lambda: AppConfig(
            data_dir=tmp_path,
            db_path=tmp_path / "stride-creation.db",
            environment="test",
        )
    )
    with TestClient(app) as test_client:
        signup = test_client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Momentum Owner",
                "username": "owner",
                "password": "correct horse battery",
            },
        )
        assert signup.status_code == 201
        login = test_client.post(
            "/api/v1/auth/login",
            json={"username": "owner", "password": "correct horse battery"},
        )
        assert login.status_code == 200
        yield test_client


def test_journey_editor_updates_plan_and_confirms_changes_to_recorded_progress(
    client: TestClient,
) -> None:
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Walk the ridgeline",
            "category": "health_fitness",
            "tracking_method": "quantity",
            "target_value": 20,
            "unit": "km",
            "start_date": "2025-01-01",
            "quick_add_values": [2],
        },
    )
    assert created.status_code == 201
    path = f"/api/v1/stride/journeys/{created.json()['id']}"
    started = client.post(f"{path}/start").json()
    assert started["status"] == "active"
    assert client.post(f"{path}/progress", json={"value": 3}).status_code == 201

    plan = client.patch(
        path,
        json={
            "name": "Walk the north ridge",
            "category": "travel_adventure",
            "quick_add_values": [4, 6],
            "confirm_history_impact": False,
        },
    )
    assert plan.status_code == 200
    assert plan.json()["name"] == "Walk the north ridge"
    assert plan.json()["category"] == "travel_adventure"
    assert plan.json()["quick_add_values"] == [4, 6]

    changed_goal = {
        "target_value": 40,
        "target_date": "2099-01-01",
    }
    blocked = client.patch(path, json={**changed_goal, "confirm_history_impact": False})
    assert blocked.status_code == 409
    assert client.get(path).json()["target_value"] == 20

    approved = client.patch(path, json={**changed_goal, "confirm_history_impact": True})
    assert approved.status_code == 200
    assert approved.json()["target_value"] == 40
    assert approved.json()["start_date"] == started["start_date"]
    assert approved.json()["target_date"] == "2099-01-01"
    assert client.get(f"{path}/progress").json()[0]["value"] == 3


def test_checkpoint_edit_and_rewind_keep_earlier_chapters_and_reconcile_achievements(
    client: TestClient,
) -> None:
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Read the winter trilogy",
            "category": "learning_skills",
            "tracking_method": "count",
            "target_value": 3,
            "unit": "books",
            "chapter_mode": "individual",
            "chapter_names": ["First book", "Second book", "Third book"],
            "achievements": [
                {
                    "title": "Trilogy finished",
                    "stone": "verdure",
                    "condition": "total_progress",
                    "threshold": 3,
                }
            ],
        },
    )
    assert created.status_code == 201
    journey_id = created.json()["id"]
    path = f"/api/v1/stride/journeys/{journey_id}"
    assert client.post(f"{path}/start").status_code == 200
    chapters = client.get(f"{path}/milestones").json()
    events = []
    for chapter, occurred_at in zip(
        chapters,
        ("2025-02-01T15:00:00+05:30", "2025-02-01T09:30:00Z", "2025-02-01T10:30:00Z"),
        strict=True,
    ):
        logged = client.post(
            f"{path}/progress", json={"milestone_id": chapter["id"], "occurred_at": occurred_at}
        )
        assert logged.status_code == 201
        events.append(logged.json())
    first, second, third = events
    badges_path = f"/api/v1/stride/achievements?journey={journey_id}&include_locked=true"
    assert client.get(badges_path).json()[0]["is_unlocked"] is True

    checkpoint = f"{path}/progress/{second['id']}"
    edited = client.patch(
        checkpoint, json={"note": "Finished the second book", "occurred_at": "2025-02-01T09:35:00Z"}
    )
    assert edited.status_code == 200
    assert edited.json()["note"] == "Finished the second book"
    assert client.get(f"{path}/milestones").json()[1]["completed_at"] == "2025-02-01T09:35:00Z"
    assert client.patch(checkpoint, json={"value": 2}).status_code == 400

    rename = {"chapter_titles": {str(chapters[0]["id"]): "The opening chapter"}}
    assert client.patch(path, json={**rename, "confirm_history_impact": False}).status_code == 409
    assert client.patch(path, json={**rename, "confirm_history_impact": True}).status_code == 409

    assert (
        client.post(f"{checkpoint}/rewind", json={"event_ids": [second["id"]]}).status_code == 409
    )
    assert len(client.get(f"{path}/progress").json()) == 3
    approved = client.post(f"{checkpoint}/rewind", json={"event_ids": [third["id"], second["id"]]})
    assert approved.status_code == 204
    assert [row["id"] for row in client.get(f"{path}/progress").json()] == [first["id"]]
    chapters = client.get(f"{path}/milestones").json()
    assert chapters[0]["name"] == "First book"
    assert [row["is_completed"] for row in chapters] == [True, False, False]
    assert client.get(path).json()["status"] == "active"
    assert client.get(badges_path).json()[0]["is_unlocked"] is False
    assert client.get(f"{path}/achievements").json()["achievements"][0]["moments_earned"] == 0
    rename_pending = {"chapter_titles": {str(chapters[1]["id"]): "The next chapter"}}
    assert client.patch(path, json=rename_pending).status_code == 200
    assert client.get(f"{path}/milestones").json()[1]["name"] == "The next chapter"


def test_legacy_journey_can_show_unearned_trophies_without_changing_the_global_list(
    client: TestClient,
) -> None:
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Walk the bluffs",
            "category": "health_fitness",
            "tracking_method": "quantity",
            "target_value": 20,
            "unit": "km",
        },
    )
    journey_id = created.json()["id"]
    assert client.get(f"/api/v1/stride/achievements?journey={journey_id}").json() == []
    trail = client.get(f"/api/v1/stride/achievements?journey={journey_id}&include_locked=true")
    assert trail.status_code == 200
    assert any(trophy["title"] == "First Step" for trophy in trail.json())
    assert all(
        not trophy["is_unlocked"] and trophy["journey_id"] == journey_id for trophy in trail.json()
    )
    global_list = client.get("/api/v1/stride/achievements?include_locked=true").json()
    assert all(trophy["journey_id"] != journey_id for trophy in global_list)


def test_quantity_journey_persists_quick_adds_and_custom_achievement(
    client: TestClient,
) -> None:
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Run the coast",
            "description": "Build endurance outdoors.",
            "category": "health_fitness",
            "tracking_method": "quantity",
            "target_value": 1000,
            "unit": "km",
            "quick_add_values": [2, 3, 5],
            "achievements": [
                {
                    "title": "First five",
                    "description": "The first meaningful distance.",
                    "condition": "total_progress",
                    "threshold": 5,
                    "stone": "verdure",
                }
            ],
        },
    )

    assert created.status_code == 201
    body = created.json()
    assert body["category"] == "health_fitness"
    assert body["quick_add_values"] == [2.0, 3.0, 5.0]
    assert body["chapter_mode"] is None
    journey_id = body["id"]

    locked = client.get(f"/api/v1/stride/achievements?journey={journey_id}")
    assert locked.status_code == 200
    assert locked.json() == [
        {
            "key": "custom:1",
            "title": "First five",
            "description": "The first meaningful distance.",
            "journey_id": journey_id,
            "journey_name": "Run the coast",
            "unlocked_at": None,
            "is_unlocked": False,
            "stone": "verdure",
            "condition": "total_progress",
            "threshold": 5.0,
        }
    ]

    assert client.post(f"/api/v1/stride/journeys/{journey_id}/start").status_code == 200
    progress = client.post(
        f"/api/v1/stride/journeys/{journey_id}/progress",
        json={"value": 5},
    )
    assert progress.status_code == 201

    unlocked = client.get(f"/api/v1/stride/achievements?journey={journey_id}")
    assert unlocked.status_code == 200
    assert unlocked.json()[0]["is_unlocked"] is True
    assert unlocked.json()[0]["unlocked_at"] is not None


def test_individual_count_chapters_are_completed_through_progress_logging(
    client: TestClient,
) -> None:
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Read the trilogy",
            "category": "learning_skills",
            "tracking_method": "count",
            "target_value": 3,
            "unit": "books",
            "chapter_mode": "individual",
            "chapter_names": ["Book one", "Book two", "Book three"],
        },
    )
    assert created.status_code == 201
    journey_id = created.json()["id"]

    assert client.post(f"/api/v1/stride/journeys/{journey_id}/start").status_code == 200
    milestones = client.get(f"/api/v1/stride/journeys/{journey_id}/milestones")
    assert milestones.status_code == 200
    assert [item["name"] for item in milestones.json()] == [
        "Book one",
        "Book two",
        "Book three",
    ]

    missing_chapter = client.post(
        f"/api/v1/stride/journeys/{journey_id}/progress",
        json={"value": 1},
    )
    assert missing_chapter.status_code == 400

    logged = client.post(
        f"/api/v1/stride/journeys/{journey_id}/progress",
        json={"value": 1, "milestone_id": milestones.json()[0]["id"]},
    )
    assert logged.status_code == 201
    assert logged.json()["milestone_id"] == milestones.json()[0]["id"]

    stats = client.get(f"/api/v1/stride/journeys/{journey_id}/stats")
    assert stats.status_code == 200
    assert stats.json()["progress"]["current_value"] == 1.0
    assert stats.json()["progress"]["milestones_completed"] == 1
    assert stats.json()["progress"]["milestones_total"] == 3


def test_quantity_journey_can_save_more_than_twenty_achievements(client: TestClient) -> None:
    titles = [f"Distance milestone {index}" for index in range(1, 22)]
    created = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Run the coast",
            "category": "health_fitness",
            "tracking_method": "quantity",
            "target_value": 100,
            "unit": "km",
            "achievements": [
                {
                    "title": title,
                    "condition": "total_progress",
                    "threshold": index,
                    "stone": "tidemark",
                }
                for index, title in enumerate(titles, start=1)
            ],
        },
    )

    assert created.status_code == 201
    journey_id = created.json()["id"]
    saved = client.get(f"/api/v1/stride/achievements?journey={journey_id}")

    assert saved.status_code == 200
    assert [achievement["title"] for achievement in saved.json()] == titles


def test_count_journey_requires_exactly_one_name_per_individual_chapter(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Read the trilogy",
            "category": "learning_skills",
            "tracking_method": "count",
            "target_value": 3,
            "unit": "books",
            "chapter_mode": "individual",
            "chapter_names": ["Book one", "Book two"],
        },
    )

    assert response.status_code == 422


def test_count_journey_rejects_an_unreachable_multi_count_single_log_achievement(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/v1/stride/journeys",
        json={
            "name": "Attend ten events",
            "category": "community_contribution",
            "tracking_method": "count",
            "target_value": 10,
            "unit": "events",
            "chapter_mode": "repeating",
            "chapter_blueprint": "Event attended",
            "achievements": [
                {
                    "title": "Impossible burst",
                    "condition": "single_log",
                    "threshold": 2,
                    "stone": "crucible",
                }
            ],
        },
    )

    assert response.status_code == 400
    assert "cannot exceed one count" in response.json()["detail"]
