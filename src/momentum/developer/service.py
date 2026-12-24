"""Use cases for SQLite schema and record inspection."""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from collections.abc import Callable
from contextlib import AbstractContextManager
from string import ascii_lowercase, ascii_uppercase

from momentum.developer.models import DatabaseCatalog, KeyColumn, RecordPage, TableNotFoundError
from momentum.developer.repository import DatabaseInspectionRepository

# SQLite folds ASCII letters when resolving identifiers.
_IDENTIFIER_CASE = str.maketrans(ascii_uppercase, ascii_lowercase)


class DatabaseInspectionService:
    def __init__(
        self,
        repository: DatabaseInspectionRepository,
        snapshot: Callable[[], AbstractContextManager[sqlite3.Connection]],
    ) -> None:
        self._repository = repository
        self._snapshot = snapshot

    def catalog(self) -> DatabaseCatalog:
        with self._snapshot() as conn:
            tables = self._repository.tables(conn)
            keys = [key for table in tables for key in self._repository.foreign_keys(conn, table)]
            linked_columns: dict[str, set[str]] = defaultdict(set)
            for key in keys:
                source = linked_columns[key.source_table.translate(_IDENTIFIER_CASE)]
                target = linked_columns[key.target_table.translate(_IDENTIFIER_CASE)]
                for mapping in key.columns:
                    source.add(mapping.source_column.translate(_IDENTIFIER_CASE))
                    if mapping.target_column is not None:
                        target.add(mapping.target_column.translate(_IDENTIFIER_CASE))

            key_columns = {}
            for table in tables:
                linked = linked_columns[table.name.translate(_IDENTIFIER_CASE)]
                key_columns[table.name] = [
                    KeyColumn(column.name, column.declared_type, column.primary_key_position)
                    for column in self._repository.columns(conn, table)
                    if column.primary_key_position
                    or column.name.translate(_IDENTIFIER_CASE) in linked
                ]

            return DatabaseCatalog(tables=tables, foreign_keys=keys, key_columns=key_columns)

    def records(self, name: str, *, offset: int, limit: int) -> RecordPage:
        with self._snapshot() as conn:
            table = next(
                (table for table in self._repository.tables(conn) if table.name == name), None
            )
            if table is None:
                raise TableNotFoundError(name)
            columns = self._repository.columns(conn, table)
            return RecordPage(
                table=table,
                columns=columns,
                indexes=self._repository.indexes(conn, table),
                rows=self._repository.records(conn, table, columns, offset=offset, limit=limit),
                total=self._repository.count(conn, table),
                offset=offset,
                limit=limit,
            )
