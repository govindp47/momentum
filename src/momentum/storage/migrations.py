"""SQLite schema migrations for Momentum.

Migrations are versioned and applied in ascending order. Each migration is
executed atomically and recorded in ``schema_migrations`` only after the
migration succeeds.

New migrations must be appended to ``MIGRATIONS`` and must never modify an
already-applied migration.
"""

from __future__ import annotations

import logging
import sqlite3
from dataclasses import dataclass

logger = logging.getLogger(__name__)

_FRESH_DATABASE_GUIDANCE = "Set MOMENTUM_DATA_DIR to an empty directory and start Momentum again."


@dataclass(frozen=True, slots=True)
class Migration:
    """A single versioned database migration."""

    version: int
    description: str
    statements: tuple[str, ...]


MIGRATIONS: tuple[Migration, ...] = (
    Migration(
        version=19,
        description="Initial Momentum schema",
        statements=(
            # Ledger
            """
            CREATE TABLE tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE,
                cutoff_message TEXT NOT NULL,
                created_at TEXT NOT NULL,
                archived_at TEXT,
                category TEXT NOT NULL DEFAULT 'habits_discipline'
                    CHECK (category IN (
                        'health_fitness',
                        'learning_growth',
                        'career_work',
                        'personal_projects',
                        'reading_knowledge',
                        'mental_wellbeing',
                        'nutrition_self_care',
                        'relationships_social',
                        'home_responsibilities',
                        'habits_discipline'
                    ))
            )
            """,
            """
            CREATE UNIQUE INDEX idx_tasks_active_name
            ON tasks(name COLLATE NOCASE)
            WHERE archived_at IS NULL
            """,
            """
            CREATE TABLE daily_entries (
                task_id INTEGER NOT NULL
                    REFERENCES tasks(id),
                date TEXT NOT NULL,
                completed INTEGER NOT NULL
                    CHECK (completed IN (0, 1)),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (task_id, date)
            )
            """,
            """
            CREATE INDEX idx_daily_entries_date
            ON daily_entries(date)
            """,
            # Authentication
            """
            CREATE TABLE auth_users (
                id            INTEGER PRIMARY KEY CHECK (id = 1),
                name          TEXT NOT NULL,
                username      TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                created_at    TEXT NOT NULL,
                updated_at    TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE auth_sessions (
                id                 INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id            INTEGER NOT NULL REFERENCES auth_users(id),
                session_token_hash TEXT NOT NULL UNIQUE,
                created_at         TEXT NOT NULL,
                last_seen_at       TEXT NOT NULL,
                expires_at         TEXT NOT NULL,
                revoked_at         TEXT,
                developer_mode     INTEGER NOT NULL DEFAULT 0
                                           CHECK (developer_mode IN (0, 1))
            )
            """,
            """
            CREATE INDEX idx_auth_sessions_user
            ON auth_sessions(user_id)
            """,
            """
            CREATE INDEX idx_auth_sessions_expiry
            ON auth_sessions(expires_at)
            """,
            # Diagnostics
            """
            CREATE TABLE frontend_error_events (
                id               INTEGER PRIMARY KEY AUTOINCREMENT,
                event_id         TEXT NOT NULL,
                timestamp        TEXT NOT NULL,
                fingerprint      TEXT NOT NULL,
                level            TEXT NOT NULL CHECK (level IN ('error', 'warning')),
                source           TEXT NOT NULL,
                error_name       TEXT,
                message          TEXT NOT NULL,
                route            TEXT,
                url              TEXT,
                component        TEXT,
                operation        TEXT,
                stack            TEXT,
                component_stack  TEXT,
                cause            TEXT,
                filename         TEXT,
                error_lineno     INTEGER,
                error_colno      INTEGER,
                http_method      TEXT,
                endpoint         TEXT,
                status_code      INTEGER,
                app_version      TEXT NOT NULL,
                user_agent       TEXT NOT NULL,
                viewport_width   INTEGER NOT NULL,
                viewport_height  INTEGER NOT NULL,
                online_status    INTEGER NOT NULL CHECK (online_status IN (0, 1)),
                metadata_json    TEXT,
                created_at       TEXT NOT NULL
            )
            """,
            """
            CREATE INDEX idx_frontend_errors_timestamp
            ON frontend_error_events(timestamp)
            """,
            """
            CREATE INDEX idx_frontend_errors_fingerprint
            ON frontend_error_events(fingerprint)
            """,
            """
            CREATE INDEX idx_frontend_errors_source
            ON frontend_error_events(source)
            """,
            """
            CREATE TABLE backend_log_events (
                id                  INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp           TEXT NOT NULL,
                level               TEXT NOT NULL CHECK (
                    level IN ('WARNING', 'ERROR', 'CRITICAL')
                ),
                logger_name         TEXT NOT NULL,
                source              TEXT NOT NULL,
                fingerprint         TEXT NOT NULL,
                request_id          TEXT,
                method              TEXT,
                path                TEXT,
                route               TEXT,
                status_code         INTEGER,
                operation           TEXT,
                component           TEXT,
                module              TEXT NOT NULL,
                function            TEXT NOT NULL,
                exception_type      TEXT,
                message             TEXT NOT NULL,
                traceback           TEXT,
                application_version TEXT NOT NULL,
                environment         TEXT NOT NULL,
                process_id          INTEGER NOT NULL,
                thread_id           INTEGER NOT NULL,
                python_version      TEXT NOT NULL,
                metadata_json       TEXT,
                created_at          TEXT NOT NULL
            )
            """,
            """
            CREATE INDEX idx_backend_log_events_timestamp
            ON backend_log_events(timestamp)
            """,
            """
            CREATE INDEX idx_backend_log_events_fingerprint
            ON backend_log_events(fingerprint)
            """,
            """
            CREATE INDEX idx_backend_log_events_request_id
            ON backend_log_events(request_id)
            """,
            """
            CREATE INDEX idx_backend_log_events_level
            ON backend_log_events(level)
            """,
            # Moments
            """
            CREATE TABLE moment_transactions (
                id              INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
                kind            TEXT NOT NULL CHECK (kind IN ('award', 'reversal', 'reinstatement')),
                source_context  TEXT NOT NULL CHECK (length(trim(source_context)) > 0),
                source_type     TEXT NOT NULL CHECK (length(trim(source_type)) > 0),
                source_id       TEXT NOT NULL CHECK (length(trim(source_id)) > 0),
                entitlement_key TEXT NOT NULL CHECK (length(trim(entitlement_key)) > 0),
                reason          TEXT NOT NULL CHECK (length(trim(reason)) > 0),
                policy_version  INTEGER NOT NULL CHECK (typeof(policy_version) = 'integer' AND policy_version > 0),
                base_amount     INTEGER NOT NULL CHECK (typeof(base_amount) = 'integer' AND base_amount > 0),
                boost_bps       INTEGER NOT NULL CHECK (typeof(boost_bps) = 'integer' AND boost_bps > 0),
                amount          INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount != 0),
                effective_at    TEXT NOT NULL,
                recorded_at     TEXT NOT NULL,
                reverses_id     INTEGER UNIQUE REFERENCES moment_transactions(id),
                CHECK ((kind = 'award') = (reverses_id IS NULL)),
                CHECK ((kind = 'reversal') = (amount < 0)),
                CHECK (typeof(base_amount * boost_bps + 5000) = 'integer'),
                CHECK (abs(amount) = (base_amount * boost_bps + 5000) / 10000)
            )
            """,
            """
            CREATE UNIQUE INDEX idx_moments_initial_award
            ON moment_transactions(source_context, entitlement_key) WHERE kind = 'award'
            """,
            """
            CREATE INDEX idx_moment_entitlement_history
            ON moment_transactions(source_context, entitlement_key, id DESC)
            """,
            """
            CREATE TRIGGER protect_moment_update BEFORE UPDATE ON moment_transactions
            BEGIN SELECT RAISE(ABORT, 'Moments postings are immutable'); END
            """,
            """
            CREATE TRIGGER protect_moment_delete BEFORE DELETE ON moment_transactions
            BEGIN SELECT RAISE(ABORT, 'Moments postings are immutable'); END
            """,
            """
            CREATE TRIGGER protect_moment_replacement BEFORE INSERT ON moment_transactions
            WHEN EXISTS (SELECT 1 FROM moment_transactions WHERE id = NEW.id)
              OR EXISTS (SELECT 1 FROM moment_transactions WHERE reverses_id = NEW.reverses_id)
              OR (NEW.kind = 'award' AND EXISTS (
                  SELECT 1 FROM moment_transactions WHERE kind = 'award'
                    AND source_context = NEW.source_context AND entitlement_key = NEW.entitlement_key
              ))
            BEGIN SELECT RAISE(ABORT, 'Moments postings are immutable'); END
            """,
            """
            CREATE TRIGGER validate_moment_correction BEFORE INSERT ON moment_transactions
            WHEN NEW.reverses_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM moment_transactions p
                WHERE p.id = NEW.reverses_id
                  AND p.source_context = NEW.source_context AND p.source_type = NEW.source_type
                  AND p.source_id = NEW.source_id AND p.entitlement_key = NEW.entitlement_key
                  AND p.reason = NEW.reason AND p.policy_version = NEW.policy_version
                  AND p.base_amount = NEW.base_amount
                  AND ((p.amount = -NEW.amount AND p.boost_bps = NEW.boost_bps)
                       OR (NEW.kind = 'reinstatement' AND NEW.source_context = 'stride'
                           AND p.kind = 'reversal'))
            )
            BEGIN SELECT RAISE(ABORT, 'Invalid Moments correction'); END
            """,
            # Stride
            """
            CREATE TABLE journeys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE,
                description TEXT NOT NULL DEFAULT '',
                tracking_method TEXT NOT NULL
                    CHECK (tracking_method IN ('milestone', 'count', 'quantity', 'duration')),
                target_value REAL NOT NULL CHECK (target_value > 0),
                unit TEXT,
                status TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('planned', 'active', 'paused', 'completed', 'archived')),
                start_date TEXT NOT NULL,
                target_date TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                archived_from_status TEXT
                    CHECK (archived_from_status IN ('active', 'paused', 'completed')),
                category TEXT NOT NULL DEFAULT 'creative_projects'
                    CHECK (category IN (
                        'health_fitness', 'mind_wellbeing', 'learning_skills', 'career_business',
                        'money_finance', 'relationships_family', 'home_lifestyle',
                        'creative_projects', 'travel_adventure', 'community_contribution'
                    )),
                quick_add_values TEXT NOT NULL DEFAULT '[]',
                chapter_mode TEXT CHECK (chapter_mode IN ('individual', 'repeating')),
                chapter_blueprint TEXT,
                boost_policy_version INTEGER NOT NULL DEFAULT 1
                    CHECK (typeof(boost_policy_version) = 'integer' AND boost_policy_version > 0),
                completed_at TEXT,
                completion_event_id INTEGER REFERENCES progress_events(id) ON DELETE SET NULL,
                started_at TEXT,
                restart_group_id INTEGER CHECK (restart_group_id > 0 AND restart_group_id < id),
                run_number INTEGER,
                CHECK (status != 'planned' OR started_at IS NULL),
                CHECK (
                    (restart_group_id IS NULL AND run_number IS NULL)
                    OR (restart_group_id IS NULL AND run_number IS 1)
                    OR (restart_group_id IS NOT NULL
                        AND typeof(run_number) = 'integer' AND run_number >= 2)
                )
            )
            """,
            "CREATE INDEX idx_journeys_name ON journeys(name)",
            "CREATE INDEX idx_journeys_status ON journeys(status)",
            "CREATE INDEX idx_journeys_target_date ON journeys(target_date)",
            """
            CREATE INDEX idx_journeys_completion_event ON journeys(completion_event_id)
            WHERE completion_event_id IS NOT NULL
            """,
            """
            CREATE INDEX idx_journeys_restart_group ON journeys(restart_group_id)
            WHERE restart_group_id IS NOT NULL
            """,
            """
            CREATE UNIQUE INDEX idx_journeys_run_number
            ON journeys(COALESCE(restart_group_id, id), run_number)
            WHERE run_number IS NOT NULL
            """,
            """
            CREATE TRIGGER enforce_journey_name_on_insert BEFORE INSERT ON journeys
            WHEN EXISTS (
                SELECT 1 FROM journeys AS j WHERE j.name = NEW.name
                    AND COALESCE(j.restart_group_id, j.id) != COALESCE(NEW.restart_group_id, NEW.id)
            )
            BEGIN SELECT RAISE(ABORT, 'Journey name belongs to another group'); END
            """,
            """
            CREATE TRIGGER enforce_journey_name_on_update
            BEFORE UPDATE OF name, restart_group_id ON journeys
            WHEN EXISTS (
                SELECT 1 FROM journeys AS j WHERE j.name = NEW.name AND j.id != OLD.id
                    AND COALESCE(j.restart_group_id, j.id) != COALESCE(NEW.restart_group_id, NEW.id)
            )
            BEGIN SELECT RAISE(ABORT, 'Journey name belongs to another group'); END
            """,
            """
            CREATE TABLE milestones (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                journey_id    INTEGER NOT NULL,
                name          TEXT NOT NULL,
                description   TEXT NOT NULL DEFAULT '',
                position      INTEGER NOT NULL CHECK (position >= 0),
                target_value  REAL,
                unit          TEXT,
                status        TEXT NOT NULL DEFAULT 'pending'
                                  CHECK (
                                      status IN (
                                          'pending',
                                          'completed'
                                      )
                                  ),
                created_at    TEXT NOT NULL,
                completed_at  TEXT,

                FOREIGN KEY (journey_id)
                    REFERENCES journeys(id)
                    ON DELETE CASCADE,

                UNIQUE (journey_id, id),

                UNIQUE (journey_id, position)
            )
            """,
            """
            CREATE INDEX idx_milestones_journey
            ON milestones(journey_id, position)
            """,
            """
            CREATE INDEX idx_milestones_status
            ON milestones(journey_id, status)
            """,
            """
            CREATE TABLE progress_events (
                id               INTEGER PRIMARY KEY AUTOINCREMENT,
                journey_id       INTEGER NOT NULL,
                milestone_id     INTEGER,
                event_type       TEXT NOT NULL CHECK (
                    event_type IN (
                        'progress',
                        'milestone_completed'
                    )
                ),
                value            REAL,
                duration_seconds INTEGER,
                occurred_at      TEXT NOT NULL,
                note             TEXT,
                created_at       TEXT NOT NULL,

                FOREIGN KEY (journey_id)
                    REFERENCES journeys(id)
                    ON DELETE CASCADE,

                FOREIGN KEY (milestone_id, journey_id)
                    REFERENCES milestones(id, journey_id)
                    ON DELETE SET NULL,

                CHECK (
                    value IS NOT NULL
                    OR duration_seconds IS NOT NULL
                ),

                CHECK (
                    value IS NULL
                    OR value > 0
                ),

                CHECK (
                    duration_seconds IS NULL
                    OR duration_seconds > 0
                ),

                CHECK (
                    event_type != 'milestone_completed'
                    OR milestone_id IS NOT NULL
                )
            )
            """,
            """
            CREATE INDEX idx_progress_events_journey
            ON progress_events(journey_id, occurred_at)
            """,
            """
            CREATE INDEX idx_progress_events_milestone
            ON progress_events(milestone_id)
            """,
            """
            CREATE INDEX idx_progress_events_occurred_at
            ON progress_events(occurred_at)
            """,
            """
            CREATE TABLE journey_achievements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                stone TEXT NOT NULL CHECK (stone IN (
                    'lodestar', 'crucible', 'verdure', 'tidemark', 'emberwake', 'concord'
                )),
                position INTEGER NOT NULL CHECK (position >= 0),
                created_at TEXT NOT NULL,
                criterion TEXT NOT NULL CHECK (
                    json_valid(criterion) AND json_type(criterion, '$.version') IS 'integer'
                    AND json_extract(criterion, '$.version') > 0
                    AND json_type(criterion, '$.kind') IS 'text'
                    AND length(trim(json_extract(criterion, '$.kind'))) > 0
                    AND (json_extract(criterion, '$.version') != 1 OR (
                        json_extract(criterion, '$.kind') IN ('total_progress', 'single_log', 'streak_days')
                        AND COALESCE(json_type(criterion, '$.threshold') IN ('real','integer'), 0)
                        AND json_extract(criterion, '$.threshold') > 0
                    ))
                ),
                progress TEXT NOT NULL DEFAULT '{"version":1,"value":0}' CHECK (
                    json_valid(progress) AND json_type(progress, '$.version') IS 'integer'
                    AND json_extract(progress, '$.version') > 0
                    AND (json_extract(progress, '$.version') != 1 OR (
                        COALESCE(json_type(progress, '$.value') IN ('real','integer'), 0)
                        AND json_extract(progress, '$.value') >= 0
                    ))
                ),
                completed_at TEXT,
                completion_event_id INTEGER REFERENCES progress_events(id) ON DELETE SET NULL,
                moment_transaction_id INTEGER UNIQUE REFERENCES moment_transactions(id),
                CHECK (completion_event_id IS NULL OR completed_at IS NOT NULL),
                UNIQUE (journey_id, position)
            )
            """,
            """
            CREATE INDEX idx_journey_achievements_journey ON journey_achievements(journey_id, position)
            """,
            """
            CREATE INDEX idx_journey_achievements_completion_event ON journey_achievements(completion_event_id)
            WHERE completion_event_id IS NOT NULL
            """,
            """
            CREATE TABLE stride_journey_pauses (
                id INTEGER PRIMARY KEY,
                journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
                paused_at TEXT NOT NULL CHECK (julianday(paused_at) IS NOT NULL),
                resumed_at TEXT CHECK (resumed_at IS NULL OR julianday(resumed_at) IS NOT NULL)
            )
            """,
            """
            CREATE INDEX idx_stride_journey_pauses ON stride_journey_pauses(journey_id, id)
            """,
            """
            CREATE UNIQUE INDEX idx_stride_journey_open_pause
            ON stride_journey_pauses(journey_id) WHERE resumed_at IS NULL
            """,
            """
            CREATE TABLE stride_progress_operations (
                operation_id TEXT PRIMARY KEY NOT NULL,
                request_digest TEXT NOT NULL,
                event_id INTEGER UNIQUE REFERENCES progress_events(id) ON DELETE SET NULL
            )
            """,
            """
            CREATE TABLE stride_journey_compilations (
                journey_id INTEGER PRIMARY KEY REFERENCES journeys(id) ON DELETE CASCADE,
                last_event_id INTEGER REFERENCES progress_events(id) ON DELETE SET NULL,
                total TEXT NOT NULL
            )
            """,
            """
            CREATE INDEX idx_stride_compilation_event ON stride_journey_compilations(last_event_id)
            WHERE last_event_id IS NOT NULL
            """,
        ),
    ),
)


