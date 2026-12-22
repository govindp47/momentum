"""Journey service — orchestrates journey lifecycle operations."""

from __future__ import annotations

import sqlite3
from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import replace
from datetime import date, datetime

from momentum.stride.domain import rules
from momentum.stride.domain.achievement_evaluation import ThresholdCriterion
from momentum.stride.domain.catalog_criteria import CatalogCriterion, bind_criterion
from momentum.stride.domain.enums import (
    CountChapterMode,
    JourneyCategory,
    JourneyStatus,
    TrackingMethod,
)
from momentum.stride.domain.errors import (
    DuplicateJourneyName,
    InvalidLifecycleTransition,
    JourneyArchived,
    JourneyHistoryConflict,
    JourneyRestartUnavailable,
    ValidationError,
)
from momentum.stride.domain.models import (
    AchievementDraft,
    CatalogAchievementDraft,
    Journey,
    Milestone,
)
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import (
    JourneyRepository,
    is_journey_name_conflict,
)
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.repositories.progress_repository import ProgressRepository
from momentum.stride.services.reward_service import JourneyCompilationService


class JourneyService:
    """Application-level operations for journey management.

    The service layer owns transaction boundaries and coordinates multiple
    repositories when an operation affects more than one aggregate.

    The service does not own or expose the database connection. Repositories
    retain the connection they were created with, while the injected
    transaction manager controls atomicity.
    """

    def __init__(
        self,
        journey_repo: JourneyRepository,
        milestone_repo: MilestoneRepository,
        progress_repo: ProgressRepository,
        pauses: JourneyPauseRepository,
        transaction_manager: Callable[[], AbstractContextManager[None]],
        achievement_repo: AchievementRepository,
        compilation: JourneyCompilationService,
        clock: Callable[[], datetime],
    ) -> None:
        self._journeys = journey_repo
        self._milestones = milestone_repo
        self._events = progress_repo
        self._pauses = pauses
        self._transaction_manager = transaction_manager
        self._achievements = achievement_repo
        self._compilation = compilation
        self._clock = clock

    # ------------------------------------------------------------------
    # Create
    # ------------------------------------------------------------------

    def create_journey(
        self,
        *,
        name: str,
        description: str = "",
        tracking_method: TrackingMethod,
        target_value: float,
        unit: str | None = None,
        start_date: date | None = None,
        target_date: date | None = None,
        milestone_names: list[str] | None = None,
        category: JourneyCategory = JourneyCategory.CREATIVE_PROJECTS,
        quick_add_values: list[float] | tuple[float, ...] | None = None,
        chapter_mode: CountChapterMode | None = None,
        chapter_names: list[str] | None = None,
        chapter_blueprint: str | None = None,
        achievements: list[AchievementDraft | CatalogAchievementDraft] | None = None,
    ) -> Journey:
        """Create a journey and optional initial milestones atomically."""
        normalized_name = rules.validate_journey_name(name)

        rules.validate_target_value(
            target_value,
            tracking_method,
        )

        normalized_unit = rules.validate_unit(
            unit,
            tracking_method,
        )

        resolved_start_date = start_date if start_date is not None else self._clock().date()

        rules.validate_journey_dates(
            resolved_start_date,
            target_date,
        )

        normalized_quick_add_values = rules.validate_quick_add_values(
            quick_add_values,
            tracking_method,
        )
        resolved_chapter_mode, normalized_chapters, normalized_blueprint = (
            rules.validate_count_chapters(
                method=tracking_method,
                target_value=target_value,
                mode=chapter_mode,
                chapter_names=chapter_names,
                chapter_blueprint=chapter_blueprint,
            )
        )
        normalized_milestones = self._validate_milestone_names(milestone_names)
        normalized_achievements = self._validate_achievements(
            achievements,
            target_value=target_value,
            tracking_method=tracking_method,
        )

        with self._transaction_manager():
            if self._journeys.find_by_name(normalized_name) is not None:
                raise DuplicateJourneyName(normalized_name)
            try:
                journey = self._journeys.create(
                    name=normalized_name,
                    description=description.strip(),
                    tracking_method=tracking_method,
                    target_value=target_value,
                    unit=normalized_unit,
                    start_date=resolved_start_date,
                    target_date=target_date,
                    category=category,
                    quick_add_values=normalized_quick_add_values,
                    chapter_mode=resolved_chapter_mode,
                    chapter_blueprint=normalized_blueprint,
                    status=JourneyStatus.PLANNED,
                )
            except sqlite3.IntegrityError as exc:
                if is_journey_name_conflict(exc):
                    raise DuplicateJourneyName(normalized_name) from exc
                raise

            initial_milestones = normalized_chapters or normalized_milestones
            milestone_ids = []
            for position, milestone_name in enumerate(initial_milestones):
                milestone = self._milestones.create(
                    journey_id=journey.id,
                    name=milestone_name,
                    position=position,
                )

                milestone_ids.append(milestone.id)
            chapter_ids = tuple(milestone_ids)
            created_at = self._clock()
            for position, achievement in enumerate(normalized_achievements):
                criterion = (
                    bind_criterion(
                        achievement.criteria,
                        method=tracking_method,
                        target=target_value,
                        start=resolved_start_date,
                        deadline=target_date,
                        mode=resolved_chapter_mode,
                        chapter_ids=chapter_ids,
                    )
                    if isinstance(achievement, CatalogAchievementDraft)
                    else ThresholdCriterion(achievement.condition, achievement.threshold)
                )
                self._achievements.create(
                    journey_id=journey.id,
                    title=achievement.title,
                    description=achievement.description,
                    criterion=criterion,
                    created_at=created_at,
                    stone=achievement.stone,
                    position=position,
                )
            journey = self._compilation.compile(journey)

        return journey

    def review_achievements(
        self,
        *,
        tracking_method: TrackingMethod,
        target_value: float,
        start_date: date | None,
        target_date: date | None,
        chapter_mode: CountChapterMode | None,
        chapter_names: list[str] | None,
        chapter_blueprint: str | None,
        achievements: list[AchievementDraft | CatalogAchievementDraft] | None,
    ) -> None:
        """Validate a draft against the creation rules without allocating chapter IDs."""
        rules.validate_target_value(target_value, tracking_method)
        start = start_date if start_date is not None else self._clock().date()
        rules.validate_journey_dates(start, target_date)
        mode, chapters, _ = rules.validate_count_chapters(
            method=tracking_method,
            target_value=target_value,
            mode=chapter_mode,
            chapter_names=chapter_names,
            chapter_blueprint=chapter_blueprint,
        )
        chapter_ids = tuple(range(1, len(chapters) + 1))
        for definition in self._validate_achievements(
            achievements, target_value=target_value, tracking_method=tracking_method
        ):
            if isinstance(definition, CatalogAchievementDraft):
                bind_criterion(
                    definition.criteria,
                    method=tracking_method,
                    target=target_value,
                    start=start,
                    deadline=target_date,
                    mode=mode,
                    chapter_ids=chapter_ids,
                )

    # ------------------------------------------------------------------
    # Read
    # ------------------------------------------------------------------

    def get_journey(
        self,
        name_or_id: str | int,
    ) -> Journey:
        """Resolve a journey by integer ID or name."""
        return self._get_journey(name_or_id)

    def list_journeys(
        self,
        *,
        status: JourneyStatus | None = None,
    ) -> list[Journey]:
        """List journeys, optionally filtered by lifecycle status."""
        if status is None:
            return self._journeys.list_all()

        return self._journeys.list_by_status(status)

    def get_milestones(
        self,
        journey: Journey,
    ) -> list[Milestone]:
        """Return all milestones belonging to a journey."""
        return self._milestones.list_for_journey(journey.id)

    def list_connected_journeys(self, name_or_id: str | int) -> list[Journey]:
        """List every run in the journey's restart group, including this run."""
        journey = self._get_journey(name_or_id)
        return self._journeys.list_restart_group(journey.run_group_id)

    # ------------------------------------------------------------------
    # Update
    # ------------------------------------------------------------------

    def edit_journey(
        self,
        name_or_id: str | int,
        *,
        new_name: str | None = None,
        description: str | None = None,
        target_value: float | None = None,
        unit: str | None = None,
        clear_unit: bool = False,
        target_date: date | None = None,
        clear_target_date: bool = False,
        category: JourneyCategory | None = None,
        start_date: date | None = None,
        quick_add_values: list[float] | None = None,
        chapter_blueprint: str | None = None,
        chapter_titles: dict[int, str] | None = None,
        confirm_history_impact: bool | None = None,
    ) -> Journey:
        """Edit journey metadata.

        Editing does not require the journey to be active. Archived journeys
        are immutable.
        """
        with self._transaction_manager():
            journey = self._get_journey(name_or_id)

            self._ensure_not_archived(journey)

            normalized_name = journey.name

            if new_name is not None:
                normalized_name = rules.validate_journey_name(new_name)

                existing = self._journeys.find_by_name(normalized_name)

                if existing is not None and existing.run_group_id != journey.run_group_id:
                    raise DuplicateJourneyName(normalized_name)

            if target_value is not None:
                rules.validate_target_value(
                    target_value,
                    journey.tracking_method,
                )
                if target_value != journey.target_value:
                    if (
                        journey.chapter_mode == CountChapterMode.INDIVIDUAL
                        and target_value != self._milestones.count_for_journey(journey.id)
                    ):
                        raise JourneyHistoryConflict(
                            "Change the target by adding or removing chapters."
                        )
                    if (
                        journey.is_count_based or journey.is_quantity_based
                    ) and target_value < self._events.sum_value_for_journey(journey.id):
                        raise JourneyHistoryConflict(
                            "The target is below recorded progress. Remove or correct logs first."
                        )

            updated_unit = None if clear_unit else unit if unit is not None else journey.unit

            updated_target_date = (
                None
                if clear_target_date
                else target_date
                if target_date is not None
                else journey.target_date
            )

            normalized_unit = rules.validate_unit(
                updated_unit,
                journey.tracking_method,
            )

            updated_start_date = start_date if start_date is not None else journey.start_date
            if updated_start_date != journey.start_date and journey.status != JourneyStatus.PLANNED:
                raise JourneyHistoryConflict("The start date is set when the journey starts.")
            if (
                updated_start_date != journey.start_date
                or updated_target_date != journey.target_date
            ):
                rules.validate_journey_dates(updated_start_date, updated_target_date)
            quick_adds = (
                rules.validate_quick_add_values(quick_add_values, journey.tracking_method)
                if quick_add_values is not None
                else None
            )
            if chapter_blueprint is not None:
                chapter_blueprint = chapter_blueprint.strip()
                if journey.chapter_mode != CountChapterMode.REPEATING or not chapter_blueprint:
                    raise ValidationError("chapter_blueprint", "Provide a repeating chapter title.")
            chapters = []
            for chapter_id, name in (chapter_titles or {}).items():
                chapter = self._milestones.get_by_id(chapter_id)
                rules.validate_milestone_belongs_to_journey(chapter, journey)
                chapter_title = rules.validate_milestone_name(name)
                if chapter_title != chapter.name:
                    if chapter.is_completed:
                        raise JourneyHistoryConflict(
                            "Remove the recorded chapter log before changing its title."
                        )
                    chapters.append((chapter, chapter_title))

            changes_measurement = (
                (target_value is not None and target_value != journey.target_value)
                or ((unit is not None or clear_unit) and normalized_unit != journey.unit)
                or updated_start_date != journey.start_date
                or updated_target_date != journey.target_date
                or (
                    chapter_blueprint is not None and chapter_blueprint != journey.chapter_blueprint
                )
            )
            if changes_measurement and self._events.has_history(journey.id):
                if normalized_unit != journey.unit or (
                    chapter_blueprint is not None and chapter_blueprint != journey.chapter_blueprint
                ):
                    raise JourneyHistoryConflict(
                        "Remove the logs before changing their unit or repeating chapter title."
                    )
                if confirm_history_impact is False:
                    raise JourneyHistoryConflict(
                        "Review how this change affects recorded checkpoints."
                    )

            try:
                updated = self._journeys.update(
                    journey.id,
                    name=normalized_name,
                    description=(description if description is not None else journey.description),
                    target_value=target_value,
                    unit=normalized_unit if unit is not None else None,
                    clear_unit=clear_unit,
                    target_date=target_date,
                    clear_target_date=clear_target_date,
                    category=category,
                    start_date=start_date,
                    quick_add_values=quick_adds,
                    chapter_blueprint=chapter_blueprint,
                )
            except sqlite3.IntegrityError as exc:
                if is_journey_name_conflict(exc):
                    raise DuplicateJourneyName(normalized_name) from exc
                raise

            for chapter, chapter_title in chapters:
                self._milestones.update(chapter.id, name=chapter_title)

            if (
                updated.target_value != journey.target_value
                or updated.target_date != journey.target_date
                or updated.start_date != journey.start_date
                or chapters
            ):
                updated = self._compilation.compile(updated)
            return updated

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def start(self, name_or_id: str | int) -> Journey:
        """Start the journey on the action's calendar day."""
        with self._transaction_manager():
            journey = self._require_status(name_or_id, JourneyStatus.PLANNED, JourneyStatus.ACTIVE)
            started_at = rules.lifecycle_timestamp(self._clock())
            updated = self._journeys.update(
                journey.id,
                status=JourneyStatus.ACTIVE,
                started_at=started_at,
                start_date=started_at.date(),
            )
            return self._compilation.compile(updated)

    def restart(self, name_or_id: str | int) -> Journey:
        """Plan a new run from a completed journey's current configuration."""
        with self._transaction_manager():
            source = self._get_journey(name_or_id)
            if not source.is_completed:
                raise JourneyRestartUnavailable()
            runs = self._journeys.list_restart_group(source.run_group_id)
            if any(not run.is_completed for run in runs):
                raise JourneyRestartUnavailable("Complete the unfinished run to open the next one.")
            if source.run_number is None:
                self._journeys.number_original_run(source.id)
            created_at = self._clock()

            journey = self._journeys.create(
                name=source.name,
                description=source.description,
                tracking_method=source.tracking_method,
                target_value=source.target_value,
                unit=source.unit,
                start_date=created_at.date(),
                target_date=source.target_date,
                category=source.category,
                quick_add_values=source.quick_add_values,
                chapter_mode=source.chapter_mode,
                chapter_blueprint=source.chapter_blueprint,
                status=JourneyStatus.PLANNED,
                restart_group_id=source.run_group_id,
                run_number=max(run.run_number or 1 for run in runs) + 1,
            )

            milestone_ids: dict[int, int] = {}
            for milestone in self._milestones.list_for_journey(source.id):
                copied = self._milestones.create(
                    journey_id=journey.id,
                    name=milestone.name,
                    description=milestone.description,
                    position=milestone.position,
                    target_value=milestone.target_value,
                    unit=milestone.unit,
                )
                milestone_ids[milestone.id] = copied.id

            for definition in self._achievements.list_for_journey(source.id):
                criterion = definition.criterion
                if isinstance(criterion, CatalogCriterion):
                    criterion = replace(
                        criterion,
                        chapter_ids=tuple(
                            milestone_ids[chapter_id] for chapter_id in criterion.chapter_ids
                        ),
                    )
                self._achievements.create(
                    journey_id=journey.id,
                    title=definition.title,
                    description=definition.description,
                    criterion=criterion,
                    created_at=created_at,
                    stone=definition.stone,
                    position=definition.position,
                )

            return self._compilation.compile(journey)

    def pause(self, name_or_id: str | int) -> Journey:
        """Pause an active journey and start an interval for its calendar."""
        with self._transaction_manager():
            journey = self._require_status(name_or_id, JourneyStatus.ACTIVE, JourneyStatus.PAUSED)
            self._pauses.pause(journey.id, rules.lifecycle_timestamp(self._clock()))
            return self._journeys.update(journey.id, status=JourneyStatus.PAUSED)

    def resume(self, name_or_id: str | int) -> Journey:
        """Close the current pause and resume active progress."""
        with self._transaction_manager():
            journey = self._require_status(name_or_id, JourneyStatus.PAUSED, JourneyStatus.ACTIVE)
            self._pauses.resume(journey.id, rules.lifecycle_timestamp(self._clock()))
            updated = self._journeys.update(journey.id, status=JourneyStatus.ACTIVE)
            return self._compilation.compile(updated, update_completion=False)

    def archive(self, name_or_id: str | int) -> Journey:
        """Archive a started journey, opening a pause if it was active."""
        with self._transaction_manager():
            journey = self._get_journey(name_or_id)
            rules.validate_lifecycle_transition(journey.status, JourneyStatus.ARCHIVED)
            if journey.is_active:
                self._pauses.pause(journey.id, rules.lifecycle_timestamp(self._clock()))
            return self._journeys.archive(journey.id)

    def reopen(self, name_or_id: str | int) -> Journey:
        """Restore an archive to Completed or Paused without changing rewards."""
        with self._transaction_manager():
            journey = self._get_journey(name_or_id)
            if not journey.is_archived:
                raise InvalidLifecycleTransition(journey.status.value, JourneyStatus.PAUSED.value)
            restored = (
                JourneyStatus.COMPLETED
                if journey.archived_from_status == JourneyStatus.COMPLETED
                else JourneyStatus.PAUSED
            )
            return self._journeys.restore(journey.id, restored)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def refresh_achievements(self, name_or_id: str | int) -> None:
        """Explicit clock trigger for a closed week or a rolling completion window."""
        with self._transaction_manager():
            journey = self._get_journey(name_or_id)
            self._ensure_not_archived(journey)
            self._compilation.compile(journey)

    def _get_journey(
        self,
        name_or_id: str | int,
    ) -> Journey:
        """Resolve a journey identifier."""
        if isinstance(name_or_id, int):
            return self._journeys.get_by_id(name_or_id)

        normalized = name_or_id.strip()

        if not normalized:
            raise ValidationError("journey", "Journey name or ID must not be empty.")

        if normalized.isdigit():
            return self._journeys.get_by_id(int(normalized))

        return self._journeys.get_by_name(normalized)

    def _require_status(
        self, name_or_id: str | int, expected: JourneyStatus, requested: JourneyStatus
    ) -> Journey:
        journey = self._get_journey(name_or_id)
        if journey.status != expected:
            raise InvalidLifecycleTransition(journey.status.value, requested.value)
        return journey

    @staticmethod
    def _ensure_not_archived(journey: Journey) -> None:
        """Reject modifications to archived journeys."""
        if journey.status == JourneyStatus.ARCHIVED:
            raise JourneyArchived(journey.name)

    @staticmethod
    def _validate_milestone_names(
        milestone_names: list[str] | None,
    ) -> list[str]:
        """Validate and normalize initial milestone names."""
        if not milestone_names:
            return []

        normalized: list[str] = []

        for name in milestone_names:
            normalized.append(rules.validate_milestone_name(name))

        return normalized

    @staticmethod
    def _validate_achievements(
        achievements: list[AchievementDraft | CatalogAchievementDraft] | None,
        *,
        target_value: float,
        tracking_method: TrackingMethod,
    ) -> list[AchievementDraft | CatalogAchievementDraft]:
        if not achievements:
            return []
        normalized: list[AchievementDraft | CatalogAchievementDraft] = []
        for achievement in achievements:
            if isinstance(achievement, CatalogAchievementDraft):
                title, description = rules.validate_achievement_text(
                    achievement.title, achievement.description
                )
                normalized.append(replace(achievement, title=title, description=description))
                continue
            title, description = rules.validate_achievement(
                title=achievement.title,
                description=achievement.description,
                condition=achievement.condition,
                threshold=achievement.threshold,
                target_value=target_value,
                tracking_method=tracking_method,
            )
            normalized.append(
                AchievementDraft(
                    title=title,
                    description=description,
                    condition=achievement.condition,
                    threshold=achievement.threshold,
                    stone=achievement.stone,
                )
            )
        return normalized
