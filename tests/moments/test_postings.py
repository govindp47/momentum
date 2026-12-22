"""Moments service contracts against isolated SQLite databases."""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone
from threading import Barrier

import pytest

from momentum.app.context import AppContext
from momentum.moments.domain.models import (
    MomentPosting,
    MomentSource,
    PostingConflict,
    PostingKind,
    PostingNotFound,
    RewardPolicy,
)
from momentum.moments.repositories.moments_repository import MomentsRepository
from momentum.moments.services.moments_service import MomentsService
from momentum.storage.database import Database

SOURCE = MomentSource("test", "item", "7")
POLICY = RewardPolicy("finish", version=1, base_amount=7, boost_bps=15_000)
EFFECTIVE = datetime(2026, 2, 1, tzinfo=UTC)
RECORDED = EFFECTIVE + timedelta(days=4)


def service(db: Database) -> MomentsService:
    return MomentsService(
        MomentsRepository(db.conn), db.require_transaction, clock=lambda: RECORDED
    )


def award(
    svc: MomentsService,
    key: str = "item:7:finish",
    *,
    source: MomentSource = SOURCE,
    policy: RewardPolicy = POLICY,
    effective_at: datetime = EFFECTIVE,
) -> MomentPosting:
    return svc.award(source=source, entitlement_key=key, policy=policy, effective_at=effective_at)


@pytest.mark.parametrize(
    ("boost", "expected"), [(10_000, 1), (14_999, 1), (15_000, 2), (15_001, 2)]
)
def test_round_half_up(boost: int, expected: int) -> None:
    assert RewardPolicy("finish", 1, 1, boost).amount == expected


@pytest.mark.parametrize(
    ("reason", "version", "base_amount", "boost_bps"),
    [
        ("finish", 0, 10, 10_000),
        ("finish", 1, True, 10_000),
        ("finish", 1, 1.2, 10_000),
        ("finish", 1, 10, 0),
        ("finish", 1, 10, 1),
        ("finish", 1, 2**63, 1),
        ("finish", 1, 2**62, 10_000),
        (" ", 1, 10, 10_000),
    ],
)
def test_invalid_policy(reason: str, version: int, base_amount: int, boost_bps: int) -> None:
    with pytest.raises(ValueError):
        RewardPolicy(reason, version, base_amount, boost_bps)


def test_award_snapshots_and_replay(db: Database, context: AppContext) -> None:
    svc = service(db)
    assert context.moments_service.history() == []
    assert context.moments_service.balance() == 0
    with db.transaction():
        original = award(svc)
    assert original.amount == 11 and original.policy == POLICY and original.source == SOURCE
    assert original.kind == PostingKind.AWARD and original.reverses_id is None
    assert original.effective_at == EFFECTIVE and original.recorded_at == RECORDED
    with db.transaction():
        # Both the recorded time and the timezone representation can differ on replay.
        replay = award(
            context.moments_service, effective_at=EFFECTIVE.astimezone(timezone(timedelta(hours=5)))
        )
    assert replay == original
    assert svc.balance() == 11 and svc.history() == [original]


@pytest.mark.parametrize(
    ("source", "policy", "effective_at"),
    [
        (replace(SOURCE, record_id="8"), POLICY, EFFECTIVE),
        (replace(SOURCE, record_type="other"), POLICY, EFFECTIVE),
        (SOURCE, replace(POLICY, version=2), EFFECTIVE),
        (SOURCE, replace(POLICY, reason="changed"), EFFECTIVE),
        (SOURCE, replace(POLICY, boost_bps=15_001), EFFECTIVE),
        (SOURCE, POLICY, RECORDED),
    ],
)
def test_conflicting_replay(
    db: Database, source: MomentSource, policy: RewardPolicy, effective_at: datetime
) -> None:
    svc = service(db)
    with db.transaction():
        original = award(svc)
    with pytest.raises(PostingConflict), db.transaction():
        award(svc, source=source, policy=policy, effective_at=effective_at)
    assert svc.history() == [original]


