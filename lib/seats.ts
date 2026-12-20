import { randomBytes } from "node:crypto";
import { immediateTransaction, type DB } from "./db";

// ---------- Types ----------

export type Status = "confirmed" | "waitlisted" | "cancelled";

export type EventRow = {
  id: string;
  title: string;
  startsAt: string;
  capacity: number;
};

export type EventDetails = EventRow & {
  confirmed: { name: string }[];
  waitlist: { name: string; position: number }[];
  seatsLeft: number;
  isPast: boolean;
};

export type MyRegistration = {
  name: string;
  status: Status;
  /** 1-based position in the waitlist, only when status is "waitlisted". */
  position: number | null;
  event: EventRow;
};

/** An error whose message is safe to show to the user. */
export class UserError extends Error {}

// ---------- Limits (see "assumptions" in the README) ----------

export const LIMITS = {
  titleMax: 120,
  nameMax: 100,
  emailMax: 254,
  capacityMin: 1,
  capacityMax: 10_000,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- Helpers ----------

function newId(bytes: number) {
  return randomBytes(bytes).toString("base64url");
}

function confirmedCount(db: DB, eventId: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'confirmed'`)
    .get(eventId) as { n: number };
  return row.n;
}

function getEventRow(db: DB, eventId: string): EventRow | undefined {
  return db
    .prepare(`SELECT id, title, starts_at AS startsAt, capacity FROM events WHERE id = ?`)
    .get(eventId) as EventRow | undefined;
}

function waitlistPosition(db: DB, eventId: string, registrationId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM registrations
       WHERE event_id = ? AND status = 'waitlisted' AND id <= ?`,
    )
    .get(eventId, registrationId) as { n: number };
  return row.n;
}

// ---------- Create event ----------

export function createEvent(
  db: DB,
  input: { title: string; startsAt: string; capacity: number },
  now = new Date(),
): EventRow {
  const title = input.title.trim();
  if (!title) throw new UserError("Title is required.");
  if (title.length > LIMITS.titleMax) throw new UserError(`Title must be at most ${LIMITS.titleMax} characters.`);

  const starts = new Date(input.startsAt);
  if (Number.isNaN(starts.getTime())) throw new UserError("Date and time are not valid.");
  if (starts <= now) throw new UserError("The event must start in the future.");

  const capacity = input.capacity;
  if (!Number.isInteger(capacity) || capacity < LIMITS.capacityMin || capacity > LIMITS.capacityMax) {
    throw new UserError(`Capacity must be a whole number from ${LIMITS.capacityMin} to ${LIMITS.capacityMax}.`);
  }

  const event: EventRow = { id: newId(6), title, startsAt: starts.toISOString(), capacity };
  db.prepare(
    `INSERT INTO events (id, title, starts_at, capacity, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(event.id, event.title, event.startsAt, event.capacity, now.toISOString());
  return event;
}

// ---------- Read ----------

export function listUpcomingEvents(db: DB, now = new Date()) {
  return db
    .prepare(
      `SELECT e.id, e.title, e.starts_at AS startsAt, e.capacity,
              (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS confirmedCount
       FROM events e
       WHERE e.starts_at > ?
       ORDER BY e.starts_at ASC`,
    )
    .all(now.toISOString()) as (EventRow & { confirmedCount: number })[];
}

export function getEventDetails(db: DB, eventId: string, now = new Date()): EventDetails | null {
  const event = getEventRow(db, eventId);
  if (!event) return null;

  // Only names are returned. Emails are never shown on the public page.
  const confirmed = db
    .prepare(`SELECT name FROM registrations WHERE event_id = ? AND status = 'confirmed' ORDER BY id`)
    .all(eventId) as { name: string }[];
  const waiting = db
    .prepare(`SELECT name FROM registrations WHERE event_id = ? AND status = 'waitlisted' ORDER BY id`)
    .all(eventId) as { name: string }[];

  return {
    ...event,
    confirmed,
    waitlist: waiting.map((w, i) => ({ name: w.name, position: i + 1 })),
    seatsLeft: Math.max(0, event.capacity - confirmed.length),
    isPast: new Date(event.startsAt) <= now,
  };
}

export function getMyRegistration(db: DB, token: string): MyRegistration | null {
  const reg = db
    .prepare(`SELECT id, event_id AS eventId, name, status FROM registrations WHERE cancel_token = ?`)
    .get(token) as { id: number; eventId: string; name: string; status: Status } | undefined;
  if (!reg) return null;
  const event = getEventRow(db, reg.eventId)!;
  return {
    name: reg.name,
    status: reg.status,
    position: reg.status === "waitlisted" ? waitlistPosition(db, reg.eventId, reg.id) : null,
    event,
  };
}

// ---------- Sign up ----------

export type SignUpResult = { token: string; status: "confirmed" | "waitlisted"; position: number | null };

export function signUp(
  db: DB,
  eventId: string,
  input: { name: string; email: string },
  now = new Date(),
): SignUpResult {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) throw new UserError("Name is required.");
  if (name.length > LIMITS.nameMax) throw new UserError(`Name must be at most ${LIMITS.nameMax} characters.`);
  if (email.length > LIMITS.emailMax || !EMAIL_RE.test(email)) throw new UserError("Please enter a valid email.");

  // The check "is there a free seat?" and the insert must happen as one step.
  // The IMMEDIATE transaction takes SQLite's write lock before reading, so two
  // signups (even from different processes) cannot both see the last free seat.
  return immediateTransaction(db, (): SignUpResult => {
    const event = getEventRow(db, eventId);
    if (!event) throw new UserError("Event not found.");
    if (new Date(event.startsAt) <= now) throw new UserError("This event has already started.");

    const status = confirmedCount(db, eventId) < event.capacity ? "confirmed" : "waitlisted";
    const token = newId(24); // 192 random bits: cannot be guessed
    const ts = now.toISOString();
    let id: number;
    try {
      const info = db
        .prepare(
          `INSERT INTO registrations (event_id, name, email, status, cancel_token, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(eventId, name, email, status, token, ts, ts);
      id = Number(info.lastInsertRowid);
    } catch (err) {
      // Match only the (event_id, email) index, not the UNIQUE on cancel_token.
      if (err instanceof Error && err.message.includes("UNIQUE constraint failed: registrations.event_id")) {
        throw new UserError("This email is already signed up for this event.");
      }
      throw err;
    }
    return { token, status, position: status === "waitlisted" ? waitlistPosition(db, eventId, id) : null };
  });
}

