"""Application service for milestone management."""

from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager

from momentum.stride.domain.catalog_criteria import CatalogCriterion
from momentum.stride.domain.enums import MilestoneStatus
from momentum.stride.domain.errors import (
    InvalidMilestoneState,
    JourneyHistoryConflict,
    MilestoneNotFound,
)
from momentum.stride.domain.journey_compiler import uses_named_chapters
from momentum.stride.domain.models import Journey, Milestone
from momentum.stride.domain.rules import validate_milestone_name
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.services.reward_service import JourneyCompilationService


class MilestoneService:
    """Coordinate milestone operations and persistence.

    Milestone completion and reopening are intentionally handled by
    ProgressService because those workflows also synchronize the
    progress-event ledger and journey lifecycle.

    The service does not own or expose the database connection. The
    repository owns its database connection, while the injected
    transaction manager controls transaction boundaries.
    """

    def __init__(
        self,
        milestone_repo: MilestoneRepository,
        journeys: JourneyRepository,
        achievements: AchievementRepository,
        compilation: JourneyCompilationService,
        transaction_manager: Callable[[], AbstractContextManager[None]],
    ) -> None:
        self._milestones = milestone_repo
        self._journeys = journeys
        self._achievements = achievements
        self._compilation = compilation
        self._transaction_manager = transaction_manager

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------

    def list_milestones(
        self,
        journey_id: int,
    ) -> list[Milestone]:
        """Return milestones for a journey in position order."""
        return self._milestones.list_for_journey(journey_id)

    def get_milestone(
        self,
        journey: Journey,
        milestone_id: int,
    ) -> Milestone:
        """Return a milestone belonging to the specified journey."""
        milestone = self._milestones.get_by_id(milestone_id)

        if milestone.journey_id != journey.id:
            raise MilestoneNotFound(
                f"Milestone {milestone_id} does not belong to journey '{journey.name}'.",
            )

        return milestone

    # ------------------------------------------------------------------
    # Mutations
    # ------------------------------------------------------------------

    def add_milestone(
        self,
        journey: Journey,
        *,
        name: str,
        description: str = "",
        position: int | None = None,
    ) -> Milestone:
        """Add a milestone to a milestone-based journey."""
        with self._transaction_manager():
            journey = self._journeys.get_by_id(journey.id)
            self._ensure_milestone_journey(journey)

            normalized_name = validate_milestone_name(name)
            normalized_description = description.strip()
            if journey.is_count_based and position is not None:
                chapters = self._milestones.list_for_journey(journey.id)
                next_position = chapters[-1].position + 1 if chapters else 0
                if position != next_position + 1:
                    raise JourneyHistoryConflict(
                        "New chapters must be appended after the current plan."
                    )
                position = None

            milestone = self._milestones.create(
                journey_id=journey.id,
                name=normalized_name,
                description=normalized_description,
                position=position,
            )
            if journey.is_count_based:
                journey = self._journeys.update(
                    journey.id,
                    target_value=float(self._milestones.count_for_journey(journey.id)),
                )
            self._compilation.compile(journey)
            return milestone

    def edit_milestone(
        self,
        journey: Journey,
        milestone_id: int,
        *,
        name: str | None = None,
        description: str | None = None,
    ) -> Milestone:
        """Edit milestone metadata."""
        with self._transaction_manager():
            journey = self._journeys.get_by_id(journey.id)
            self._ensure_milestone_journey(journey)

            milestone = self.get_milestone(
                journey,
                milestone_id,
            )

            if name is None and description is None:
                return milestone

            normalized_name = validate_milestone_name(name) if name is not None else None

            normalized_description = description.strip() if description is not None else None
            if (
                journey.is_count_based
                and milestone.is_completed
                and (
                    (normalized_name is not None and normalized_name != milestone.name)
                    or (
                        normalized_description is not None
                        and normalized_description != milestone.description
                    )
                )
            ):
                raise JourneyHistoryConflict(
                    "Remove the recorded chapter log before editing the chapter."
                )

            return self._milestones.update(
                milestone_id,
                name=normalized_name,
                description=normalized_description,
            )

    def reorder_milestones(
        self,
        journey: Journey,
        ordered_ids: list[int],
    ) -> None:
        """Reorder all milestones in a journey.

        The supplied IDs must contain every milestone belonging to
        the journey exactly once.
        """
        with self._transaction_manager():
            journey = self._journeys.get_by_id(journey.id)
            self._ensure_milestone_journey(journey)

            milestones = self.list_milestones(journey.id)

            expected_ids = {milestone.id for milestone in milestones}
            supplied_ids = set(ordered_ids)

            if len(ordered_ids) != len(supplied_ids):
                raise InvalidMilestoneState(
                    "Milestone IDs must be unique.",
                )

            if supplied_ids != expected_ids:
                raise InvalidMilestoneState(
                    "Reorder requires exactly all milestone IDs belonging to the journey.",
                )
            if journey.is_count_based:
                # Keep the recorded portion of a named route intact, including gaps
                # before the furthest completed chapter.
                boundary = (
                    max(
                        (index for index, chapter in enumerate(milestones) if chapter.is_completed),
                        default=-1,
                    )
                    + 1
                )
                if ordered_ids[:boundary] != [chapter.id for chapter in milestones[:boundary]]:
                    raise JourneyHistoryConflict("Recorded chapters must keep their positions.")

            self._milestones.reorder(
                journey.id,
                ordered_ids,
            )
            if journey.is_count_based:
                self._compilation.compile(journey)

    def delete_milestone(
        self,
        journey: Journey,
        milestone_id: int,
    ) -> None:
        """Delete a pending milestone."""
        with self._transaction_manager():
            journey = self._journeys.get_by_id(journey.id)
            self._ensure_milestone_journey(journey)

            milestone = self.get_milestone(
                journey,
                milestone_id,
            )

            if milestone.status == MilestoneStatus.COMPLETED:
                raise InvalidMilestoneState(
                    f"Milestone '{milestone.name}' is completed. Reopen it before deleting.",
                )
            if journey.is_count_based:
                chapters = self._milestones.list_for_journey(journey.id)
                if len(chapters) == 1:
                    raise InvalidMilestoneState("A named route must have at least one chapter.")
                if any(
                    chapter.is_completed and chapter.position > milestone.position
                    for chapter in chapters
                ):
                    raise JourneyHistoryConflict(
                        "Remove the later recorded chapters before deleting this chapter."
                    )
                if any(
                    isinstance(definition.criterion, CatalogCriterion)
                    and milestone.id in definition.criterion.chapter_ids
                    for definition in self._achievements.list_for_journey(journey.id)
                ):
                    raise JourneyHistoryConflict(
                        "This chapter is required by a journey achievement."
                    )

            self._milestones.delete(milestone_id)
            if journey.is_count_based:
                journey = self._journeys.update(journey.id, target_value=float(len(chapters) - 1))
            self._compilation.compile(journey)

    # ------------------------------------------------------------------
    # Internal validation
    # ------------------------------------------------------------------

    @staticmethod
    def _ensure_milestone_journey(
        journey: Journey,
    ) -> None:
        """Ensure the journey supports milestone operations."""
        if not uses_named_chapters(journey):
            raise InvalidMilestoneState(
                f"Journey '{journey.name}' is not milestone-based.",
            )

        if journey.is_archived:
            raise InvalidMilestoneState(
                f"Journey '{journey.name}' is archived.",
            )
