// The most important rule of this app: never confirm more people than the capacity,
// even when many people sign up at the exact same moment.
// This test starts several separate Node processes that all try to take the
// last seat at the same time, against one real SQLite file.
import { fork } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { openDb } from "../lib/db";
import { createEvent, getEventDetails } from "../lib/seats";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seats-race-"));
const dbFile = path.join(dir, "race.db");
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

it("confirms exactly one person when 8 processes race for the last seat", async () => {
  const db = openDb(dbFile);
  const event = createEvent(db, { title: "Race", startsAt: "2099-01-01T00:00:00Z", capacity: 1 });
  db.close();

  const workers = 8;
  const startAt = Date.now() + 1500; // every process waits for this moment, then signs up
  const statuses = await Promise.all(
    Array.from({ length: workers }, (_, i) =>
      new Promise<string>((resolve, reject) => {
        const child = fork(path.join(__dirname, "race-worker.ts"), [dbFile, event.id, String(i), String(startAt)], {
          execArgv: ["--import", "tsx"],
          stdio: ["ignore", "pipe", "inherit", "ipc"],
        });
        child.on("message", (m) => resolve(String(m)));
        child.on("error", reject);
        child.on("exit", (code) => code !== 0 && reject(new Error(`worker ${i} exited with ${code}`)));
      }),
    ),
  );

  expect(statuses.filter((s) => s === "confirmed")).toHaveLength(1);
  expect(statuses.filter((s) => s === "waitlisted")).toHaveLength(workers - 1);

  const check = openDb(dbFile);
  const details = getEventDetails(check, event.id)!;
  expect(details.confirmed).toHaveLength(1);
  expect(details.waitlist.map((w) => w.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  check.close();
}, 30_000);