// ---------- Cancel ----------

export type CancelResult = { promotedName: string | null };

export function cancel(db: DB, token: string, now = new Date()): CancelResult {
  // Cancelling and promoting the next person happen in ONE transaction:
  // if anything fails, nothing changes, so a seat can never be lost.
  return immediateTransaction(db, (): CancelResult => {
    const reg = db
      .prepare(`SELECT id, event_id AS eventId, status FROM registrations WHERE cancel_token = ?`)
      .get(token) as { id: number; eventId: string; status: Status } | undefined;
    if (!reg) throw new UserError("This cancel link is not valid.");
    if (reg.status === "cancelled") throw new UserError("This spot is already cancelled.");

    const event = getEventRow(db, reg.eventId)!;
    if (new Date(event.startsAt) <= now) throw new UserError("This event has already started.");

    const ts = now.toISOString();
    db.prepare(`UPDATE registrations SET status = 'cancelled', updated_at = ? WHERE id = ?`).run(ts, reg.id);

    // Leaving the waitlist frees no seat, so only promote when a confirmed spot was freed.
    if (reg.status !== "confirmed") return { promotedName: null };
    return promoteFromWaitlist(db, event, ts);
  });
}

/** Moves the first waitlisted person to confirmed, if a seat is free. Call inside a transaction. */
function promoteFromWaitlist(db: DB, event: EventRow, ts: string): CancelResult {
  if (confirmedCount(db, event.id) >= event.capacity) return { promotedName: null };
  const next = db
    .prepare(
      `SELECT id, name FROM registrations
       WHERE event_id = ? AND status = 'waitlisted' ORDER BY id LIMIT 1`,
    )
    .get(event.id) as { id: number; name: string } | undefined;
  if (!next) return { promotedName: null };
  db.prepare(`UPDATE registrations SET status = 'confirmed', updated_at = ? WHERE id = ?`).run(ts, next.id);
  return { promotedName: next.name };
}
