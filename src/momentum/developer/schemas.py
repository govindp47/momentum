"""HTTP contracts for the developer inspection workspace."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, JsonValue

from momentum.developer.models import CellKind, DatabaseCatalog, RecordPage


class OperationResponse(BaseModel):
    method: str
    path: str
    tags: list[str]
    summary: str
    description: str | None = None
    operation_id: str | None = None
    deprecated: bool = False
    documented: bool
    access: Literal["developer", "session", "unspecified"]
    parameters: list[dict[str, JsonValue]] = []
    request_body: dict[str, JsonValue] | None = None
    responses: dict[str, JsonValue] = {}


class ApiCatalogResponse(BaseModel):
    title: str
    version: str
    openapi_version: str
    operations: list[OperationResponse]


class _ReadModelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class TableResponse(_ReadModelResponse):
    name: str
    kind: str
    column_count: int
    without_rowid: bool
    strict: bool


class KeyMappingResponse(_ReadModelResponse):
    source_column: str
    target_column: str | None


class ForeignKeyResponse(_ReadModelResponse):
    id: int
    source_table: str
    target_table: str
    columns: list[KeyMappingResponse]
    on_update: str
    on_delete: str


class KeyColumnResponse(_ReadModelResponse):
    name: str
    declared_type: str
    primary_key_position: int


class DatabaseCatalogResponse(_ReadModelResponse):
    tables: list[TableResponse]
    foreign_keys: list[ForeignKeyResponse]
    key_columns: dict[str, list[KeyColumnResponse]]


class ColumnResponse(_ReadModelResponse):
    name: str
    declared_type: str
    not_null: bool
    primary_key_position: int
    default_sql: str | None
    visibility: int
    protected: bool


class IndexResponse(_ReadModelResponse):
    name: str
    unique: bool
    partial: bool
    origin: str
    columns: list[str | None]


class CellResponse(_ReadModelResponse):
    kind: CellKind
    value: str | None


class RecordPageResponse(_ReadModelResponse):
    table: TableResponse
    columns: list[ColumnResponse]
    indexes: list[IndexResponse]
    rows: list[list[CellResponse]]
    total: int
    offset: int
    limit: int


def database_catalog_response(catalog: DatabaseCatalog) -> DatabaseCatalogResponse:
    return DatabaseCatalogResponse.model_validate(catalog)


def record_page_response(page: RecordPage) -> RecordPageResponse:
    return RecordPageResponse.model_validate(page)
