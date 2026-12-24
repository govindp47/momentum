"""Read models for the SQLite inspector."""

from dataclasses import dataclass
from typing import Literal

type CellKind = Literal["null", "integer", "real", "text", "blob", "protected"]


@dataclass(frozen=True, slots=True)
class Column:
    name: str
    declared_type: str
    not_null: bool
    primary_key_position: int
    default_sql: str | None
    visibility: int
    protected: bool


@dataclass(frozen=True, slots=True)
class KeyMapping:
    source_column: str
    target_column: str | None


@dataclass(frozen=True, slots=True)
class ForeignKey:
    id: int
    source_table: str
    target_table: str
    columns: list[KeyMapping]
    on_update: str
    on_delete: str


@dataclass(frozen=True, slots=True)
class Table:
    name: str
    kind: str
    column_count: int
    without_rowid: bool
    strict: bool


@dataclass(frozen=True, slots=True)
class TableIndex:
    name: str
    unique: bool
    partial: bool
    origin: str
    columns: list[str | None]


@dataclass(frozen=True, slots=True)
class Cell:
    kind: CellKind
    value: str | None


@dataclass(frozen=True, slots=True)
class KeyColumn:
    name: str
    declared_type: str
    primary_key_position: int


@dataclass(frozen=True, slots=True)
class DatabaseCatalog:
    tables: list[Table]
    foreign_keys: list[ForeignKey]
    key_columns: dict[str, list[KeyColumn]]


@dataclass(frozen=True, slots=True)
class RecordPage:
    table: Table
    columns: list[Column]
    indexes: list[TableIndex]
    rows: list[list[Cell]]
    total: int
    offset: int
    limit: int


class TableNotFoundError(LookupError):
    """The requested table is no longer in the main schema."""
