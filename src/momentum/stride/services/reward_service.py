"""Compile and reconcile a Stride journey inside its source write transaction."""

from collections.abc import Callable
from datetime import datetime
from decimal import Decimal

from momentum.moments.domain.models import MomentPosting, MomentSource
from momentum.moments.services.moments_service import MomentsService
from momentum.stride.domain.enums import JourneyStatus
from momentum.stride.domain.journey_compiler import (
    CompiledReward,
    JourneyCompiler,
    effective_target,
    log_order,
    needs_append_evaluation,
    progress_value,
    uses_named_chapters,
)
from momentum.stride.domain.models import Journey, ProgressEvent
from momentum.stride.domain.rules import lifecycle_timestamp
from momentum.stride.repositories.achievement_repository import AchievementRepository
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import JourneyRepository
from momentum.stride.repositories.milestone_repository import MilestoneRepository
from momentum.stride.repositories.progress_repository import ProgressRepository


class JourneyCompilationService:
    def __init__(
        self,
        moments: MomentsService,
        journeys: JourneyRepository,
        achievements: AchievementRepository,
        milestones: MilestoneRepository,
        events: ProgressRepository,
        pauses: JourneyPauseRepository,
        clock: Callable[[], datetime],
        calendar_clock: Callable[[], datetime],
    ) -> None:
        self._moments = moments
        self._journeys = journeys
        self._achievements = achievements
        self._milestones = milestones
        self._events = events
        self._pauses = pauses
        self._clock = clock
        self._calendar_clock = calendar_clock

    def compile(
        self,
        journey: Journey,
        *,
        new_event: ProgressEvent | None = None,
        update_completion: bool = True,
    ) -> Journey:
        """Append in order or reconcile the full history after a correction or plan change."""
        appended = None
        previous_total = Decimal(0)
        chapters = (
            self._milestones.list_for_journey(journey.id) if uses_named_chapters(journey) else []
        )
        checkpoint = self._events.compilation_checkpoint(journey.id) if new_event else None
        if checkpoint is not None and new_event is not None:
            last_event_id, previous_total = checkpoint
            previous = self._events.get_by_id(last_event_id) if last_event_id is not None else None
            if progress_value(journey, previous_total) < effective_target(
                journey, len(chapters)
            ) and (previous is None or log_order(previous) < log_order(new_event)):
                appended = new_event

        definitions = self._achievements.list_for_journey(journey.id)
        if appended is not None:
            definitions = [
                definition for definition in definitions if needs_append_evaluation(definition)
            ]
        events = (
            [appended]
            if appended is not None and not definitions
            else self._events.list_for_journey(journey.id)
        )
        now = self._calendar_clock()
        compiler = JourneyCompiler(
            journey,
            chapters,
            events,
            now.date(),
            appended=appended,
            previous_total=previous_total,
            pauses=self._pauses.list_for_journey(journey.id),
        )
        if update_completion:
            was_paused = journey.is_paused
            journey = self._sync_completion(journey, compiler, now)
            if was_paused and journey.is_completed:
                # A correction can finish a paused journey and close its open interval.
                compiler = JourneyCompiler(
                    journey,
                    chapters,
                    events,
                    now.date(),
                    pauses=self._pauses.list_for_journey(journey.id),
                )

        result = compiler.compile(journey, definitions)
        self._achievements.save_progress(result.achievements)
        prefix = f"journey:{journey.id}:"
        desired = {f"{prefix}{reward.key[0]}:{reward.key[1]}": reward for reward in result.rewards}
        if appended is None:
            latest = {
                p.entitlement_key: p for p in self._moments.latest_for_source("stride", prefix)
            }
        else:
            keys = dict.fromkeys(
                [
                    *desired,
                    f"{prefix}journey:{journey.id}",
                    *(f"{prefix}journey_achievement:{definition.id}" for definition in definitions),
                ]
            )
            latest = {
                key: posting
                for key in keys
                if (posting := self._moments.latest("stride", key)) is not None
            }

        stamp = self._clock()
        for key, posting in latest.items():
            if key not in desired and posting.amount > 0:
                self._moments.reverse(posting.id, effective_at=stamp)

        achievement_postings: dict[int, int] = {}
        for key, reward in desired.items():
            posting = self._reconcile(key, reward, latest.get(key), stamp)
            if reward.key[0] == "journey_achievement":
                achievement_postings[reward.key[1]] = posting.id

        for definition in definitions:
            posting_id = achievement_postings.get(definition.id)
            if posting_id != definition.moment_transaction_id:
                self._achievements.link_posting(definition.id, posting_id)
        self._events.save_compilation_checkpoint(journey.id, result.last_event_id, result.total)
        return journey

    def _sync_completion(
        self,
        journey: Journey,
        compiler: JourneyCompiler,
        now: datetime,
    ) -> Journey:
        if journey.status in (JourneyStatus.PLANNED, JourneyStatus.ARCHIVED):
            return journey
        final_event = compiler.completion_event()
        if final_event is None:
            if journey.is_completed and compiler.current_value < compiler.target:
                return self._journeys.update(journey.id, status=JourneyStatus.ACTIVE)
            return journey

        current_stamp = (
            journey.completed_at.isoformat() if journey.completed_at is not None else None
        )
        if (
            journey.completion_event_id != final_event.id
            or current_stamp != final_event.occurred_at.isoformat()
        ):
            if journey.is_paused:
                self._pauses.resume(journey.id, lifecycle_timestamp(now))
            return self._journeys.update(
                journey.id,
                status=JourneyStatus.COMPLETED,
                completed_at=final_event.occurred_at,
                completion_event_id=final_event.id,
            )
        return journey

    def _reconcile(
        self, key: str, reward: CompiledReward, latest: MomentPosting | None, stamp: datetime
    ) -> MomentPosting:
        if latest is None:
            source_type, source_id = reward.key
            return self._moments.award(
                source=MomentSource("stride", source_type, str(source_id)),
                entitlement_key=key,
                policy=reward.policy,
                effective_at=stamp,
            )
        if latest.amount > 0:
            if latest.policy == reward.policy:
                return latest
            latest = self._moments.reverse(latest.id, effective_at=stamp)
        return self._moments.reinstate(latest.id, policy=reward.policy, effective_at=stamp)
