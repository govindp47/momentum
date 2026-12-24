"""Discover SQLite objects and read their data using a caller-owned snapshot."""

from __future__ import annotations

import re
import sqlite3
from base64 import b64encode
from itertools import groupby

from momentum.developer.models import (
    Cell,
    Column,
    ForeignKey,
    KeyMapping,
    Table,
    TableIndex,
)

_CREDENTIAL_NAME = re.compile(
    r"password|passphrase|token|secret|credential|private_?key|api_?key|authorization|cookie",
    re.IGNORECASE,
)
_AUTH_VISIBLE_COLUMNS = {
    "auth_users": frozenset({"id", "name", "username", "created_at", "updated_at"}),
    "auth_sessions": frozenset(
        {
            "id",
            "user_id",
            "created_at",
            "last_seen_at",
            "expires_at",
            "revoked_at",
            "developer_mode",
        }
    ),
}


def _protected(table: str, column: str) -> bool:
    visible = _AUTH_VISIBLE_COLUMNS.get(table.lower())
    if visible is not None:
        return column.lower() not in visible
    return _CREDENTIAL_NAME.search(column) is not None


def _identifier(name: str) -> str:
    """Quote a verified SQLite catalog identifier, including embedded quotes."""
    return '"' + name.replace('"', '""') + '"'


def _cell(value: object, *, protected: bool) -> Cell:
    if protected:
        return Cell("protected", None)
    if value is None:
        return Cell("null", None)
    if isinstance(value, bytes):
        return Cell("blob", b64encode(value).decode("ascii"))
    if isinstance(value, int):
        return Cell("integer", str(value))
    if isinstance(value, float):
        return Cell("real", repr(value))
    if isinstance(value, str):
        return Cell("text", value)
    raise TypeError("Unexpected SQLite value type")


class DatabaseInspectionRepository:
    """Read the main schema without persistence models or caller-supplied SQL."""

    def tables(self, conn: sqlite3.Connection) -> list[Table]:
        rows = conn.execute(
            """
            SELECT name, type, ncol, wr, strict
            FROM pragma_table_list
            WHERE schema = 'main' AND type IN ('table', 'virtual', 'shadow')
              AND name != 'sqlite_schema'
            ORDER BY name COLLATE NOCASE, name
            """
        )
        return [
            Table(row["name"], row["type"], row["ncol"], bool(row["wr"]), bool(row["strict"]))
            for row in rows
        ]

    def columns(self, conn: sqlite3.Connection, table: Table) -> list[Column]:
        rows = conn.execute(
            "SELECT * FROM pragma_table_xinfo(?, 'main') ORDER BY cid", (table.name,)
        )
        columns = []
        for row in rows:
            protected = _protected(table.name, row["name"])
            columns.append(
                Column(
                    name=row["name"],
                    declared_type=row["type"],
                    not_null=bool(row["notnull"]),
                    primary_key_position=row["pk"],
                    default_sql=None if protected else row["dflt_value"],
                    visibility=row["hidden"],
                    protected=protected,
                )
            )
        return columns

    def foreign_keys(self, conn: sqlite3.Connection, table: Table) -> list[ForeignKey]:
        rows = conn.execute(
            """
            SELECT fk.id, fk."table", fk."from", fk.on_update, fk.on_delete,
                   COALESCE(fk."to", (
                       SELECT name FROM pragma_table_xinfo(fk."table", 'main')
                       WHERE pk = fk.seq + 1
                   )) AS target_column
            FROM pragma_foreign_key_list(?, 'main') AS fk
            ORDER BY fk.id, fk.seq
            """,
            (table.name,),
        )
        result = []
        for key_id, parts in groupby(rows, key=lambda row: row["id"]):
            first, *rest = parts
            result.append(
                ForeignKey(
                    id=key_id,
                    source_table=table.name,
                    target_table=first["table"],
                    columns=[
                        KeyMapping(row["from"], row["target_column"]) for row in (first, *rest)
                    ],
                    on_update=first["on_update"],
                    on_delete=first["on_delete"],
                )
            )
        return result

    def indexes(self, conn: sqlite3.Connection, table: Table) -> list[TableIndex]:
        indexes = conn.execute(
            "SELECT * FROM pragma_index_list(?, 'main') ORDER BY name", (table.name,)
        ).fetchall()
        result = []
        for index in indexes:
            key_columns = conn.execute(
                """
                SELECT name FROM pragma_index_xinfo(?, 'main')
                WHERE key = 1 ORDER BY seqno
                """,
                (index["name"],),
            )
            result.append(
                TableIndex(
                    name=index["name"],
                    unique=bool(index["unique"]),
                    partial=bool(index["partial"]),
                    origin=index["origin"],
                    columns=[row["name"] for row in key_columns],
                )
            )
        return result

    def count(self, conn: sqlite3.Connection, table: Table) -> int:
        row = conn.execute(f"SELECT COUNT(*) FROM main.{_identifier(table.name)}").fetchone()
        return int(row[0])

    def records(
        self,
        conn: sqlite3.Connection,
        table: Table,
        columns: list[Column],
        *,
        offset: int,
        limit: int,
    ) -> list[list[Cell]]:
        projection = ", ".join(
            "NULL" if col.protected else _identifier(col.name) for col in columns
        )
        names = {col.name.lower() for col in columns}
        rowid = next((name for name in ("rowid", "_rowid_", "oid") if name not in names), None)
        primary_key = sorted(
            (col for col in columns if col.primary_key_position and not col.protected),
            key=lambda col: col.primary_key_position,
        )
        order = [_identifier(col.name) for col in primary_key]
        if rowid is not None and not table.without_rowid:
            order.append(_identifier(rowid))
        else:
            order.extend(
                f"{_identifier(col.name)} COLLATE BINARY"
                for col in columns
                if not col.protected and col.visibility != 1
            )
        sort = f" ORDER BY {', '.join(order)}" if order else ""
        rows = conn.execute(
            f"SELECT {projection} FROM main.{_identifier(table.name)}{sort} LIMIT ? OFFSET ?",
            (limit, offset),
        )
        return [
            [_cell(value, protected=col.protected) for value, col in zip(row, columns, strict=True)]
            for row in rows
        ]
