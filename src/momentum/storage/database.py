"""SQLite database connection and transaction management for Momentum."""

from __future__ import annotations

import sqlite3
from collections.abc import Buffer, Generator, Iterable, Iterator, Mapping, Sequence
from contextlib import closing, contextmanager
from pathlib import Path
from threading import RLock, get_ident
from time import monotonic, sleep
from typing import cast

from momentum.storage.migrations import run_migrations

type _SQLiteValue = str | Buffer | int | float | None
type _SQLiteParameters = Sequence[_SQLiteValue] | Mapping[str, _SQLiteValue]

_BUSY_TIMEOUT_SECONDS = 5.0


class _LockedCursor:
    """Release a connection operation lock after consuming a query result."""

    def __init__(self, cursor: sqlite3.Cursor, operation_lock: RLock) -> None:
        self._cursor = cursor
        self._operation_lock = operation_lock
        self._released = False

    def fetchone(self) -> sqlite3.Row | tuple[object, ...] | None:
        try:
            return cast(sqlite3.Row | tuple[object, ...] | None, self._cursor.fetchone())
        finally:
            self._release()

    def fetchall(self) -> list[sqlite3.Row] | list[tuple[object, ...]]:
        try:
            return cast(
                list[sqlite3.Row] | list[tuple[object, ...]],
                self._cursor.fetchall(),
            )
        finally:
            self._release()

    def __iter__(self) -> Iterator[sqlite3.Row | tuple[object, ...]]:
        try:
            for row in self._cursor:
                yield cast(sqlite3.Row | tuple[object, ...], row)
        finally:
            self._release()

    @property
    def lastrowid(self) -> int | None:
        try:
            return self._cursor.lastrowid
        finally:
            self._release()

    @property
    def rowcount(self) -> int:
        try:
            return self._cursor.rowcount
        finally:
            self._release()

    def close(self) -> None:
        try:
            self._cursor.close()
        finally:
            self._release()

    def __del__(self) -> None:
        self._release()

    def _release(self) -> None:
        if not self._released:
            self._released = True
            self._operation_lock.release()


class _LockedConnection(sqlite3.Connection):
    """Serialize access to a connection shared by FastAPI worker threads."""

    @property
    def operation_lock(self) -> RLock:
        """Return the lock that guards all operations on this connection."""
        lock = getattr(self, "_operation_lock", None)
        if lock is None:
            lock = RLock()
            self._operation_lock = lock
        return lock

    def execute(self, sql: str, parameters: object = (), /) -> sqlite3.Cursor:
        operation_lock = self.operation_lock
        operation_lock.acquire()
        try:
            cursor = super().execute(sql, cast(_SQLiteParameters, parameters))
        except BaseException:
            operation_lock.release()
            raise
        return cast(sqlite3.Cursor, _LockedCursor(cursor, operation_lock))

    def executemany(
        self,
        sql: str,
        parameters: object,
        /,
    ) -> sqlite3.Cursor:
        with self.operation_lock:
            return super().executemany(sql, cast(Iterable[_SQLiteParameters], parameters))

    def executescript(self, sql_script: str, /) -> sqlite3.Cursor:
        with self.operation_lock:
            return super().executescript(sql_script)

    def commit(self) -> None:
        with self.operation_lock:
            super().commit()

    def rollback(self) -> None:
        with self.operation_lock:
            super().rollback()

    def close(self) -> None:
        with self.operation_lock:
            super().close()


def _configure_connection(conn: sqlite3.Connection) -> None:
    """Apply Momentum's standard SQLite connection configuration."""
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute(f"PRAGMA busy_timeout = {int(_BUSY_TIMEOUT_SECONDS * 1000)}")
    # Simultaneous first opens can fail immediately while another connection switches to WAL.
    deadline = monotonic() + _BUSY_TIMEOUT_SECONDS
    while True:
        try:
            conn.execute("PRAGMA journal_mode = WAL").fetchone()
            break
        except sqlite3.OperationalError as exc:
            remaining = deadline - monotonic()
            if exc.sqlite_errorcode != sqlite3.SQLITE_BUSY or remaining <= 0:
                raise
            sleep(min(remaining, 0.01))
    conn.execute("PRAGMA synchronous = NORMAL")

    conn.row_factory = sqlite3.Row


