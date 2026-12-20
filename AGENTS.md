# Seats: notes for coding agents

Event signup app: limited seats, a waitlist, and automatic promotion when someone cancels.
Setup, assumptions and design decisions are in [README.md](README.md).

## Commands

- Node 22.13 or newer is required (`nvm use`).
- `npm run dev`: seeds the database if it is empty, then starts http://localhost:3000
- `npm test` and `npm run typecheck`: run both before you finish a change.

## Where things are

- `lib/seats.ts`: all business rules
- `lib/db.ts`: schema, connection and `immediateTransaction`
- `app/actions.ts`: Server Actions, which only call `lib/seats.ts` and turn errors into form messages
- `tests/`: rules, and the race for the last seat with real processes

## Rules that must not break

- Keep business rules in `lib/seats.ts`, not in pages or actions.
- Sign up and cancel must run inside `immediateTransaction`. Never decide if a seat is free outside it.
- Promote from the waitlist only when a confirmed seat was freed, in the same transaction.
- Only the secret token can cancel a spot, never an email or an id.
- Never show emails or tokens of attendees on public pages.
- Throw `UserError` only for messages that are safe to show to the user.
- Keep `revalidatePath` in `cancelAction`: without it the page still shows the old status after a cancel.
- Store times in UTC. Convert to local time only in the browser.
- Do not add packages that need a native build: `npm install` must work on a clean machine.
