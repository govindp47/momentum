"""Developer inspection coverage using the real app and temporary SQLite databases."""

from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from sqlite3 import OperationalError, connect

import pytest
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from momentum.api.app import create_app
from momentum.config import AppConfig
from momentum.storage.database import Database

PREFIX = "/api/v1/developer"
RECORDS = f"{PREFIX}/database/records"


@pytest.fixture
def inspection_app(tmp_path: Path) -> tuple[FastAPI, Path]:
    path = tmp_path / "inspector #test.db"
    return (
        create_app(
            config_factory=lambda: AppConfig(
                data_dir=tmp_path,
                db_path=path,
                developer_usernames=("owner",),
            )
        ),
        path,
    )


def _sign_in(client: TestClient, username: str = "owner") -> None:
    credentials = {"username": username, "password": "isolated test credentials"}
    assert (
        client.post("/api/v1/auth/signup", json={"name": "Test", **credentials}).status_code == 201
    )
    assert client.post("/api/v1/auth/login", json=credentials).status_code == 200


def _set_developer_mode(client: TestClient, enabled: bool) -> None:
    assert client.post("/api/v1/auth/developer-mode", json={"enabled": enabled}).status_code == 200


@pytest.fixture
def developer(inspection_app: tuple[FastAPI, Path]) -> Iterator[TestClient]:
    app, _ = inspection_app
    with TestClient(app) as client:
        _sign_in(client)
        _set_developer_mode(client, True)
        yield client


@pytest.mark.parametrize(
    "path",
    [f"{PREFIX}/apis", f"{PREFIX}/database", f"{RECORDS}?table=auth_users"],
)
def test_inspection_requires_active_developer_mode(
    inspection_app: tuple[FastAPI, Path], path: str
) -> None:
    app, _ = inspection_app
    with TestClient(app) as client:
        assert client.get(path).status_code == 401
        _sign_in(client)
        assert client.get(path).status_code == 403
        _set_developer_mode(client, True)
        response = client.get(path)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        _set_developer_mode(client, False)
        assert client.get(path).status_code == 403


def test_inspection_rejects_owner_outside_developer_allowlist(
    inspection_app: tuple[FastAPI, Path],
) -> None:
    app, _ = inspection_app
    with TestClient(app) as client:
        _sign_in(client, "other-owner")
        result = client.get(RECORDS, params={"table": "auth_users"})
        assert result.status_code == 403
        assert result.json() == {"detail": "Developer authorization is required."}


def test_api_inventory_includes_all_openapi_operations_and_new_routes(
    inspection_app: tuple[FastAPI, Path], developer: TestClient
) -> None:
    app, _ = inspection_app
    response = developer.get(f"{PREFIX}/apis")
    assert response.status_code == 200
    catalog = response.json()
    operations = {(op["path"], op["method"]): op for op in catalog["operations"]}
    assert set(catalog) == {"title", "version", "openapi_version", "operations"}
    expected = {
        (path, method.upper()) for path, entry in app.openapi()["paths"].items() for method in entry
    }
    assert expected <= operations.keys()
    assert operations[("/api/v1/ledger/tasks", "GET")]["access"] == "session"
    assert operations[(f"{PREFIX}/database", "GET")]["access"] == "developer"
    assert operations[("/docs", "GET")]["documented"] is False

    extra = APIRouter(prefix="/future", tags=["Future"])

    @extra.post("/collection/{item_id}", status_code=201)
    def register_item(item_id: int, replacement: bool = False) -> dict[str, int]:
        """Register an additional item."""
        return {"id": item_id}

    @extra.get("/internal", include_in_schema=False)
    def internal() -> None:
        return None

    app.include_router(extra, prefix="/api/v2")
    refreshed = developer.get(f"{PREFIX}/apis").json()["operations"]
    new = next(op for op in refreshed if op["path"] == "/api/v2/future/collection/{item_id}")
    assert new["method"] == "POST"
    assert new["tags"] == ["Future"]
    assert new["description"] == "Register an additional item."
    assert {(p["name"], p["in"], p["required"]) for p in new["parameters"]} == {
        ("item_id", "path", True),
        ("replacement", "query", False),
    }
    assert new["responses"]["201"]["description"] == "Successful Response"
    hidden = next(op for op in refreshed if op["path"] == "/api/v2/future/internal")
    assert not hidden["documented"]


