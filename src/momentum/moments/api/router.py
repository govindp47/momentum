"""Authenticated Moments balance and newest-first posting history."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from momentum.api.dependencies import get_moments_service
from momentum.moments.api.schemas import BalanceResponse, HistoryResponse, posting_response
from momentum.moments.domain.models import MAX_INTEGER
from momentum.moments.services.moments_service import MomentsService

router = APIRouter(prefix="/moments", tags=["Moments"])


@router.get("/balance", response_model=BalanceResponse)
def balance(service: Annotated[MomentsService, Depends(get_moments_service)]) -> BalanceResponse:
    return BalanceResponse(balance=service.balance())


@router.get("/history", response_model=HistoryResponse)
def history(
    service: Annotated[MomentsService, Depends(get_moments_service)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before_id: Annotated[int | None, Query(ge=1, le=MAX_INTEGER)] = None,
) -> HistoryResponse:
    postings, cursor = service.history_page(limit=limit, before_id=before_id)
    return HistoryResponse(items=[posting_response(p) for p in postings], next_before_id=cursor)