def _validate_migrations() -> None:
    """Validate the migration definitions before applying them."""
    versions = [migration.version for migration in MIGRATIONS]

    if any(version <= 0 for version in versions):
        raise RuntimeError("Migration versions must be positive integers.")

    if len(versions) != len(set(versions)):
        raise RuntimeError("Duplicate migration version detected.")

    if versions != sorted(versions):
        raise RuntimeError("Migrations must be declared in ascending version order.")


def _ensure_migration_table(conn: sqlite3.Connection) -> None:
    """Create the migration metadata table if it does not exist."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version     INTEGER PRIMARY KEY,
            description TEXT NOT NULL,
            applied_at  TEXT NOT NULL
        )
        """
    )


def _applied_versions(conn: sqlite3.Connection) -> set[int]:
    """Return all migration versions already applied."""
    metadata_exists = conn.execute(
        "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'schema_migrations'"
    ).fetchone()
    if metadata_exists is None:
        return set()

    return {int(row[0]) for row in conn.execute("SELECT version FROM schema_migrations")}


def _validate_applied_versions(
    applied: set[int],
) -> None:
    """Reject migration versions unknown to the application."""
    supported = {migration.version for migration in MIGRATIONS}

    unsupported = applied - supported

    if unsupported:
        versions = ", ".join(str(version) for version in sorted(unsupported))
        message = f"unsupported schema version: {versions}"
        if supported and min(unsupported) < min(supported):
            message = f"{message}. {_FRESH_DATABASE_GUIDANCE}"
        raise RuntimeError(message)


