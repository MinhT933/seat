import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getEventDetails } from "@/lib/seats";
import { LocalTime, SignupForm } from "../../components";

export const dynamic = "force-dynamic";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEventDetails(getDb(), id);
  if (!event) notFound();

  return (
    <div className="grid">
      <section>
        <h1>{event.title}</h1>
        <p className="muted"><LocalTime iso={event.startsAt} /></p>
        <p className="seats">
          <strong>{event.seatsLeft}</strong> of {event.capacity} seats left
        </p>

        <h2>Attendees ({event.confirmed.length})</h2>
        {event.confirmed.length === 0 ? (
          <p className="muted">Nobody has signed up yet.</p>
        ) : (
          <ol className="names">{event.confirmed.map((p, i) => <li key={i}>{p.name}</li>)}</ol>
        )}

        <h2>Waitlist ({event.waitlist.length})</h2>
        {event.waitlist.length === 0 ? (
          <p className="muted">The waitlist is empty.</p>
        ) : (
          <ol className="names">{event.waitlist.map((p) => <li key={p.position}>{p.name}</li>)}</ol>
        )}
      </section>
      <section>
        {event.isPast ? (
          <p className="card muted">This event has already started, so sign up is closed.</p>
        ) : (
          <SignupForm eventId={event.id} full={event.seatsLeft === 0} />
        )}
      </section>
    </div>
  );
}
