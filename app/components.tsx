"use client";

import { useActionState, useState } from "react";
import { cancelAction, createEventAction, signUpAction, type FormState } from "./actions";

const empty: FormState = {};

/** Shows a UTC time in the viewer's own time zone. */
export function LocalTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
    </time>
  );
}

function FormMessage({ state }: { state: FormState }) {
  if (state.error) return <p className="error" role="alert">{state.error}</p>;
  if (state.message) return <p className="success" role="status">{state.message}</p>;
  return null;
}

export function CreateEventForm() {
  const [state, action, pending] = useActionState(createEventAction, empty);
  const [local, setLocal] = useState("");
  // <input type="datetime-local"> has no time zone, so convert it to UTC here in the browser.
  const iso = local ? new Date(local).toISOString() : "";

  return (
    <form action={action} className="card form">
      <h2>Create an event</h2>
      <label>
        Title
        <input name="title" required maxLength={120} placeholder="e.g. Team lunch" />
      </label>
      <label>
        Date and time
        <input type="datetime-local" required value={local} onChange={(e) => setLocal(e.target.value)} />
      </label>
      <input type="hidden" name="startsAt" value={iso} />
      <label>
        Capacity
        <input name="capacity" type="number" required min={1} max={10000} step={1} defaultValue={10} />
      </label>
      <button disabled={pending}>{pending ? "Creating…" : "Create event"}</button>
      <FormMessage state={state} />
    </form>
  );
}

export function SignupForm({ eventId, full }: { eventId: string; full: boolean }) {
  const [state, action, pending] = useActionState(signUpAction.bind(null, eventId), empty);
  return (
    <form action={action} className="card form">
      <h2>{full ? "Join the waitlist" : "Sign up"}</h2>
      {full && <p className="muted">This event is full. You will get a place on the waitlist.</p>}
      <label>
        Name
        <input name="name" required maxLength={100} autoComplete="name" />
      </label>
      <label>
        Email
        <input name="email" type="email" required maxLength={254} autoComplete="email" />
      </label>
      <button disabled={pending}>{pending ? "Saving…" : full ? "Join waitlist" : "Sign up"}</button>
      <FormMessage state={state} />
    </form>
  );
}

export function CancelForm({ token, waitlisted }: { token: string; waitlisted: boolean }) {
  const [state, action, pending] = useActionState(cancelAction.bind(null, token), empty);
  const label = waitlisted ? "Leave the waitlist" : "Cancel my spot";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`${label}? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <button className="danger" disabled={pending}>{pending ? "Cancelling…" : label}</button>
      <FormMessage state={state} />
    </form>
  );
}

export function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
      }}
    >
      {copied ? "Copied" : "Copy my private link"}
    </button>
  );
}
