import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getMyRegistration } from "@/lib/seats";
import { CancelForm, CopyLink, LocalTime } from "../../components";

export const dynamic = "force-dynamic";

// Personal page for one signup. The URL contains a secret token, so only the
// person who signed up (or anyone they share the link with) can see it and cancel.
export default async function MyRegistrationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const reg = getMyRegistration(getDb(), token);
  if (!reg) notFound();

  const started = new Date(reg.event.startsAt) <= new Date();

  return (
    <div className="narrow">
      <p><Link href={`/events/${reg.event.id}`}>← {reg.event.title}</Link></p>
      <div className="card">
        <h1>Hi {reg.name}</h1>
        <p className="muted"><LocalTime iso={reg.event.startsAt} /></p>

        {reg.status === "confirmed" && <p className="status ok">Your seat is confirmed.</p>}
        {reg.status === "waitlisted" && (
          <p className="status wait">
            You are <strong>#{reg.position}</strong> on the waitlist. If someone cancels, you move up automatically.
          </p>
        )}
        {reg.status === "cancelled" && (
          <p className="status off">This spot is cancelled.</p>
        )}

        {reg.status !== "cancelled" && (
          <>
            <p className="notice">
              <strong>Save this link now.</strong> It is the only way to check your status or cancel, and it cannot be
              recovered if you lose it.
            </p>
            <div className="row">
              <CopyLink />
              {!started && <CancelForm token={token} waitlisted={reg.status === "waitlisted"} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
