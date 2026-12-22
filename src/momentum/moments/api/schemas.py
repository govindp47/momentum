"""Read contracts for the local owner's immutable posting journal."""

from datetime import datetime

from pydantic import BaseModel

from momentum.moments.domain.models import MomentPosting, PostingKind


class BalanceResponse(BaseModel):
    balance: int


class PostingResponse(BaseModel):
    id: int
    kind: PostingKind
    source_context: str
    source_type: str
    source_id: str
    entitlement_key: str
    reason: str
    policy_version: int
    base_amount: int
    boost_bps: int
    amount: int
    effective_at: datetime
    recorded_at: datetime
    reverses_id: int | None


class HistoryResponse(BaseModel):
    items: list[PostingResponse]
    next_before_id: int | None


def posting_response(posting: MomentPosting) -> PostingResponse:
    return PostingResponse(
        id=posting.id,
        kind=posting.kind,
        source_context=posting.source.context,
        source_type=posting.source.record_type,
        source_id=posting.source.record_id,
        entitlement_key=posting.entitlement_key,
        reason=posting.policy.reason,
        policy_version=posting.policy.version,
        base_amount=posting.policy.base_amount,
        boost_bps=posting.policy.boost_bps,
        amount=posting.amount,
        effective_at=posting.effective_at,
        recorded_at=posting.recorded_at,
        reverses_id=posting.reverses_id,
    )
