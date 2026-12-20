# Seats – Event Signup App

A small app where organizers create events with limited capacity and attendees sign up. When an event is full, new attendees join a waitlist. When someone cancels, the first person on the waitlist is promoted automatically.

## How to set up and run

Requirements: **Node.js 22.13 or newer** (the app uses Node's built-in SQLite module, so there is no database to install).

```bash
nvm use        # optional: picks Node 22 from .nvmrc
npm install
npm run dev
```

Then open http://localhost:3000.

**Or with Docker** (no Node needed on your machine):

```bash
docker compose up --build
```

The seed links are printed in the same terminal. To start again from an empty database, run `docker compose down -v`.

- `npm run dev` creates the SQLite database (`data/seats.db`) and adds seed data the first time it runs.
- The seed prints the private links of the demo attendees in the terminal, so you can try cancelling and see the waitlist move.
- To start from an empty database, stop the app and delete `data/seats.db*`.
- Run the tests with `npm test`.
- Node prints `ExperimentalWarning: SQLite is an experimental feature`. This is expected and harmless.

### Seed data

- **Intro to TypeScript Workshop**: capacity 3, full (3 confirmed), 2 people on the waitlist.
- **Saturday Morning Run**: capacity 20, 1 person signed up.

### Pages

| Page | What it does |
|---|---|
| `/` | Upcoming events and the form to create an event |
| `/events/[id]` | Event details, seats left, attendees, waitlist, and the sign up form |
| `/r/[token]` | Private page for one signup: status, waitlist position, cancel button |

## Clarifying questions and my assumptions

The brief leaves some details open on purpose. In a real project, I would ask these questions before writing any code. For this assessment I did not send them, so I answered each one myself with a reasonable assumption. The answers below are my assumptions, not confirmed requirements.

### Events

**Q1: Do organizers and attendees need to log in?**
A (assumed): No. Login is out of scope for a 3-hour task.

**Q2: Who can create an event?**
A (assumed): Anyone. This is a demo, so there are no organizer accounts.

**Q3: What are the limits for capacity?**
A (assumed): A whole number from 1 to 10,000.

**Q4: Can an event be edited or deleted after it is created?**
A (assumed): No. This is listed under "What I would do next".

**Q5: Which time zone is used for the event date and time?**
A (assumed): Stored in UTC and shown in the viewer's local time.

**Q6: Can people sign up for an event that has already started or ended?**
A (assumed): No.

### Sign up

**Q7: How is the input validated?**
A (assumed): Name is required, up to 100 characters. Email must be a valid email format.

**Q8: Can the same email sign up twice for one event?**
A (assumed): No. Emails are compared case-insensitively. A person who has cancelled can sign up again, but goes to the end of the line.

**Q9: Should the attendee list show emails?**
A (assumed): No. Only names are shown publicly, to protect attendees' privacy.

**Q10: In what order is the waitlist?**
A (assumed): First come, first served (by signup time).

**Q11: Is there a limit on the waitlist size?**
A (assumed): No.

**Q12: What happens if two people try to take the last seat at the same time?**
A (assumed): Exactly one person is confirmed. The other joins the waitlist. This is handled with a database transaction.

### Cancel

**Q13: How do we make sure only the right person can cancel a spot?**
A (assumed): After signing up, each attendee gets a private cancel link with a secret token. Only that link can cancel the spot.

**Q14: Can a person on the waitlist leave the waitlist?**
A (assumed): Yes, with the same private link. Everyone behind them moves up one position.

**Q15: Is the promoted person notified?**
A (assumed): No real emails are sent. The person can open their private link to see that their status changed to confirmed.

## Key decisions and trade-offs

### Tech stack: Next.js + SQLite (Node's built-in `node:sqlite`), plain SQL

**Why Next.js**
- It is a fullstack framework: the pages (frontend) and the server logic (backend, as Server Actions) live in one project.
- The whole app runs with one command (`npm run dev`), as the brief asks, with no separate backend server and no CORS setup.
- It is the stack I know best. I used Next.js as a BFF in a production CRM, so I could spend the time on the problem instead of on setup.
- Trade-off: frontend and backend are not separate services. For this app size that is fine. If the backend grew or had to serve other clients, I would split it out.

**Why SQLite**
- No database server to install: the database is one file, so anyone can clone the repo and run the app at once.
- It has real transactions, which this app needs (see below).
- Trade-off: it is not made for many app servers writing at the same time. In production I would move to PostgreSQL with the same transaction design (lock the event row with `SELECT ... FOR UPDATE`).

**Why Node's built-in `node:sqlite` with plain SQL, not an ORM**
- My first plan was Prisma, but Prisma could not download its engine binaries in my environment, so I could not run or test it. Then I tried `better-sqlite3`, but checked a clean install and found it compiles native code during `npm install`, which can fail on a machine without build tools. The goal "runs with one command" matters more than the library, so I moved to `node:sqlite`, which is built into Node: nothing native to install.
- The app has only two tables and a few queries, so plain SQL stays short and readable. All the important rules are in one file (`lib/seats.ts`).
- The API is synchronous, so a transaction cannot be interrupted by other code in the same process.
- Trade-offs: `node:sqlite` is still marked experimental and needs Node 22.13+. There is no type-safe query builder and no migration tool: the schema is created with `CREATE TABLE IF NOT EXISTS` at startup (`lib/db.ts`). With more tables or a team, I would add Drizzle or Prisma for migrations.

### Business logic decisions

- **No overbooking, even under load.** "Is there a free seat?" and "save the signup" run in one `BEGIN IMMEDIATE` transaction. It takes SQLite's write lock before reading, so two signups (even from two processes) cannot both see the last free seat. A test proves this (see Tests).
- **Cancel and promote are one step.** Cancelling a confirmed spot and moving the first waitlisted person up happen in the same transaction. If anything fails, nothing changes, so a seat is never lost.
- **Only promote when a seat is really free.** When a waitlisted person leaves the waitlist, nobody is promoted, because no confirmed seat was freed.
- **Secret cancel link instead of login.** Each signup gets a random 192-bit token. The personal page `/r/[token]` is the only way to see your status and cancel. This blocks cancelling someone else's spot by typing their email. The page sends `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, so the token does not leak to other sites or search engines.
- **Duplicate emails are blocked by the database,** not only by code: a partial unique index on `(event_id, email)` for active signups. Cancelled rows are ignored, so a person who cancelled can sign up again (at the end of the line).
- **Waitlist position is calculated, not stored.** Signups use an auto-increment id, which is also the signup order. A person's position is "how many waitlisted people have an id less than or equal to mine". When someone leaves, nobody else's row has to be updated.
- **Privacy:** the public event page shows names only, never emails.
- **Time zones:** the browser converts the `datetime-local` value to UTC before sending it. The server stores UTC and every page shows the time in the viewer's own time zone.
- **Errors:** expected errors (missing name, duplicate email, invalid link) are shown in the form. Unexpected errors are logged on the server and the user sees a general message.

## Tests

Run with `npm test` (Vitest). I tested the business rules in `lib/seats.ts`, not the UI, because a bug there breaks the core promise of the app (correct seats, fair waitlist, safe cancel). A small UI bug is visible and cheap to fix; an overbooked event or a lost seat is not.

| Test | Why it matters |
|---|---|
| **8 processes race for the last seat → exactly 1 confirmed** (`tests/concurrency.test.ts`) | The riskiest bug in this app. It uses real separate processes and a real SQLite file, not mocks. I checked that the test is meaningful: when I removed the transaction, it failed with all 8 people confirmed for 1 seat. |
| Full event → waitlist with the correct position | The core rule of the brief. |
| Confirmed person cancels → first waitlisted person is promoted, and the rest move up | The core rule of the brief. |
| Waitlisted person leaves → nobody is promoted | An easy mistake that would overbook the event. |
| Cancel needs the right token, and works only once | Security: nobody can cancel another person's spot. |
| Same email twice (different case) is rejected | Data rule from my assumptions. |
| Person who cancelled can sign up again, at the end | Checks that the partial unique index works as intended. |
| No sign up or cancel after the event starts | Rule from my assumptions. |
| Public event data never contains emails | Privacy. |

I also clicked through the full flow in a real browser: create an event, sign up, join the waitlist, duplicate email error, cancel, automatic promotion, leave the waitlist, invalid link, and the mobile layout.

## What is not done, and what I would do next

Not done on purpose (to stay within 3 hours):
- **Login / organizer accounts.** Anyone can create an event. Next: organizer accounts so only the owner can manage an event and see attendee emails.
- **Real emails.** The private link is shown on screen only. Next: send the link by email at sign up, and send an email when someone is promoted from the waitlist.
- **Edit or delete an event, change capacity.** Next: edit capacity. When capacity grows, promote people from the waitlist using the same promotion logic.
- **Rate limiting and bot protection** on sign up and create forms.
- **UI tests** (for example Playwright) for the main flow.
- **Production setup:** PostgreSQL, migrations, deployment, logging and monitoring.

## Time spent

About _X_ hours _Y_ minutes in total (_fill in your real time_).

## AI usage notes

I used an AI coding assistant (Claude Code) for this project. These are the cases where its output was wrong, or where I did not accept it without checking.

**1. The database library: two choices that did not survive a clean install**
- *Suggested:* Prisma with SQLite, then `better-sqlite3` after Prisma could not download its engine binaries.
- *What was wrong:* `better-sqlite3` worked on my machine, but a clean install showed that it can compile native code during `npm install`. That fails on a computer without build tools.
- *What I did instead:* moved to Node's built-in `node:sqlite`. The cost is that the app needs Node 22.13 or newer.

**2. The last-seat test: a passing test is not proof**
- *Suggested:* a `BEGIN IMMEDIATE` transaction, and a test where 8 processes race for one seat. The test passed.
- *Why I did not trust it yet:* a race test can also pass because the processes never really overlap.
- *How it was checked:* with the transaction removed, the same test fails with all 8 people confirmed for 1 seat. With the transaction back, exactly 1 is confirmed.

**3. An AI code review that was partly wrong**
- *Suggested:* that `revalidatePath` has almost no effect here, because the pages already use `force-dynamic`.
- *What was wrong:* `force-dynamic` only matters when a page is requested. After a cancel, the user stays on the same page. Without `revalidatePath`, the cancel response contains no new page content, so the old status would stay on screen until a reload. This was checked by sending the cancel request with and without that line.
- *What I did instead:* kept `revalidatePath`. From the same review I accepted two other points: a stricter check for the duplicate email error, and a clearer warning to save the private link.
