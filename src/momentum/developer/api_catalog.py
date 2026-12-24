"""Project FastAPI's effective HTTP routes and OpenAPI contracts into an inventory."""

from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING, Literal

from fastapi import FastAPI, routing
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute
from starlette.routing import Route

from momentum.api.dependencies import get_current_session, require_developer_mode
from momentum.developer.schemas import ApiCatalogResponse, OperationResponse

if TYPE_CHECKING:
    from fastapi.routing import RouteContext


def _registered_routes(app: FastAPI) -> Iterator[Route | RouteContext]:
    # Newer FastAPI versions retain nested routers, while older ones flatten them.
    iter_route_contexts = getattr(routing, "iter_route_contexts", None)
    if iter_route_contexts is not None:
        yield from iter_route_contexts(app.routes)
    else:
        yield from (route for route in app.routes if isinstance(route, Route))


def _access(dependant: Dependant) -> Literal["developer", "session", "unspecified"]:
    pending = [dependant]
    session_required = False
    while pending:
        dependency = pending.pop()
        if dependency.call is require_developer_mode:
            return "developer"
        if dependency.call is get_current_session:
            session_required = True
        pending.extend(dependency.dependencies)
    return "session" if session_required else "unspecified"


def api_catalog(app: FastAPI) -> ApiCatalogResponse:
    """Read the registered routes, including HTTP operations omitted from OpenAPI."""
    schema = app.openapi()
    paths = schema.get("paths", {})
    operations: dict[tuple[str, str], OperationResponse] = {}
    for route in _registered_routes(app):
        path = route.path_format
        if path is None or not route.methods:
            continue
        original = getattr(route, "original_route", route)
        if isinstance(original, APIRoute):
            tags = getattr(route, "tags", original.tags)
            description = getattr(route, "description", original.description)
            access = _access(getattr(route, "dependant", original.dependant))
            documented = route.include_in_schema
        else:
            tags, description, access, documented = ["Framework"], None, "unspecified", False
        for method in sorted(route.methods):
            key = (path, method)
            if key in operations:
                continue
            operation = paths.get(path, {}).get(method.lower()) if documented else None
            contract = operation or {}
            operations[key] = OperationResponse(
                path=path,
                method=method,
                tags=contract.get("tags") or tags,
                summary=contract.get("summary") or (route.name or method).replace("_", " ").title(),
                description=contract.get("description") or description,
                operation_id=contract.get("operationId"),
                deprecated=contract.get("deprecated", False),
                documented=operation is not None,
                access=access,
                parameters=contract.get("parameters", []),
                request_body=contract.get("requestBody"),
                responses=contract.get("responses", {}),
            )
    return ApiCatalogResponse(
        title=app.title,
        version=app.version,
        openapi_version=app.openapi_version,
        operations=[operations[key] for key in sorted(operations)],
    )
