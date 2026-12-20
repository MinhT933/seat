// Adds demo data the first time the app runs (only when there are no events yet).
// It prints the private links of the demo attendees, so you can try cancelling.
import { defaultDbPath, openDb } from "../lib/db";
import { createEvent, signUp } from "../lib/seats";

const db = openDb(defaultDbPath());
const { n } = db.prepare(`SELECT COUNT(*) AS n FROM events`).get() as { n: number };

if (n > 0) {
  console.log("[seed] Database already has events, skipping seed.");
} else {
  const inDays = (d: number, hour: number) => {
    const t = new Date();
    t.setDate(t.getDate() + d);
    t.setHours(hour, 0, 0, 0);
    return t.toISOString();
  };

  const full = createEvent(db, { title: "Intro to TypeScript Workshop", startsAt: inDays(7, 18), capacity: 3 });
  const open = createEvent(db, { title: "Saturday Morning Run", startsAt: inDays(10, 6), capacity: 20 });

  const people = [
    ["An Nguyen", "an@example.com"],
    ["Binh Tran", "binh@example.com"],
    ["Chi Le", "chi@example.com"],
    ["Dung Pham", "dung@example.com"],
    ["Hoa Vo", "hoa@example.com"],
  ];
  console.log(`[seed] Created "${full.title}" (capacity 3, full, 2 on the waitlist):`);
  for (const [name, email] of people) {
    const r = signUp(db, full.id, { name, email });
    console.log(`  ${name.padEnd(10)} ${r.status.padEnd(10)} http://localhost:3000/r/${r.token}`);
  }
  signUp(db, open.id, { name: "An Nguyen", email: "an@example.com" });
  console.log(`[seed] Created "${open.title}" (capacity 20, 1 signed up).`);
}
db.close();
