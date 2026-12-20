import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type DB = DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  starts_at  TEXT NOT NULL,              -- ISO 8601, UTC
  capacity   INTEGER NOT NULL CHECK (capacity >= 1),
  created_at TEXT NOT NULL
);

-- One row per signup. "id" is an auto-increment number, so it also gives
-- the order of signups: the waitlist is ordered by id (first come, first served).
CREATE TABLE IF NOT EXISTS registrations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL,             -- stored lower-case
  status       TEXT NOT NULL CHECK (status IN ('confirmed', 'waitlisted', 'cancelled')),
  cancel_token TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

-- The database itself refuses a second active signup with the same email for one event.
-- Cancelled rows are excluded, so a person who cancelled can sign up again.
CREATE UNIQUE INDEX IF NOT EXISTS registrations_one_active_per_email
  ON registrations (event_id, email) WHERE status != 'cancelled';

CREATE INDEX IF NOT EXISTS registrations_event_status
  ON registrations (event_id, status, id);
`;

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  // If another process holds the write lock, wait instead of failing at once.
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(SCHEMA);
  return db;
}

export function defaultDbPath(): string {
  return process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "seats.db");
}

// Reuse one connection in the Next.js server (also across dev hot reloads).
const globalForDb = globalThis as unknown as { seatsDb?: DB };

export function getDb(): DB {
  if (!globalForDb.seatsDb) globalForDb.seatsDb = openDb(defaultDbPath());
  return globalForDb.seatsDb;
}

/**
 * Runs fn inside a BEGIN IMMEDIATE transaction: SQLite's write lock is taken
 * before anything is read, so no other connection can change the data in between.
 * Commits if fn returns, rolls back if it throws.
 */
export function immediateTransaction<T>(db: DB, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
