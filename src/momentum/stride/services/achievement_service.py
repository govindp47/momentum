"""Achievement service — evaluates configured and legacy accomplishments."""

from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import datetime

from momentum.moments.domain.models import MomentPosting
from momentum.moments.domain.stride_policy import StrideReward, price_stride_reward
from momentum.moments.services.moments_service import MomentsService
from momentum.stride.domain.achievement_evaluation import ThresholdCriterion
from momentum.stride.domain.catalog_evaluation import catalog_target
from momentum.stride.domain.enums import AchievementCondition, AchievementStone
from momentum.stride.domain.models import (
    Achievement,
    AchievementDefinition,
    Journey,
    ProgressSummary,
)
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.progress_repository import ProgressRepository
from momentum.stride.services.reward_service import JourneyCompilationService
from momentum.stride.services.stats_service import StatsService


@dataclass(frozen=True, slots=True)
class AchievementDef:
    """Static definition of an achievement."""

    key: str
    title: str
    description: str


PROGRESS_ACHIEVEMENTS: tuple[tuple[float, AchievementDef], ...] = (
    (
        0.01,
        AchievementDef(
            "first_step",
            "First Step",
            "Logged your first progress event.",
        ),
    ),
    (
        10.0,
        AchievementDef(
            "getting_started",
            "Getting Started",
            "Reached 10% of your target.",
        ),
    ),
    (
        25.0,
        AchievementDef(
            "quarter_way",
            "Quarter Way",
            "Reached 25% of your target.",
        ),
    ),
    (
        50.0,
        AchievementDef(
            "halfway",
            "Halfway There",
            "Reached 50% of your target.",
        ),
    ),
    (
        75.0,
        AchievementDef(
            "three_quarters",
            "Three Quarters",
            "Reached 75% of your target.",
        ),
    ),
    (
        100.0,
        AchievementDef(
            "finished",
            "Finished!",
            "Completed your journey.",
        ),
    ),
)


STREAK_ACHIEVEMENTS: tuple[tuple[int, AchievementDef], ...] = (
    (
        3,
        AchievementDef(
            "streak_3",
            "3-Day Streak",
            "Active for 3 consecutive days.",
        ),
    ),
    (
        7,
        AchievementDef(
            "streak_7",
            "Week Warrior",
            "Active for 7 consecutive days.",
        ),
    ),
    (
        14,
        AchievementDef(
            "streak_14",
            "Fortnight Strong",
            "Active for 14 consecutive days.",
        ),
    ),
    (
        30,
        AchievementDef(
            "streak_30",
            "Monthly Dedication",
            "Active for 30 consecutive days.",
        ),
    ),
    (
        100,
        AchievementDef(
            "streak_100",
            "Century Streak",
            "Active for 100 consecutive days.",
        ),
    ),
)


EVENT_COUNT_ACHIEVEMENTS: tuple[tuple[int, AchievementDef], ...] = (
    (
        1,
        AchievementDef(
            "events_1",
            "First Log",
            "Logged your very first progress event.",
        ),
    ),
    (
        10,
        AchievementDef(
            "events_10",
            "10 Events",
            "Logged 10 progress events.",
        ),
    ),
    (
        50,
        AchievementDef(
            "events_50",
            "50 Events",
            "Logged 50 progress events.",
        ),
    ),
    (
        100,
        AchievementDef(
            "events_100",
            "Century Logger",
            "Logged 100 progress events.",
        ),
    ),
    (
        500,
        AchievementDef(
            "events_500",
            "500 Events",
            "Logged 500 progress events.",
        ),
    ),
    (
        1000,
        AchievementDef(
            "events_1000",
            "Power Logger",
            "Logged 1000 progress events.",
        ),
    ),
)


JOURNEY_COUNT_ACHIEVEMENTS: tuple[tuple[int, AchievementDef], ...] = (
    (
        1,
        AchievementDef(
            "journeys_1",
            "First Journey",
            "Started your first journey.",
        ),
    ),
    (
        5,
        AchievementDef(
            "journeys_5",
            "5 Journeys",
            "Started 5 journeys.",
        ),
    ),
    (
        10,
        AchievementDef(
            "journeys_10",
            "10 Journeys",
            "Started 10 journeys.",
        ),
    ),
    (
        25,
        AchievementDef(
            "journeys_25",
            "25 Journeys",
            "Started 25 journeys.",
        ),
    ),
)


@dataclass(frozen=True, slots=True)
class AchievementDetail:
    definition: AchievementDefinition
    required: float
    moments_earned: int


