"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { cancel, createEvent, signUp, UserError } from "@/lib/seats";

export type FormState = { error?: string; message?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** Turns expected errors into a message for the form; unexpected errors are logged, not shown. */
function toFormError(err: unknown): FormState {
  if (err instanceof UserError) return { error: err.message };
  console.error(err);
  return { error: "Something went wrong. Please try again." };
}

export async function createEventAction(_prev: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    id = createEvent(getDb(), {
      title: str(form.get("title")),
      startsAt: str(form.get("startsAt")), // ISO string in UTC, converted in the browser
      capacity: Number(str(form.get("capacity"))),
    }).id;
  } catch (err) {
    return toFormError(err);
  }
  revalidatePath("/");
  redirect(`/events/${id}`);
}

export async function signUpAction(eventId: string, _prev: FormState, form: FormData): Promise<FormState> {
  let token: string;
  try {
    token = signUp(getDb(), eventId, { name: str(form.get("name")), email: str(form.get("email")) }).token;
  } catch (err) {
    return toFormError(err);
  }
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/");
  // The personal page shows the status, waitlist position and the private cancel link.
  redirect(`/r/${token}`);
}

export async function cancelAction(token: string, _prev: FormState): Promise<FormState> {
  try {
    cancel(getDb(), token);
  } catch (err) {
    return toFormError(err);
  }
  // Re-render the personal page: it now shows the cancelled status.
  revalidatePath("/", "layout");
  return {};
}
