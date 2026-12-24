"""Developer-only HTTP endpoints for API and SQLite inspection."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from momentum.api.dependencies import get_database_inspection_service, require_developer_mode
from momentum.developer.api_catalog import api_catalog
from momentum.developer.models import TableNotFoundError
from momentum.developer.schemas import (
    ApiCatalogResponse,
    DatabaseCatalogResponse,
    RecordPageResponse,
    database_catalog_response,
    record_page_response,
)
from momentum.developer.service import DatabaseInspectionService


def _disable_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/developer",
    tags=["Developer"],
    dependencies=[Depends(require_developer_mode), Depends(_disable_caching)],
    responses={
        401: {"description": "An authenticated owner session is required."},
        403: {"description": "An authorized session with developer mode enabled is required."},
    },
)

type InspectionService = Annotated[
    DatabaseInspectionService, Depends(get_database_inspection_service)
]


@router.get(
    "/apis", response_model=ApiCatalogResponse, summary="Inspect registered HTTP operations"
)
def list_apis(request: Request) -> ApiCatalogResponse:
    return api_catalog(request.app)


@router.get(
    "/database",
    response_model=DatabaseCatalogResponse,
    summary="Discover SQLite tables, key columns, and foreign keys",
)
def list_tables(service: InspectionService) -> DatabaseCatalogResponse:
    return database_catalog_response(service.catalog())


@router.get(
    "/database/records",
    response_model=RecordPageResponse,
    summary="Inspect a page of SQLite records and their schema",
    responses={404: {"description": "The table is absent from the main schema."}},
)
def list_records(
    service: InspectionService,
    table: Annotated[str, Query(min_length=1, max_length=512)],
    offset: Annotated[int, Query(ge=0, le=2**53 - 1)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> RecordPageResponse:
    try:
        page = service.records(table, offset=offset, limit=limit)
    except TableNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found.") from None
    return record_page_response(page)