@dataclass(frozen=True, slots=True)
class JourneyAchievementDetails:
    progress: ProgressSummary
    boost_bps: int
    achievement_moments: int
    achievements: list[AchievementDetail]


@dataclass(frozen=True, slots=True)
class CollectionTrophy:
    award: Achievement
    detail: AchievementDetail | None = None


def achievement_target(definition: AchievementDefinition, journey: Journey, target: float) -> float:
    """Resolve both catalog and legacy criteria in their original units."""
    criterion = definition.criterion
    return (
        criterion.threshold
        if isinstance(criterion, ThresholdCriterion)
        else catalog_target(criterion, target, journey.is_count_based)
    )


def _achievement_detail(
    definition: AchievementDefinition,
    journey: Journey,
    target: float,
    postings: dict[int, MomentPosting],
) -> AchievementDetail:
    required = achievement_target(definition, journey, target)
    posting_id = definition.moment_transaction_id
    amount = postings[posting_id].amount if posting_id is not None else 0
    return AchievementDetail(definition, required, amount)


class AchievementService:
    """Evaluate available achievements and their current unlock state."""

    def __init__(
        self,
        journey_repo: JourneyRepository,
        progress_repo: ProgressRepository,
        stats_service: StatsService,
        achievement_repo: AchievementRepository,
        read_transaction: Callable[[], AbstractContextManager[None]],
        moments: MomentsService,
        compilation: JourneyCompilationService,
    ) -> None:
        self._journeys = journey_repo
        self._events = progress_repo
        self._stats = stats_service
        self._achievement_definitions = achievement_repo
        self._read_transaction = read_transaction
        self._moments = moments
        self._compilation = compilation

    def preview_steps(self, journey_id: int, steps: list[int | None]) -> list[list[int]]:
        with self._read_transaction():
            journey = self._journeys.get_by_id(journey_id)
            return self._compilation.preview_steps(journey, steps)

    def details(self, journey_id: int) -> JourneyAchievementDetails:
        """Read one consistent snapshot without replaying history or issuing per-award queries."""
        with self._read_transaction():
            journey = self._journeys.get_by_id(journey_id)
            progress = self._stats.get_progress(journey)
            definitions = self._achievement_definitions.list_for_journey(journey_id)
            postings = self._moments.get_many(
                [
                    d.moment_transaction_id
                    for d in definitions
                    if d.moment_transaction_id is not None
                ]
            )
            policy = price_stride_reward(
                StrideReward.ACHIEVEMENT,
                journey.boost_policy_version,
                progress.current_value,
                progress.target_value,
            )
            return JourneyAchievementDetails(
                progress,
                policy.boost_bps,
                policy.amount,
                [
                    _achievement_detail(definition, journey, progress.target_value, postings)
                    for definition in definitions
                ],
            )

    def get_achievements(
        self,
        journey: Journey | None = None,
        *,
        include_locked: bool = False,
    ) -> list[Achievement]:
        """Return available custom achievements plus unlocked legacy awards."""
        journeys = [journey] if journey is not None else self._journeys.list_all()

        achievements: list[Achievement] = []

        for current_journey in journeys:
            achievements.extend(
                self._get_journey_achievements(
                    current_journey,
                    include_locked=include_locked,
                )
            )

        if journey is None:
            achievements.extend(self._get_global_achievements())

        return achievements

    def collection(self) -> list[CollectionTrophy]:
        """Read built-in trophies, configured achievements and rewards together."""
        with self._read_transaction():
            definitions = self._achievement_definitions.list_all()
            by_journey: dict[int, list[AchievementDefinition]] = {}
            for definition in definitions:
                by_journey.setdefault(definition.journey_id, []).append(definition)
            postings = self._moments.get_many(
                [
                    d.moment_transaction_id
                    for d in definitions
                    if d.moment_transaction_id is not None
                ]
            )
            trophies: list[CollectionTrophy] = []
            for journey in self._journeys.list_all():
                configured = by_journey.get(journey.id)
                if not configured:
                    trophies.extend(
                        CollectionTrophy(award)
                        for award in self._get_builtin_achievements(journey, include_locked=True)
                    )
                    continue
                target = self._stats.get_progress(journey).target_value
                trophies.extend(
                    CollectionTrophy(
                        self._build_custom_achievement(journey, definition),
                        _achievement_detail(definition, journey, target, postings),
                    )
                    for definition in configured
                )
            trophies.extend(CollectionTrophy(award) for award in self._get_global_achievements())
            return trophies

    def _get_journey_achievements(
        self,
        journey: Journey,
        *,
        include_locked: bool = False,
    ) -> list[Achievement]:
        """Calculate achievements belonging to one journey."""
        custom_definitions = self._achievement_definitions.list_for_journey(journey.id)
        if custom_definitions:
            return [
                self._build_custom_achievement(journey, definition)
                for definition in custom_definitions
            ]

        return self._get_builtin_achievements(journey, include_locked=include_locked)

    def _get_builtin_achievements(
        self, journey: Journey, *, include_locked: bool
    ) -> list[Achievement]:
        progress = self._stats.get_progress(journey)
        streak = self._stats.get_streak(journey)

        results: list[Achievement] = []

        for threshold, definition in PROGRESS_ACHIEVEMENTS:
            unlocked = self._progress_threshold_reached(journey, progress.percentage, threshold)
            if unlocked or include_locked:
                results.append(
                    self._build_journey_achievement(
                        journey,
                        definition,
                        unlocked=unlocked,
                    )
                )

        for threshold, definition in STREAK_ACHIEVEMENTS:
            unlocked = streak.longest_streak >= threshold
            if unlocked or include_locked:
                results.append(
                    self._build_journey_achievement(
                        journey,
                        definition,
                        unlocked=unlocked,
                    )
                )

        return results

    def _build_custom_achievement(
        self,
        journey: Journey,
        definition: AchievementDefinition,
    ) -> Achievement:
        """Render the persisted result using the existing achievement contract."""
        description = definition.description
        if not description and isinstance(definition.criterion, ThresholdCriterion):
            description = self._custom_description(
                journey, definition.criterion.kind, definition.criterion.threshold
            )
        return Achievement(
            key=f"custom:{definition.id}",
            title=definition.title,
            description=description,
            journey_id=journey.id,
            journey_name=journey.name,
            unlocked_at=definition.progress.completed_at,
            stone=definition.stone,
            condition=definition.condition,
            threshold=definition.threshold,
        )

    @staticmethod
    def _custom_description(
        journey: Journey,
        condition: AchievementCondition,
        threshold: float,
    ) -> str:
        formatted = str(int(threshold)) if threshold.is_integer() else str(threshold)
        if condition == AchievementCondition.STREAK_DAYS:
            return f"Stay consistent for {formatted} consecutive days."
        if condition == AchievementCondition.SINGLE_LOG:
            return f"Reach {formatted} {journey.unit or 'units'} in one log."
        return f"Reach {formatted} {journey.unit or 'units'} in total."

    @staticmethod
    def _progress_threshold_reached(
        journey: Journey,
        percentage: float,
        threshold: float,
    ) -> bool:
        """Determine whether a progress achievement is unlocked."""
        if threshold == 0.01:
            # "First Step" means at least one actual activity event.
            return percentage > 0.0

        return percentage >= threshold

    @staticmethod
    def _build_journey_achievement(
        journey: Journey,
        definition: AchievementDef,
        *,
        unlocked: bool,
    ) -> Achievement:
        """Create a derived journey achievement."""
        return Achievement(
            key=f"{journey.id}:{definition.key}",
            title=definition.title,
            description=definition.description,
            journey_id=journey.id,
            journey_name=journey.name,
            # Achievements are derived, so this timestamp means when the
            # achievement was evaluated, not historical unlock time.
            unlocked_at=datetime.now() if unlocked else None,
            stone=AchievementStone.LODESTAR,
        )

    def _get_global_achievements(self) -> list[Achievement]:
        """Calculate global achievements."""
        results: list[Achievement] = []

        total_events = self._events.total_event_count()

        for threshold, definition in EVENT_COUNT_ACHIEVEMENTS:
            if total_events >= threshold:
                results.append(
                    self._build_global_achievement(
                        definition,
                    )
                )

        total_journeys = len(self._journeys.list_all())

        for threshold, definition in JOURNEY_COUNT_ACHIEVEMENTS:
            if total_journeys >= threshold:
                results.append(
                    self._build_global_achievement(
                        definition,
                    )
                )

        return results

    @staticmethod
    def _build_global_achievement(
        definition: AchievementDef,
    ) -> Achievement:
        """Create a derived global achievement."""
        return Achievement(
            key=definition.key,
            title=definition.title,
            description=definition.description,
            journey_id=None,
            journey_name=None,
            unlocked_at=datetime.now(),
            stone=AchievementStone.LODESTAR,
        )
