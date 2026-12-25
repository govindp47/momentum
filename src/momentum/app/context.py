"""Application context and service construction."""

from __future__ import annotations

import sqlite3
from collections.abc import Callable, Generator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from functools import partial

from momentum.auth.repositories.auth_repository import AuthRepository
from momentum.auth.services.authentication_service import AuthenticationService
from momentum.config import AppConfig
from momentum.dashboard.service import DashboardService
from momentum.developer.repository import DatabaseInspectionRepository
from momentum.developer.service import DatabaseInspectionService
from momentum.frontend_telemetry.repository import FrontendTelemetryRepository
from momentum.frontend_telemetry.service import FrontendTelemetryService
from momentum.ledger.repositories.entry_repository import (
    EntryRepository as LedgerEntryRepository,
)
from momentum.ledger.repositories.task_repository import (
    TaskRepository as LedgerTaskRepository,
)
from momentum.ledger.services.stats_service import (
    StatsService as LedgerStatsService,
)
from momentum.ledger.services.task_service import (
    TaskService as LedgerTaskService,
)
from momentum.ledger.services.tracking_service import (
    TrackingService as LedgerTrackingService,
)
from momentum.moments.repositories.moments_repository import MomentsRepository
from momentum.moments.services.moments_service import MomentsService
from momentum.observability.repository import BackendTelemetryRepository
from momentum.observability.service import BackendTelemetryService
from momentum.storage.database import Database
from momentum.stride.repositories.achievement_repository import (
    AchievementRepository as StrideAchievementRepository,
)
from momentum.stride.repositories.journey_pause_repository import JourneyPauseRepository
from momentum.stride.repositories.journey_repository import (
    JourneyRepository as StrideJourneyRepository,
)
from momentum.stride.repositories.milestone_repository import (
    MilestoneRepository as StrideMilestoneRepository,
)
from momentum.stride.repositories.progress_repository import (
    ProgressRepository as StrideProgressRepository,
)
from momentum.stride.services.achievement_service import AchievementService
from momentum.stride.services.activity_service import ActivityService
from momentum.stride.services.export_service import ExportService
from momentum.stride.services.journey_service import JourneyService
from momentum.stride.services.milestone_service import MilestoneService
from momentum.stride.services.progress_service import ProgressService
from momentum.stride.services.reward_service import JourneyCompilationService
from momentum.stride.services.stats_service import (
    StatsService as StrideStatsService,
)


