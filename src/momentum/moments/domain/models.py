"""Immutable Moments postings and the policy inputs used to price them."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

BASIS_POINTS = 10_000
MAX_INTEGER = 2**63 - 1


def require_key(value: str, field: str) -> None:
    """Reject blank or whitespace-padded identifiers to keep replay keys unambiguous."""
    if not isinstance(value, str) or not value or value != value.strip():
        raise ValueError(f"{field} must be a nonempty, trimmed string.")


def require_positive_integer(value: int, field: str) -> None:
    """Require an exact positive integer representable in SQLite."""
    if type(value) is not int or not 0 < value <= MAX_INTEGER:
        raise ValueError(f"{field} must be a positive 64-bit integer.")


@dataclass(frozen=True, slots=True)
class MomentSource:
    """Stable reference to the originating capability and record."""

    context: str
    record_type: str
    record_id: str

    def __post_init__(self) -> None:
        require_key(self.context, "source context")
        require_key(self.record_type, "source type")
        require_key(self.record_id, "source ID")


@dataclass(frozen=True, slots=True)
class RewardPolicy:
    """Snapshot of a reward rule and its applicable boost, in basis points."""

    reason: str
    version: int
    base_amount: int
    boost_bps: int = BASIS_POINTS

    def __post_init__(self) -> None:
        require_key(self.reason, "reason")
        require_positive_integer(self.version, "policy version")
        require_positive_integer(self.base_amount, "base amount")
        require_positive_integer(self.boost_bps, "boost")
        if self.base_amount * self.boost_bps + BASIS_POINTS // 2 > MAX_INTEGER:
            raise ValueError("Reward exceeds the exact fixed-point calculation range.")
        if self.amount == 0:
            raise ValueError("Reward rounds to zero Moments.")

    @property
    def amount(self) -> int:
        """Round to whole Moments, with an exact half rounded up."""
        return (self.base_amount * self.boost_bps + BASIS_POINTS // 2) // BASIS_POINTS


class PostingKind(StrEnum):
    AWARD = "award"
    REVERSAL = "reversal"
    REINSTATEMENT = "reinstatement"


class PostingConflict(ValueError):
    """A replay or correction is inconsistent with the referenced posting."""


class PostingNotFound(LookupError):
    """A correction references a posting that does not exist."""


@dataclass(frozen=True, slots=True)
class MomentPosting:
    id: int
    kind: PostingKind
    source: MomentSource
    entitlement_key: str
    policy: RewardPolicy
    amount: int
    effective_at: datetime
    recorded_at: datetime
    reverses_id: int | None