def test_reverse_reinstate_and_stale_retries(db: Database) -> None:
    svc = service(db)
    with db.transaction():
        original = award(svc)
        with pytest.raises(PostingConflict):
            svc.reinstate(original.id, effective_at=EFFECTIVE)
        undo = svc.reverse(original.id, effective_at=RECORDED)
        assert undo.reverses_id == original.id and undo.amount == -11
        assert undo.kind == PostingKind.REVERSAL and undo.policy == POLICY
        assert svc.balance() == 0
        assert award(svc) == original
        with pytest.raises(PostingConflict):
            svc.reverse(undo.id, effective_at=RECORDED)
        with pytest.raises(PostingConflict):
            svc.reverse(original.id, effective_at=EFFECTIVE)
        restored = svc.reinstate(undo.id, effective_at=RECORDED)
        assert svc.balance() == restored.amount == 11
        assert restored.kind == PostingKind.REINSTATEMENT and restored.reverses_id == undo.id
        assert svc.reverse(original.id, effective_at=RECORDED) == undo
        assert svc.reinstate(undo.id, effective_at=RECORDED) == restored
        with pytest.raises(PostingConflict):
            svc.reinstate(undo.id, effective_at=EFFECTIVE)
        second_undo = svc.reverse(restored.id, effective_at=RECORDED)
    assert svc.history() == [second_undo, restored, undo, original]
    assert svc.balance() == 0
    with pytest.raises(PostingNotFound), db.transaction():
        svc.reverse(999, effective_at=EFFECTIVE)


def test_transaction_ownership_and_rollback(db: Database) -> None:
    svc = service(db)
    with pytest.raises(RuntimeError, match="caller-owned"):
        award(svc)
    with (
        ThreadPoolExecutor(max_workers=1) as pool,
        pytest.raises(ValueError, match="caller failure"),
        db.transaction(),
    ):
        db.conn.execute("CREATE TABLE simulated_source (id INTEGER PRIMARY KEY)")
        with pytest.raises(RuntimeError, match="caller-owned"):
            pool.submit(award, svc).result(timeout=5)
        original = award(svc)
        svc.reverse(original.id, effective_at=RECORDED)
        raise ValueError("caller failure")
    assert svc.history() == []
    assert (
        db.conn.execute("SELECT name FROM sqlite_master WHERE name = 'simulated_source'").fetchone()
        is None
    )


def test_keyset_pagination_across_new_and_backdated_writes(db: Database) -> None:
    svc = service(db)
    with db.transaction():
        first = award(svc)
        second = award(svc, "key-2")
        third = award(svc, "key-3", effective_at=EFFECTIVE - timedelta(days=1))
    page = svc.history(limit=2)
    assert page == [third, second]
    with db.transaction():
        fourth = award(svc, source=replace(SOURCE, context="another-app"))
    assert svc.history(limit=2, before_id=page[-1].id) == [first]
    assert svc.history(before_id=first.id) == []
    assert svc.history(limit=1) == [fourth]
    for invalid in (0, 201):
        with pytest.raises(ValueError):
            svc.history(limit=invalid)
    with pytest.raises(ValueError):
        svc.history(before_id=-1)


def test_invalid_posting_inputs(db: Database) -> None:
    svc = service(db)
    with db.transaction():
        with pytest.raises(ValueError, match="timezone"):
            award(svc, effective_at=EFFECTIVE.replace(tzinfo=None))
        with pytest.raises(ValueError, match="entitlement"):
            award(svc, " ")
    assert svc.balance() == 0


def test_concurrent_award_from_independent_connections(db: Database) -> None:
    ready = Barrier(2)
    with Database(db.db_path) as other:

        def post(database: Database) -> MomentPosting:
            with database.transaction():
                ready.wait(timeout=5)
                return award(service(database))

        with ThreadPoolExecutor(max_workers=2) as pool:
            a, b = pool.map(post, (db, other))
    assert a == b
    assert service(db).history() == [a]
