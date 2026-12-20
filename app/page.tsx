import Link from "next/link";
import { getDb } from "@/lib/db";
import { listUpcomingEvents } from "@/lib/seats";
import { CreateEventForm, LocalTime } from "./components";

export const dynamic = "force-dynamic";

export default function Home() {
  const events = listUpcomingEvents(getDb());
  return (
    <div className="grid">
      <section>
        <h1>Upcoming events</h1>
        {events.length === 0 && <p className="muted">No upcoming events yet. Create the first one.</p>}
        <ul className="list">
          {events.map((e) => {
            const left = Math.max(0, e.capacity - e.confirmedCount);
            return (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="card event-link">
                  <strong>{e.title}</strong>
                  <span className="muted"><LocalTime iso={e.startsAt} /></span>
                  <span className={left === 0 ? "badge full" : "badge"}>
                    {left === 0 ? "Full – waitlist open" : `${left} of ${e.capacity} seats left`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <CreateEventForm />
      </section>
    </div>
  );
}
