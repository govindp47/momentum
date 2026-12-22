"""Internal posting operations and read-only balance/history for the local owner."""

from collections.abc import Callable
from datetime import UTC, datetime

from momentum.moments.domain.models import (
    MomentPosting,
    MomentSource,
    PostingConflict,
    PostingKind,
    RewardPolicy,
    require_key,
    require_positive_integer,
)
from momentum.moments.repositories.moments_repository import MomentsRepository


def _now() -> datetime:
    return datetime.now(UTC)


def _utc(value: datetime) -> datetime:
    if value.utcoffset() is None:
        raise ValueError("Moments timestamps require a timezone offset.")
    return value.astimezone(UTC)


class MomentsService:
    """All writes participate in the source use case's Database.transaction()."""

    def __init__(
        self,
        repository: MomentsRepository,
        require_transaction: Callable[[], None],
        *,
        clock: Callable[[], datetime] = _now,
    ) -> None:
        self._repository = repository
        self._require_transaction = require_transaction
        self._clock = clock

    def award(
        self,
        *,
        source: MomentSource,
        entitlement_key: str,
        policy: RewardPolicy,
        effective_at: datetime,
    ) -> MomentPosting:
        """Replay the initial award by (source.context, entitlement_key), even after reversal."""
        self._require_transaction()
        require_key(entitlement_key, "entitlement key")
        effective_at = _utc(effective_at)
        posting = self._repository.award(
            source, entitlement_key, policy, effective_at, _utc(self._clock())
        )
        if (posting.source, posting.policy, posting.effective_at) != (source, policy, effective_at):
            raise PostingConflict("This entitlement already has an award with different inputs.")
        return posting

    def reverse(self, posting_id: int, *, effective_at: datetime) -> MomentPosting:
        """Reverse a specific award or reinstatement at its original value."""
        return self._correct(PostingKind.REVERSAL, posting_id, effective_at)

    def reinstate(
        self, reversal_id: int, *, effective_at: datetime, policy: RewardPolicy | None = None
    ) -> MomentPosting:
        """Restore an entitlement. Stride replay can supply its newly compiled boost."""
        return self._correct(PostingKind.REINSTATEMENT, reversal_id, effective_at, policy)

    def _correct(
        self,
        kind: PostingKind,
        posting_id: int,
        effective_at: datetime,
        policy: RewardPolicy | None = None,
    ) -> MomentPosting:
        self._require_transaction()
        require_positive_integer(posting_id, "posting ID")
        effective_at = _utc(effective_at)
        posting = self._repository.correct(
            kind, posting_id, effective_at, _utc(self._clock()), policy
        )
        if (
            posting.kind != kind
            or posting.effective_at != effective_at
            or (policy is not None and posting.policy != policy)
        ):
            raise PostingConflict("This posting already has a different correction.")
        return posting

    def latest(self, context: str, entitlement_key: str) -> MomentPosting | None:
        """Return the current end of the entitlement's immutable posting chain."""
        return self._repository.latest(context, entitlement_key)

    def latest_for_source(self, context: str, key_prefix: str) -> list[MomentPosting]:
        return self._repository.latest_for_source(context, key_prefix)

    def get_many(self, ids: list[int]) -> dict[int, MomentPosting]:
        """Read linked postings in one query within a caller's snapshot."""
        return self._repository.get_many(ids)

    def balance(self) -> int:
        return self._repository.balance()

    def total_for_source(self, context: str, key_prefix: str) -> int:
        return self._repository.total_for_source(context, key_prefix)

    def history(self, *, limit: int = 50, before_id: int | None = None) -> list[MomentPosting]:
        """Page newest first. Use the last returned ID as the next exclusive cursor."""
        return self.history_page(limit=limit, before_id=before_id)[0]

    def history_page(
        self, *, limit: int, before_id: int | None
    ) -> tuple[list[MomentPosting], int | None]:
        require_positive_integer(limit, "history limit")
        if limit > 200:
            raise ValueError("History limit must be at most 200.")
        if before_id is not None:
            require_positive_integer(before_id, "history cursor")
        postings = self._repository.history(limit + 1, before_id)
        cursor = postings[limit - 1].id if len(postings) > limit else None
        return postings[:limit], cursor
