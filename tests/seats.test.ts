import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "../lib/db";
import { cancel, createEvent, getEventDetails, getMyRegistration, signUp, UserError } from "../lib/seats";

const NOW = new Date("2030-01-01T00:00:00Z");
const LATER = "2030-02-01T18:00:00Z";

let db: DB;
beforeEach(() => {
  db = openDb(":memory:");
});

function eventWithCapacity(capacity: number) {
  return createEvent(db, { title: "Test event", startsAt: LATER, capacity }, NOW);
}
const person = (i: number) => ({ name: `Person ${i}`, email: `p${i}@example.com` });

describe("sign up", () => {
  it("confirms while there are seats, then puts people on the waitlist with their position", () => {
    const e = eventWithCapacity(2);
    expect(signUp(db, e.id, person(1), NOW).status).toBe("confirmed");
    expect(signUp(db, e.id, person(2), NOW).status).toBe("confirmed");

    const third = signUp(db, e.id, person(3), NOW);
    const fourth = signUp(db, e.id, person(4), NOW);
    expect(third).toMatchObject({ status: "waitlisted", position: 1 });
    expect(fourth).toMatchObject({ status: "waitlisted", position: 2 });
    expect(getEventDetails(db, e.id, NOW)!.seatsLeft).toBe(0);
  });

  it("rejects the same email twice for one event, ignoring upper/lower case", () => {
    const e = eventWithCapacity(5);
    signUp(db, e.id, { name: "A", email: "same@example.com" }, NOW);
    expect(() => signUp(db, e.id, { name: "B", email: "SAME@Example.com" }, NOW)).toThrow(UserError);
  });
});

describe("cancel", () => {
  it("promotes the first person on the waitlist when a confirmed attendee cancels", () => {
    const e = eventWithCapacity(1);
    const a = signUp(db, e.id, person(1), NOW);
    const b = signUp(db, e.id, person(2), NOW);
    const c = signUp(db, e.id, person(3), NOW);

    expect(cancel(db, a.token, NOW).promotedName).toBe("Person 2");
    expect(getMyRegistration(db, b.token)!.status).toBe("confirmed");
    // Person 3 moves up from position 2 to position 1.
    expect(getMyRegistration(db, c.token)).toMatchObject({ status: "waitlisted", position: 1 });
  });

  it("does not promote anyone when a waitlisted person leaves the waitlist", () => {
    const e = eventWithCapacity(1);
    signUp(db, e.id, person(1), NOW);
    const b = signUp(db, e.id, person(2), NOW);
    const c = signUp(db, e.id, person(3), NOW);

    expect(cancel(db, b.token, NOW).promotedName).toBeNull();
    expect(getMyRegistration(db, c.token)).toMatchObject({ status: "waitlisted", position: 1 });
    expect(getEventDetails(db, e.id, NOW)!.confirmed).toHaveLength(1);
  });

  it("only works with the private token, and only once", () => {
    const e = eventWithCapacity(1);
    const a = signUp(db, e.id, person(1), NOW);
    expect(() => cancel(db, "wrong-token", NOW)).toThrow(UserError);
    cancel(db, a.token, NOW);
    expect(() => cancel(db, a.token, NOW)).toThrow(UserError);
  });

  it("lets a person who cancelled sign up again, at the end of the line", () => {
    const e = eventWithCapacity(1);
    const a = signUp(db, e.id, person(1), NOW);
    signUp(db, e.id, person(2), NOW); // waitlisted
    cancel(db, a.token, NOW); // person 2 is promoted
    expect(signUp(db, e.id, person(1), NOW)).toMatchObject({ status: "waitlisted", position: 1 });
  });
});

describe("rules from the assumptions", () => {
  it("does not allow sign up or cancel after the event has started", () => {
    const e = eventWithCapacity(1);
    const a = signUp(db, e.id, person(1), NOW);
    const afterStart = new Date("2030-02-02T00:00:00Z");
    expect(() => signUp(db, e.id, person(2), afterStart)).toThrow(UserError);
    expect(() => cancel(db, a.token, afterStart)).toThrow(UserError);
  });

  it("never shows emails on the public event page", () => {
    const e = eventWithCapacity(1);
    signUp(db, e.id, person(1), NOW);
    signUp(db, e.id, person(2), NOW);
    expect(JSON.stringify(getEventDetails(db, e.id, NOW))).not.toContain("@");
  });
});