class AppContext:
    """Application-wide dependency context.

    Owns the application database and all application services created
    from that database connection.

    The context is shared by all delivery mechanisms, including the CLI
    and FastAPI application. Business logic remains inside domain services;
    this class only composes their dependencies.
    """

    def __init__(
        self,
        config: AppConfig,
        database: Database | None = None,
        *,
        stride_clock: Callable[[], datetime] = datetime.now,
        moments_clock: Callable[[], datetime] = partial(datetime.now, UTC),
    ) -> None:
        self.config = config

        if database is None:
            self.database = Database(config.db_path)
            self.database.connect()
            self._owns_database = True
        else:
            self.database = database
            self._owns_database = False

        connection = self.database.conn
        self.database_inspection_service = DatabaseInspectionService(
            DatabaseInspectionRepository(),
            self.database.read_snapshot,
        )

        self.moments_service = MomentsService(
            MomentsRepository(connection),
            self.database.require_transaction,
            clock=moments_clock,
        )

        auth_repository = AuthRepository(connection)
        self.authentication_service = AuthenticationService(
            auth_repository,
            self.database.transaction,
            developer_usernames=config.developer_usernames,
            session_lifetime=timedelta(days=config.auth_session_days),
            cookie_secure=config.auth_cookie_secure,
        )

        # repository instances and database connection.
        ledger_task_repository = LedgerTaskRepository(connection)
        ledger_entry_repository = LedgerEntryRepository(connection)

        stride_journey_repository = StrideJourneyRepository(connection)
        stride_pause_repository = JourneyPauseRepository(connection)
        stride_achievement_repository = StrideAchievementRepository(connection)
        stride_milestone_repository = StrideMilestoneRepository(connection)
        stride_progress_repository = StrideProgressRepository(connection)

        # LifeLedger services.
        self.ledger_task_service = LedgerTaskService(
            ledger_task_repository,
        )
        self.ledger_tracking_service = LedgerTrackingService(
            ledger_task_repository,
            ledger_entry_repository,
            self.database.transaction,
        )
        self.ledger_stats_service = LedgerStatsService(
            ledger_task_repository,
            ledger_entry_repository,
        )

        # Stride services.
        self.stride_stats_service = StrideStatsService(
            stride_journey_repository,
            stride_milestone_repository,
            stride_progress_repository,
            pause_history=stride_pause_repository.list_for_journey,
            clock=stride_clock,
        )
        # Reserve SQLite's writer before reading eligibility or an operation receipt.
        stride_write = partial(self.database.transaction, immediate=True)
        compilation = JourneyCompilationService(
            self.moments_service,
            stride_journey_repository,
            stride_achievement_repository,
            stride_milestone_repository,
            stride_progress_repository,
            stride_pause_repository,
            moments_clock,
            stride_clock,
        )
        self.stride_journey_service = JourneyService(
            stride_journey_repository,
            stride_milestone_repository,
            stride_progress_repository,
            stride_pause_repository,
            stride_write,
            stride_achievement_repository,
            compilation,
            stride_clock,
        )
        self.stride_milestone_service = MilestoneService(
            stride_milestone_repository,
            stride_journey_repository,
            stride_achievement_repository,
            compilation,
            stride_write,
        )
        self.stride_progress_service = ProgressService(
            stride_journey_repository,
            stride_milestone_repository,
            stride_progress_repository,
            stride_pause_repository,
            stride_write,
            compilation,
            stride_clock,
        )
        self.stride_achievement_service = AchievementService(
            stride_journey_repository,
            stride_progress_repository,
            self.stride_stats_service,
            stride_achievement_repository,
            self.database.transaction,
            self.moments_service,
            compilation,
        )
        self.stride_export_service = ExportService(
            stride_journey_repository,
            stride_milestone_repository,
            stride_progress_repository,
            stride_achievement_repository,
        )
        self.stride_activity_service = ActivityService(
            stride_journey_repository,
            stride_progress_repository,
            stride_milestone_repository,
            stride_achievement_repository,
            self.moments_service,
            self.database.transaction,
            self.stride_stats_service,
        )

        # Cross-domain application service.
        self.dashboard_service = DashboardService(
            self.ledger_stats_service,
            self.stride_journey_service,
            self.stride_stats_service,
        )

        # Frontend error telemetry (isolated — does not touch other services).
        frontend_telemetry_repository = FrontendTelemetryRepository(connection)
        self.frontend_telemetry_service = FrontendTelemetryService(
            frontend_telemetry_repository,
        )

        # Backend developer telemetry and inspection.
        self.backend_telemetry_repository = BackendTelemetryRepository(connection)
        self.backend_telemetry_service = BackendTelemetryService(
            self.backend_telemetry_repository,
        )

    @property
    def connection(self) -> sqlite3.Connection:
        """Return the active application database connection."""
        return self.database.conn

    def close(self) -> None:
        """Close the database if this context owns it."""
        if self._owns_database:
            self.database.close()

    def __enter__(self) -> AppContext:
        """Enter the application context."""
        return self

    def __exit__(
        self,
        exc_type: object,
        exc_value: object,
        traceback: object,
    ) -> None:
        """Close the application context."""
        try:
            self.close()
        except BaseException as close_error:
            if isinstance(exc_value, BaseException):
                exc_value.add_note(
                    f"Application context cleanup also failed with {type(close_error).__name__}."
                )
                return
            raise


@contextmanager
def app_context(config: AppConfig) -> Generator[AppContext, None, None]:
    """Provide an application context for one CLI command."""
    with AppContext(config) as context:
        yield context
