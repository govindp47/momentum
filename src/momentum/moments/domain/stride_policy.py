"""Versioned prices for eligible Stride accomplishments."""

from enum import StrEnum

from momentum.moments.domain.models import BASIS_POINTS, RewardPolicy


class StrideReward(StrEnum):
    CHAPTER = "chapter"
    ACHIEVEMENT = "achievement"
    JOURNEY = "journey"


_BASE_V1 = {StrideReward.CHAPTER: 10, StrideReward.ACHIEVEMENT: 100, StrideReward.JOURNEY: 1000}


def stride_boost_bps(version: int, current: float, target: float) -> int:
    if version != 1:
        raise ValueError(f"Unsupported Stride boost policy version {version}.")
    if current >= target:
        return 2 * BASIS_POINTS
    if current >= target / 2:
        return 15_000
    return BASIS_POINTS


def price_stride_reward(
    reward: StrideReward, version: int, current: float, target: float
) -> RewardPolicy:
    """Price a new award using progress after the action and the journey's policy version."""
    boost = stride_boost_bps(version, current, target)
    return RewardPolicy(reward.value, version, _BASE_V1[reward], boost)