def run_migrations(conn: sqlite3.Connection) -> None:
    """Apply all pending migrations in version order.

    Each migration is executed inside its own transaction. A migration is
    recorded in ``schema_migrations`` only after its SQL has completed
    successfully.

    Raises:
        RuntimeError: If the migration definitions are invalid, an unsupported
            schema version is detected, or a migration fails.
    """
    _validate_migrations()
    applied = _applied_versions(conn)
    _validate_applied_versions(applied)

    for migration in MIGRATIONS:
        if migration.version in applied:
            continue

        logger.info(
            "Applying migration v%d: %s",
            migration.version,
            migration.description,
        )

        try:
            conn.execute("BEGIN IMMEDIATE")
            # Another API or CLI process may have upgraded while we waited for the writer lock.
            applied = _applied_versions(conn)
            _validate_applied_versions(applied)
            if migration.version in applied:
                conn.commit()
                continue
            if not applied:
                existing_object = conn.execute(
                    """SELECT 1 FROM sqlite_schema
                       WHERE name NOT GLOB 'sqlite_*' AND name != 'schema_migrations'
                       LIMIT 1"""
                ).fetchone()
                if existing_object is not None:
                    raise RuntimeError(
                        f"unsupported unversioned schema. {_FRESH_DATABASE_GUIDANCE}"
                    )
                _ensure_migration_table(conn)
            for statement in migration.statements:
                conn.execute(statement)
            conn.execute(
                """
                INSERT INTO schema_migrations (
                    version,
                    description,
                    applied_at
                )
                VALUES (?, ?, datetime('now'))
                """,
                (
                    migration.version,
                    migration.description,
                ),
            )
            conn.commit()

        except BaseException as exc:
            try:
                conn.rollback()
            except BaseException as rollback_error:
                exc.add_note(
                    f"Migration rollback also failed with {type(rollback_error).__name__}."
                )

            if isinstance(exc, sqlite3.Error):
                raise RuntimeError(f"Migration v{migration.version} failed: {exc}") from exc
            raise

        logger.info(
            "Migration v%d applied successfully.",
            migration.version,
        )