def test_database_discovers_live_schema_relationships_indexes_and_rows(
    inspection_app: tuple[FastAPI, Path], developer: TestClient
) -> None:
    _, path = inspection_app
    before = developer.get(f"{PREFIX}/database").json()
    assert "new child" not in {table["name"] for table in before["tables"]}
    with closing(connect(path)) as writer, writer:
        writer.executescript(
            """
            CREATE TABLE parent (area TEXT, slot INTEGER, PRIMARY KEY (area, slot)) WITHOUT ROWID;
            CREATE TABLE "new child" (
                "id""?" INTEGER PRIMARY KEY,
                a TEXT,
                b INTEGER,
                payload BLOB,
                note TEXT,
                combined TEXT GENERATED ALWAYS AS (a || b),
                FOREIGN KEY (a, b) REFERENCES parent ON DELETE CASCADE ON UPDATE RESTRICT
            );
            CREATE UNIQUE INDEX future_idx ON "new child"(lower(note)) WHERE note IS NOT NULL;
            CREATE VIEW out_of_scope AS SELECT * FROM parent;
            CREATE TABLE aliases (Code TEXT UNIQUE, description TEXT);
            CREATE TABLE references_alias (code TEXT REFERENCES ALIASES(cOdE));
            CREATE TABLE no_keys (value TEXT);
            INSERT INTO parent VALUES ('A', 7);
            INSERT INTO "new child" ("id""?", a, b, payload, note)
                VALUES (9007199254740993, 'A', 7, x'00ff', NULL), (1, 'A', 7, NULL, 'First');
            """
        )

    catalog = developer.get(f"{PREFIX}/database").json()
    tables = {item["name"]: item for item in catalog["tables"]}
    assert {"tasks", "journeys", "schema_migrations", "parent", "new child"} <= tables.keys()
    assert "out_of_scope" not in tables
    assert tables["parent"]["without_rowid"]
    assert tables["new child"]["column_count"] == 6
    assert set(catalog) == {"tables", "foreign_keys", "key_columns"}
    columns = catalog["key_columns"]
    assert set(columns) == set(tables)
    assert columns["parent"] == [
        {"name": "area", "declared_type": "TEXT", "primary_key_position": 1},
        {"name": "slot", "declared_type": "INTEGER", "primary_key_position": 2},
    ]
    assert columns["new child"] == [
        {"name": 'id"?', "declared_type": "INTEGER", "primary_key_position": 1},
        {"name": "a", "declared_type": "TEXT", "primary_key_position": 0},
        {"name": "b", "declared_type": "INTEGER", "primary_key_position": 0},
    ]
    assert columns["aliases"] == [
        {"name": "Code", "declared_type": "TEXT", "primary_key_position": 0}
    ]
    assert columns["no_keys"] == []
    keys = [key for key in catalog["foreign_keys"] if key["source_table"] == "new child"]
    assert keys == [
        {
            "id": 0,
            "source_table": "new child",
            "target_table": "parent",
            "columns": [
                {"source_column": "a", "target_column": "area"},
                {"source_column": "b", "target_column": "slot"},
            ],
            "on_update": "RESTRICT",
            "on_delete": "CASCADE",
        }
    ]

    response = developer.get(RECORDS, params={"table": "new child", "limit": 1, "offset": 1})
    assert response.status_code == 200
    page = response.json()
    assert (page["total"], page["limit"], page["offset"]) == (2, 1, 1)
    assert [col["name"] for col in page["columns"]] == [
        'id"?',
        "a",
        "b",
        "payload",
        "note",
        "combined",
    ]
    assert page["columns"][0]["primary_key_position"] == 1
    assert page["columns"][-1]["visibility"] == 2
    assert page["indexes"] == [
        {
            "name": "future_idx",
            "unique": True,
            "partial": True,
            "origin": "c",
            "columns": [None],
        }
    ]
    assert page["rows"] == [
        [
            {"kind": "integer", "value": "9007199254740993"},
            {"kind": "text", "value": "A"},
            {"kind": "integer", "value": "7"},
            {"kind": "blob", "value": "AP8="},
            {"kind": "null", "value": None},
            {"kind": "text", "value": "A7"},
        ]
    ]

    with closing(connect(path)) as writer, writer:
        writer.execute('UPDATE "new child" SET note = ? WHERE "id""?" = ?', ("Changed", 1))
    refreshed = developer.get(RECORDS, params={"table": "new child"}).json()
    assert refreshed["rows"][0][4] == {"kind": "text", "value": "Changed"}
    past_end = developer.get(RECORDS, params={"table": "new child", "offset": 20}).json()
    assert past_end["rows"] == []
    assert past_end["total"] == 2


def test_database_protects_credentials_and_validates_input(
    inspection_app: tuple[FastAPI, Path], developer: TestClient
) -> None:
    _, path = inspection_app
    with closing(connect(path)) as writer, writer:
        writer.execute("ALTER TABLE auth_users ADD COLUMN extra TEXT DEFAULT 'credential default'")
        writer.execute("CREATE TABLE future_credentials (api_key TEXT DEFAULT 'sensitive')")
        writer.execute("INSERT INTO future_credentials DEFAULT VALUES")

    for table, columns in (
        ("auth_users", ["password_hash", "extra"]),
        ("auth_sessions", ["session_token_hash"]),
        ("future_credentials", ["api_key"]),
    ):
        page = developer.get(RECORDS, params={"table": table}).json()
        for name in columns:
            index = next(i for i, col in enumerate(page["columns"]) if col["name"] == name)
            assert page["columns"][index]["protected"]
            assert page["columns"][index]["default_sql"] is None
            assert page["rows"][0][index] == {"kind": "protected", "value": None}

    unknown = developer.get(RECORDS, params={"table": "missing"})
    assert unknown.status_code == 404
    assert unknown.json() == {"detail": "Table not found."}
    assert developer.get(RECORDS, params={"table": "tasks", "limit": 51}).status_code == 422
    assert developer.get(RECORDS, params={"table": "tasks", "offset": -1}).status_code == 422
    assert developer.get(RECORDS).status_code == 422
    empty = developer.get(RECORDS, params={"table": "tasks"}).json()
    assert empty["rows"] == []
    assert empty["total"] == 0
    assert developer.post(RECORDS, json={"table": "tasks"}).status_code == 405


def test_storage_snapshot_rejects_writes_and_keeps_a_consistent_view(tmp_path: Path) -> None:
    path = tmp_path / "read only.db"
    with Database(path) as database:
        database.conn.execute("CREATE TABLE sample (id INTEGER)").close()
        with database.read_snapshot() as snapshot:
            assert snapshot.execute("SELECT COUNT(*) FROM sample").fetchone()[0] == 0
            database.conn.execute("INSERT INTO sample VALUES (1)").close()
            assert snapshot.execute("SELECT COUNT(*) FROM sample").fetchone()[0] == 0
        with database.read_snapshot() as snapshot:
            assert snapshot.execute("SELECT COUNT(*) FROM sample").fetchone()[0] == 1
            with pytest.raises(OperationalError, match="readonly"):
                snapshot.execute("INSERT INTO sample VALUES (2)")