class Database:
    """Own and manage the application's SQLite connection.

    A Database instance represents one application-level connection and
    provides connection and transaction lifecycle management.

    SQLite is configured in autocommit mode so that application services
    explicitly control transaction boundaries through ``transaction()``.
    """

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        self._conn: sqlite3.Connection | None = None
        self._transaction_owner: int | None = None

    def connect(self) -> None:
        """Open and configure the database connection.

        The parent directory is created automatically if necessary.
        Database migrations are applied after the connection is configured.

        SQLite runs in autocommit mode. Application-level transactions
        must therefore be explicitly started through ``transaction()``.
        """
        if self._conn is not None:
            return

        self._db_path.parent.mkdir(
            parents=True,
            exist_ok=True,
        )

        conn = sqlite3.connect(
            self._db_path,
            timeout=_BUSY_TIMEOUT_SECONDS,
            isolation_level=None,
            check_same_thread=False,
            factory=_LockedConnection,
        )

        try:
            _configure_connection(conn)
            run_migrations(conn)

        except BaseException as primary_error:
            try:
                conn.close()
            except BaseException as close_error:
                _add_cleanup_failure_note(primary_error, "Database connection cleanup", close_error)
            raise

        self._conn = conn

    def close(self) -> None:
        """Close the database connection if it is open."""
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    @property
    def db_path(self) -> Path:
        """Return the database path."""
        return self._db_path

    @property
    def conn(self) -> sqlite3.Connection:
        """Return the active SQLite connection."""
        if self._conn is None:
            raise RuntimeError(
                "Database is not connected. Call connect() first.",
            )

        return self._conn

    @property
    def in_transaction(self) -> bool:
        """Return whether the database currently has an active transaction."""
        return self.conn.in_transaction

    @property
    def _locked_connection(self) -> _LockedConnection:
        connection = self.conn
        if not isinstance(connection, _LockedConnection):
            raise RuntimeError("Database connection does not support synchronized access.")
        return connection

    def begin(self) -> None:
        """Begin a new database transaction."""
        if self.conn.in_transaction:
            raise RuntimeError(
                "Cannot start a transaction while another transaction is active.",
            )

        self.conn.execute("BEGIN")

    def commit(self) -> None:
        """Commit the active database transaction."""
        if not self.conn.in_transaction:
            return

        self.conn.commit()

    def rollback(self) -> None:
        """Roll back the active database transaction."""
        if not self.conn.in_transaction:
            return

        self.conn.rollback()

    @contextmanager
    def transaction(self, *, immediate: bool = False) -> Generator[None, None, None]:
        """Execute a block of database operations atomically.

        The transaction is committed when the block completes successfully.
        If any exception is raised, all changes made inside the block are
        rolled back and the exception is propagated.

        Repositories must not commit transactions themselves. Application
        services should use this helper for mutations that must be atomic.
        """
        with self._locked_connection.operation_lock:
            if self.conn.in_transaction:
                raise RuntimeError(
                    "Cannot start a transaction while another transaction is active.",
                )

            self.conn.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")

            self._transaction_owner = get_ident()
            try:
                yield
                self.commit()
            except BaseException as primary_error:
                try:
                    self.rollback()
                except BaseException as rollback_error:
                    _add_cleanup_failure_note(primary_error, "Transaction rollback", rollback_error)
                raise
            finally:
                self._transaction_owner = None

    @contextmanager
    def read_snapshot(self) -> Generator[sqlite3.Connection, None, None]:
        """Open an isolated, read-only snapshot of the initialized application database."""
        uri = self._db_path.resolve().as_uri() + "?mode=ro"
        with closing(
            sqlite3.connect(uri, uri=True, timeout=_BUSY_TIMEOUT_SECONDS, isolation_level=None)
        ) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA trusted_schema = OFF")
            conn.execute("BEGIN")
            yield conn

    def require_transaction(self) -> None:
        """Require a live transaction() scope owned by this caller's thread."""
        if self._transaction_owner != get_ident() or not self.in_transaction:
            raise RuntimeError("This operation requires a caller-owned Database.transaction().")

    def __enter__(self) -> Database:
        """Open the database for a context-managed lifetime."""
        self.connect()
        return self

    def __exit__(
        self,
        exc_type: object,
        exc_value: object,
        traceback: object,
    ) -> None:
        """Close the database when leaving the context."""
        try:
            self.close()
        except BaseException as close_error:
            if isinstance(exc_value, BaseException):
                _add_cleanup_failure_note(exc_value, "Database context cleanup", close_error)
                return
            raise


def _add_cleanup_failure_note(
    primary_error: BaseException,
    operation: str,
    cleanup_error: BaseException,
) -> None:
    """Retain a primary failure while recording a secondary cleanup failure."""
    primary_error.add_note(f"{operation} also failed with {type(cleanup_error).__name__}.")
