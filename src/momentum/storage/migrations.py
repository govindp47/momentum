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
from collections.abc import Callable
from dataclasses import dataclass

from momentum.storage.stride_achievements_v11 import backfill_stride_achievements_v11
from momentum.storage.stride_rewards_v14 import backfill_fractional_goals_v14

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Migration:
    """A single versioned database migration."""

    version: int
    description: str
    statements: tuple[str, ...]
    backfill: Callable[[sqlite3.Connection], None] | None = None
    rebuilds_referenced_tables: bool = False


# ── Migration definitions ─────────────────────────────────────────────────────
#
# IMPORTANT:
# - Never modify an existing migration after it has been released/applied.
# - Add new migrations at the end.
# - Each migration must be deterministic and safe to run exactly once.
#
# Momentum combines the schemas previously owned by LifeLedger and Stride.
# The combined database has one migration history and one schema_migrations
# table. Therefore the two former v1 migrations become one initial migration.
#

MIGRATIONS: tuple[Migration, ...] = (
    Migration(
        version=1,
        description="Initial Momentum schema",
        statements=(
            # -----------------------------------------------------------------
            # LifeLedger schema
            # -----------------------------------------------------------------
            """
            CREATE TABLE tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE,
                cutoff_message TEXT NOT NULL,
                created_at TEXT NOT NULL,
                archived_at TEXT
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
            # -----------------------------------------------------------------
            # Stride schema
            # -----------------------------------------------------------------
            """
            CREATE TABLE journeys (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                name            TEXT NOT NULL COLLATE NOCASE UNIQUE,
                description     TEXT NOT NULL DEFAULT '',
                tracking_method TEXT NOT NULL CHECK (
                    tracking_method IN (
                        'milestone',
                        'count',
                        'quantity',
                        'duration'
                    )
                ),
                target_value    REAL NOT NULL CHECK (target_value > 0),
                unit            TEXT,
                status          TEXT NOT NULL DEFAULT 'active'
                                    CHECK (
                                        status IN (
                                            'active',
                                            'paused',
                                            'completed',
                                            'archived'
                                        )
                                    ),
                start_date      TEXT NOT NULL,
                target_date     TEXT,
                created_at      TEXT NOT NULL,
                updated_at      TEXT NOT NULL
            )
            """,
            """
            CREATE INDEX idx_journeys_status
                ON journeys(status);
            """,
            """
            CREATE INDEX idx_journeys_target_date
                ON journeys(target_date);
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
                ON milestones(journey_id, position);
            """,
            """
            CREATE INDEX idx_milestones_status
                ON milestones(journey_id, status);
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
                ON progress_events(journey_id, occurred_at);
            """,
            """
            CREATE INDEX idx_progress_events_milestone
                ON progress_events(milestone_id);
            """,
            """
            CREATE INDEX idx_progress_events_occurred_at
                ON progress_events(occurred_at);
            """,
        ),
    ),
    Migration(
        version=2,
        description="Frontend error telemetry table",
        statements=(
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
        ),
    ),
    Migration(
        version=3,
        description="Backend warning and error telemetry table",
        statements=(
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
        ),
    ),
    Migration(
        version=4,
        description="Single-owner authentication and persistent sessions",
        statements=(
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
        ),
    ),
    Migration(
        version=5,
        description="Repair missing authentication owner timestamps",
        statements=(
            """
            UPDATE auth_users
            SET
                created_at = COALESCE(created_at, updated_at, '1970-01-01T00:00:00+00:00'),
                updated_at = COALESCE(updated_at, created_at, '1970-01-01T00:00:00+00:00')
            WHERE created_at IS NULL OR updated_at IS NULL
            """,
        ),
    ),
    Migration(
        version=6,
        description="Enforce authentication owner timestamp presence",
        statements=(
            """
            CREATE TRIGGER reject_auth_user_null_timestamps_on_insert
            BEFORE INSERT ON auth_users
            FOR EACH ROW
            WHEN NEW.created_at IS NULL OR NEW.updated_at IS NULL
            BEGIN
                SELECT RAISE(ABORT, 'auth_users timestamps cannot be null');
            END
            """,
            """
            CREATE TRIGGER reject_auth_user_null_timestamps_on_update
            BEFORE UPDATE OF created_at, updated_at ON auth_users
            FOR EACH ROW
            WHEN NEW.created_at IS NULL OR NEW.updated_at IS NULL
            BEGIN
                SELECT RAISE(ABORT, 'auth_users timestamps cannot be null');
            END
            """,
        ),
    ),
    Migration(
        version=7,
        description="Ledger commitment categories",
        statements=(
            # Existing commitments use the single documented legacy fallback.
            """
            ALTER TABLE tasks
            ADD COLUMN category TEXT NOT NULL DEFAULT 'habits_discipline'
                CHECK (
                    category IN (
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
                    )
                )
            """,
        ),
    ),
    Migration(
        version=8,
        description="Preserve journey state across archival",
        statements=(
            """
            ALTER TABLE journeys
            ADD COLUMN archived_from_status TEXT
                CHECK (
                    archived_from_status IN (
                        'active',
                        'paused',
                        'completed'
                    )
                )
            """,
            # Earlier schemas discarded the pre-archive state. Active is the
            # only safe fallback for those already-archived journeys.
            """
            UPDATE journeys
            SET archived_from_status = 'active'
            WHERE status = 'archived'
            """,
        ),
    ),
    Migration(
        version=9,
        description="Journey categories, logging presets, chapters, and custom achievements",
        statements=(
            """
            ALTER TABLE journeys
            ADD COLUMN category TEXT NOT NULL DEFAULT 'creative_projects'
                CHECK (
                    category IN (
                        'health_fitness',
                        'mind_wellbeing',
                        'learning_skills',
                        'career_business',
                        'money_finance',
                        'relationships_family',
                        'home_lifestyle',
                        'creative_projects',
                        'travel_adventure',
                        'community_contribution'
                    )
                )
            """,
            """
            ALTER TABLE journeys
            ADD COLUMN quick_add_values TEXT NOT NULL DEFAULT '[]'
            """,
            """
            ALTER TABLE journeys
            ADD COLUMN chapter_mode TEXT
                CHECK (chapter_mode IN ('individual', 'repeating'))
            """,
            """
            ALTER TABLE journeys
            ADD COLUMN chapter_blueprint TEXT
            """,
            # Existing count journeys remain immediately loggable and receive
            # a neutral repeated-chapter title. Other legacy methods retain
            # NULL chapter configuration.
            """
            UPDATE journeys
            SET
                chapter_mode = 'repeating',
                chapter_blueprint = 'Progress'
            WHERE tracking_method = 'count'
            """,
            """
            CREATE TABLE journey_achievements (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                journey_id  INTEGER NOT NULL,
                title       TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                condition   TEXT NOT NULL CHECK (
                    condition IN (
                        'total_progress',
                        'streak_days',
                        'single_log'
                    )
                ),
                threshold   REAL NOT NULL CHECK (threshold > 0),
                stone       TEXT NOT NULL CHECK (
                    stone IN (
                        'lodestar',
                        'crucible',
                        'verdure',
                        'tidemark',
                        'emberwake',
                        'concord'
                    )
                ),
                position    INTEGER NOT NULL CHECK (position >= 0),
                created_at  TEXT NOT NULL,

                FOREIGN KEY (journey_id)
                    REFERENCES journeys(id)
                    ON DELETE CASCADE,

                UNIQUE (journey_id, position)
            )
            """,
            """
            CREATE INDEX idx_journey_achievements_journey
            ON journey_achievements(journey_id, position)
            """,
        ),
    ),
    Migration(
        version=10,
        description="Append-only application-wide Moments postings",
        statements=(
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
            CREATE TRIGGER validate_moment_correction BEFORE INSERT ON moment_transactions
            WHEN NEW.reverses_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM moment_transactions p
                WHERE p.id = NEW.reverses_id AND p.amount = -NEW.amount
                  AND p.source_context = NEW.source_context AND p.source_type = NEW.source_type
                  AND p.source_id = NEW.source_id AND p.entitlement_key = NEW.entitlement_key
                  AND p.reason = NEW.reason AND p.policy_version = NEW.policy_version
                  AND p.base_amount = NEW.base_amount AND p.boost_bps = NEW.boost_bps
            )
            BEGIN SELECT RAISE(ABORT, 'Invalid Moments correction'); END
            """,
            """
            CREATE TRIGGER protect_moment_update BEFORE UPDATE ON moment_transactions
            BEGIN SELECT RAISE(ABORT, 'Moments postings are immutable'); END
            """,
            """
            CREATE TRIGGER protect_moment_delete BEFORE DELETE ON moment_transactions
            BEGIN SELECT RAISE(ABORT, 'Moments postings are immutable'); END
            """,
            # SQLite REPLACE can implicitly delete conflicting rows without firing DELETE triggers.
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
        ),
    ),
    Migration(
        version=11,
        description="Versioned Stride achievements and historical completion evidence",
        statements=(
            """ALTER TABLE journeys ADD COLUMN boost_policy_version INTEGER NOT NULL DEFAULT 1
               CHECK (typeof(boost_policy_version) = 'integer' AND boost_policy_version > 0)""",
            "ALTER TABLE journey_achievements RENAME TO journey_achievements_v9",
            "DROP INDEX idx_journey_achievements_journey",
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
                historical_completed_at TEXT,
                moment_transaction_id INTEGER UNIQUE REFERENCES moment_transactions(id),
                CHECK (completion_event_id IS NULL OR completed_at IS NOT NULL),
                UNIQUE (journey_id, position)
            )
            """,
            "CREATE INDEX idx_journey_achievements_journey ON journey_achievements(journey_id, position)",
            """CREATE INDEX idx_journey_achievements_completion_event ON journey_achievements(completion_event_id)
               WHERE completion_event_id IS NOT NULL""",
        ),
        backfill=backfill_stride_achievements_v11,
    ),
    Migration(
        version=12,
        description="Stride reward eligibility baseline and progress operation receipts",
        statements=(
            """CREATE INDEX idx_moment_entitlement_history
               ON moment_transactions(source_context, entitlement_key, id DESC)""",
            """CREATE TABLE stride_progress_operations (
                   operation_id TEXT PRIMARY KEY NOT NULL,
                   request_digest TEXT NOT NULL,
                   event_id INTEGER UNIQUE REFERENCES progress_events(id) ON DELETE SET NULL
               )""",
            """ALTER TABLE journeys ADD COLUMN historical_goal_met INTEGER NOT NULL DEFAULT 0
               CHECK (historical_goal_met IN (0, 1))""",
            """ALTER TABLE milestones ADD COLUMN historical_completion INTEGER NOT NULL DEFAULT 0
               CHECK (historical_completion IN (0, 1))""",
            """UPDATE milestones SET historical_completion = 1 WHERE status = 'completed'""",
            """UPDATE journey_achievements SET historical_completed_at = completed_at
               WHERE completed_at IS NOT NULL AND historical_completed_at IS NULL""",
            # Snapshot only goals already eligible at activation, including archived completions.
            """UPDATE journeys SET historical_goal_met = 1
               WHERE (status = 'completed' OR (status = 'archived' AND archived_from_status = 'completed'))
               AND CASE tracking_method
                   WHEN 'milestone' THEN
                       EXISTS (SELECT 1 FROM milestones WHERE journey_id = journeys.id)
                       AND NOT EXISTS (SELECT 1 FROM milestones
                                       WHERE journey_id = journeys.id AND status != 'completed')
                   WHEN 'duration' THEN
                       (SELECT COALESCE(SUM(duration_seconds), 0) / 3600.0 FROM progress_events
                        WHERE journey_id = journeys.id AND event_type = 'progress') >= target_value
                   ELSE
                       (SELECT COALESCE(SUM(value), 0) FROM progress_events
                        WHERE journey_id = journeys.id AND event_type = 'progress') >= target_value
                   END""",
        ),
    ),
    Migration(
        version=13,
        description="Effective lifecycle completion evidence for Stride finish criteria",
        statements=(
            "ALTER TABLE journeys ADD COLUMN completed_at TEXT",
            """ALTER TABLE journeys ADD COLUMN completion_event_id INTEGER
               REFERENCES progress_events(id) ON DELETE SET NULL""",
            """CREATE INDEX idx_journeys_completion_event ON journeys(completion_event_id)
               WHERE completion_event_id IS NOT NULL""",
        ),
    ),
    Migration(
        version=14,
        description="Reconcile chapter timestamps and fractional historical goals",
        statements=(
            """UPDATE milestones AS m
               SET completed_at = COALESCE((
                   SELECT e.occurred_at FROM progress_events AS e
                   WHERE e.milestone_id = m.id AND e.journey_id = m.journey_id
                     AND e.event_type = 'progress'
                   ORDER BY e.id DESC LIMIT 1
               ), m.completed_at)
               WHERE m.status = 'completed' AND m.journey_id IN (
                   SELECT id FROM journeys
                   WHERE tracking_method = 'count' AND chapter_mode = 'individual'
               )""",
        ),
        backfill=backfill_fractional_goals_v14,
    ),
    Migration(
        version=15,
        description="Stride chronological reward reconciliation",
        statements=(
            """CREATE TABLE stride_journey_compilations (
                   journey_id INTEGER PRIMARY KEY REFERENCES journeys(id) ON DELETE CASCADE,
                   last_event_id INTEGER REFERENCES progress_events(id) ON DELETE SET NULL,
                   total TEXT NOT NULL
               )""",
            """CREATE INDEX idx_stride_compilation_event ON stride_journey_compilations(last_event_id)
               WHERE last_event_id IS NOT NULL""",
            """ALTER TABLE progress_events ADD COLUMN historical_chapter_reward INTEGER NOT NULL
               DEFAULT 0 CHECK (historical_chapter_reward IN (0, 1))""",
            """UPDATE progress_events AS e SET historical_chapter_reward = 1
               WHERE e.event_type = 'progress' AND e.milestone_id IS NULL
                 AND EXISTS (SELECT 1 FROM journeys AS j WHERE j.id = e.journey_id
                             AND j.tracking_method = 'count' AND j.chapter_mode IS NOT 'individual')
                 AND NOT EXISTS (
                     SELECT 1 FROM moment_transactions AS m WHERE m.source_context = 'stride'
                       AND m.entitlement_key = 'journey:' || e.journey_id || ':progress_event:' || e.id
                 )""",
            "DROP TRIGGER validate_moment_correction",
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
        ),
    ),
    Migration(
        version=16,
        description="Stride journey start and pause history",
        rebuilds_referenced_tables=True,
        statements=(
            """
            CREATE TABLE journeys_v16 (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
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
                historical_goal_met INTEGER NOT NULL DEFAULT 0
                    CHECK (historical_goal_met IN (0, 1)),
                completed_at TEXT,
                completion_event_id INTEGER REFERENCES progress_events(id) ON DELETE SET NULL,
                started_at TEXT,
                CHECK (status != 'planned' OR started_at IS NULL)
            )
            """,
            # Older journeys had a start date but no precise start timestamp.
            """
            INSERT INTO journeys_v16 (
                id, name, description, tracking_method, target_value, unit, status, start_date,
                target_date, created_at, updated_at, archived_from_status, category,
                quick_add_values, chapter_mode, chapter_blueprint, boost_policy_version,
                historical_goal_met, completed_at, completion_event_id, started_at
            )
            SELECT
                id, name, description, tracking_method, target_value, unit, status, start_date,
                target_date, created_at, updated_at, archived_from_status, category,
                quick_add_values, chapter_mode, chapter_blueprint, boost_policy_version,
                historical_goal_met, completed_at, completion_event_id, start_date || 'T00:00:00'
            FROM journeys
            """,
            # Moments source references use journey IDs. Preserve the sequence even after deletes.
            "DELETE FROM sqlite_sequence WHERE name = 'journeys_v16'",
            """INSERT INTO sqlite_sequence (name, seq)
               SELECT 'journeys_v16', seq FROM sqlite_sequence WHERE name = 'journeys'""",
            "DROP TABLE journeys",
            "ALTER TABLE journeys_v16 RENAME TO journeys",
            "CREATE INDEX idx_journeys_status ON journeys(status)",
            "CREATE INDEX idx_journeys_target_date ON journeys(target_date)",
            """CREATE INDEX idx_journeys_completion_event ON journeys(completion_event_id)
               WHERE completion_event_id IS NOT NULL""",
            """
            CREATE TABLE stride_journey_pauses (
                id INTEGER PRIMARY KEY,
                journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
                paused_at TEXT NOT NULL CHECK (julianday(paused_at) IS NOT NULL),
                resumed_at TEXT CHECK (resumed_at IS NULL OR julianday(resumed_at) IS NOT NULL)
            )
            """,
            """CREATE INDEX idx_stride_journey_pauses ON stride_journey_pauses(journey_id, id)""",
            """CREATE UNIQUE INDEX idx_stride_journey_open_pause
               ON stride_journey_pauses(journey_id) WHERE resumed_at IS NULL""",
            # The old schema only recorded the latest update for unfinished journeys.
            """INSERT INTO stride_journey_pauses (journey_id, paused_at)
               SELECT id, updated_at FROM journeys
               WHERE status = 'paused'
                  OR (status = 'archived' AND archived_from_status IS NOT 'completed')""",
        ),
    ),
    Migration(
        version=17,
        description="Stride journey restart groups",
        statements=(
            # The original journey ID is a group identifier that survives deletion.
            """ALTER TABLE journeys ADD COLUMN restart_group_id INTEGER
               CHECK (restart_group_id > 0 AND restart_group_id < id)""",
            """CREATE INDEX idx_journeys_restart_group ON journeys(restart_group_id)
               WHERE restart_group_id IS NOT NULL""",
        ),
    ),
    Migration(
        version=18,
        description="Stride run numbers and shared journey names",
        rebuilds_referenced_tables=True,
        statements=(
            """
            CREATE TABLE journeys_v18 (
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
                historical_goal_met INTEGER NOT NULL DEFAULT 0
                    CHECK (historical_goal_met IN (0, 1)),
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
            """
            WITH restarts AS (
                SELECT id, restart_group_id,
                       1 + ROW_NUMBER() OVER (PARTITION BY restart_group_id ORDER BY id) AS run_number
                FROM journeys WHERE restart_group_id IS NOT NULL
            )
            INSERT INTO journeys_v18 (
                id, name, description, tracking_method, target_value, unit, status, start_date,
                target_date, created_at, updated_at, archived_from_status, category,
                quick_add_values, chapter_mode, chapter_blueprint, boost_policy_version,
                historical_goal_met, completed_at, completion_event_id, started_at,
                restart_group_id, run_number
            )
            SELECT
                j.id, j.name, j.description, j.tracking_method, j.target_value, j.unit, j.status,
                j.start_date, j.target_date, j.created_at, j.updated_at, j.archived_from_status,
                j.category, j.quick_add_values, j.chapter_mode, j.chapter_blueprint,
                j.boost_policy_version, j.historical_goal_met, j.completed_at,
                j.completion_event_id, j.started_at, j.restart_group_id,
                CASE
                    WHEN r.run_number IS NOT NULL THEN r.run_number
                    WHEN EXISTS (SELECT 1 FROM restarts WHERE restart_group_id = j.id) THEN 1
                END
            FROM journeys AS j LEFT JOIN restarts AS r ON j.id = r.id
            """,
            "DELETE FROM sqlite_sequence WHERE name = 'journeys_v18'",
            """INSERT INTO sqlite_sequence (name, seq)
               SELECT 'journeys_v18', seq FROM sqlite_sequence WHERE name = 'journeys'""",
            "DROP TABLE journeys",
            "ALTER TABLE journeys_v18 RENAME TO journeys",
            "CREATE INDEX idx_journeys_name ON journeys(name)",
            "CREATE INDEX idx_journeys_status ON journeys(status)",
            "CREATE INDEX idx_journeys_target_date ON journeys(target_date)",
            """CREATE INDEX idx_journeys_completion_event ON journeys(completion_event_id)
               WHERE completion_event_id IS NOT NULL""",
            """CREATE INDEX idx_journeys_restart_group ON journeys(restart_group_id)
               WHERE restart_group_id IS NOT NULL""",
            """CREATE UNIQUE INDEX idx_journeys_run_number
               ON journeys(COALESCE(restart_group_id, id), run_number)
               WHERE run_number IS NOT NULL""",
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
    rows = conn.execute("SELECT version FROM schema_migrations").fetchall()

    return {int(row[0]) for row in rows}


def _validate_applied_versions(
    applied: set[int],
) -> None:
    """Reject migration versions unknown to the application."""
    supported = {migration.version for migration in MIGRATIONS}

    unsupported = applied - supported

    if unsupported:
        versions = ", ".join(str(version) for version in sorted(unsupported))

        raise RuntimeError(
            f"unsupported schema version: {versions}",
        )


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
    _ensure_migration_table(conn)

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

        restore_foreign_keys = False
        try:
            if migration.rebuilds_referenced_tables:
                # SQLite must disable cascades before the transaction that replaces a parent
                # table. Foreign key enforcement is local to this connection.
                restore_foreign_keys = bool(conn.execute("PRAGMA foreign_keys").fetchone()[0])
                if restore_foreign_keys:
                    conn.execute("PRAGMA foreign_keys = OFF")
            conn.execute("BEGIN IMMEDIATE")
            # Another API or CLI process may have upgraded while we waited for the writer lock.
            if conn.execute(
                "SELECT 1 FROM schema_migrations WHERE version = ?", (migration.version,)
            ).fetchone():
                conn.commit()
                continue
            for statement in migration.statements:
                conn.execute(statement)
            if migration.backfill is not None:
                migration.backfill(conn)
            if (
                migration.rebuilds_referenced_tables
                and conn.execute("PRAGMA foreign_key_check").fetchone() is not None
            ):
                raise sqlite3.IntegrityError("Foreign key check failed after rebuilding tables.")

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
        finally:
            if restore_foreign_keys:
                conn.execute("PRAGMA foreign_keys = ON")

        logger.info(
            "Migration v%d applied successfully.",
            migration.version,
        )
