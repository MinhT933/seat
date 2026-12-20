// Helper process for concurrency.test.ts: waits until the shared start time, then signs up once.
import { openDb } from "../lib/db";
import { signUp } from "../lib/seats";

const [dbFile, eventId, i, startAt] = process.argv.slice(2);
const db = openDb(dbFile);

setTimeout(() => {
  const r = signUp(db, eventId, { name: `Racer ${i}`, email: `racer${i}@example.com` });
  db.close();
  process.send!(r.status, () => process.exit(0));
}, Number(startAt) - Date.now());
