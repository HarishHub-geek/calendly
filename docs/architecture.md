# Architecture

Slotify is a scheduling app: a **host** publishes event types and weekly hours, a **guest** books a time on a public
page, and both get emails with calendar invites.

## The pieces

```mermaid
flowchart LR
    subgraph Browser
      UI[Next.js pages and components]
    end
    subgraph Vercel or any Node host
      NX[Next.js server<br/>pages, metadata, Clerk middleware]
    end
    subgraph Convex
      Q[Queries and mutations<br/>convex/*.ts]
      A[Actions<br/>emails, Stripe, calendar fetch]
      DB[(Database)]
      S[Scheduler and cron]
    end
    Clerk[(Clerk<br/>identity)]
    Stripe[(Stripe<br/>billing)]
    Resend[(Resend<br/>email)]
    Feed[(Host's calendar<br/>iCal feed)]

    UI -- live queries and mutations --> Q
    UI -- sign-in --> Clerk
    NX -- session check --> Clerk
    Q <--> DB
    Q -- schedules --> S
    S --> A
    A -- send --> Resend
    A -- checkout, portal --> Stripe
    A -- fetch --> Feed
    Clerk -- webhook: user.updated, user.deleted --> A
    Stripe -- webhook: subscriptions --> A
```

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js App Router, React 19, Tailwind, shadcn/ui | Pages, forms, the booking widget. Almost everything is a client component talking to Convex. |
| Backend | Convex | Data, business rules, scheduled jobs, webhooks. All rules live here, never only in the browser. |
| Identity | Clerk | Sign-up and sign-in. Convex trusts Clerk's tokens. |
| Email | Resend through the `@convex-dev/resend` component | Durable sending with idempotency keys. |
| Billing | Stripe through the `@convex-dev/stripe` component | Checkout, portal, and a synced copy of subscriptions. |

## Why Convex

- **Live queries.** The booking page subscribes to open slots. When someone else books, the slot disappears
  from every open page without any polling code.
- **Transactions.** A mutation runs as one serializable transaction. The "is this slot still free, then book it"
  step is race-free without locks (see [booking flow](features/booking-flow.md)).
- **Scheduler.** Emails and reminders are scheduled from inside the same transaction that changes the booking, so
  you never get a booking without its email job or the reverse.

## Folder map

```
app/                    Next.js routes
  page.tsx                landing page
  [username]/             public host page, and [slug]/ the booking page
  b/[token]/              guest's manage page (reschedule or cancel)
  dashboard/              host area: overview, event-types, availability, settings
  onboarding/, sign-in/, sign-up/
components/
  booking/                booking widget, slot picker, manage page, public shell
  dashboard/              shell, bookings panel, event-type form, calendar-sync card
  landing/, ui/ (shadcn)
convex/
  schema.ts               tables and indexes
  public.ts               everything guests may call (no login)
  users.ts, eventTypes.ts, bookings.ts   host-only functions
  emails.ts               builds and sends all emails (action)
  calendar.ts, crons.ts   iCal feed sync and its 15-minute timer
  billing.ts, accounts.ts, http.ts   Stripe, account cleanup, webhooks
  lib/                    plain TypeScript, no database: slots, availability, ics, ical, plan, usernames...
tests/                  Vitest unit tests for convex/lib
proxy.ts                Clerk middleware (Next 16 name for middleware)
docs/                   you are here
```

**The rule that shapes the code:** anything that is pure logic (slot maths, validation, parsing invites and feeds)
lives in `convex/lib/` as ordinary functions with no database access. That keeps it unit testable and lets the
same code run in the browser forms and in the backend.

## Data model

```mermaid
erDiagram
    users ||--o{ eventTypes : owns
    users ||--o{ bookings : hosts
    eventTypes ||--o{ bookings : "booked as"
    users ||--o{ externalBusy : "calendar feed"
    users {
      string clerkId
      string username
      string timezone
      array weeklyHours
      number bufferMinutes
      number minNoticeMinutes
      number maxDaysAhead
      array blockedDates
      string icalUrl
    }
    eventTypes {
      string title
      string slug
      number durationMinutes
      string location
      boolean isActive
      array questions
      number deletedAt
    }
    bookings {
      number startAt
      number endAt
      string guestEmail
      string status
      string cancelToken
      number rescheduleCount
    }
    externalBusy {
      number start
      number end
    }
```

Decisions worth knowing:

- **Bookings snapshot the event.** `title`, `durationMinutes` and `location` are copied onto the booking, so editing an
  event later never rewrites history (and a rescheduled booking keeps the length the guest booked).
- **Event types are soft-deleted** when bookings point at them (`deletedAt`), hard-deleted otherwise.
- **Times are stored in UTC milliseconds.** Wall-clock hours (`"09:00"`) are stored only for the weekly schedule and are
  interpreted in the host's time zone each time, which is what makes daylight saving correct.
- **One schedule per user**, stored on the user document. (A comment in `schema.ts` marks where to split it out if
  users ever need several.)
- **Indexes** are chosen for the exact queries: `bookings.by_host_start` (dashboard and busy-time lookups),
  `by_cancelToken` (guest links), `by_guestEmail` (abuse limits), `externalBusy.by_user_start`, `users.by_username`,
  `by_clerkId`, `by_icalUrl`.

## Authentication and authorization

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as Clerk
    participant X as Convex
    B->>C: sign in
    C-->>B: session + JWT for Convex
    B->>X: query/mutation with JWT
    X->>X: verify against CLERK_JWT_ISSUER_DOMAIN
    X->>X: requireUser(): find users row by clerkId
```

Three kinds of caller:

1. **Host** (signed in). Functions call `requireUser(ctx)` (`convex/lib/auth.ts`). Every host function also checks
   ownership (`booking.hostId === user._id`, `eventType.userId === user._id`).
2. **Guest** (nobody). Only `convex/public.ts` is for them. It never returns the host's email, Clerk id, iCal link,
   or the meeting location before booking (`publicHost` and `publicEventType` choose the fields).
   A guest's only credential is the long random `cancelToken` in their email link.
3. **Systems** (Clerk, Stripe webhooks, the scheduler). Verified by signature (`svix`, Stripe) or by being internal
   functions that the browser cannot call.

Next.js also checks the session before rendering dashboard pages (`components/protected.tsx`), but that is a
convenience: the backend re-checks on every call.

## Time handling

All the hard cases (daylight saving, half-hour zones, a guest in another zone) are handled in one place,
`convex/lib/slots.ts`. See [availability and slots](features/availability-and-slots.md).

## Email and background work

Nothing slow happens inside a user's request. Mutations save data and **schedule** an internal action
(`ctx.scheduler.runAfter(0, ...)`); the action builds and sends emails. If Resend is down the booking is still saved.
See [emails and invites](features/emails-and-invites.md) and [reschedule and reminders](features/reschedule-and-reminders.md).

## Next.js specifics

This project uses a recent Next.js with Cache Components and Partial Prerendering. Two consequences:

- Pages that read the signed-in user sit inside `<Suspense>` (see `app/dashboard/layout.tsx`).
- The Clerk middleware file is named `proxy.ts`. `AGENTS.md` in the repo root tells automated assistants to read
  the bundled Next docs in `node_modules/next/dist/docs/` before changing framework-level code.

## Security summary

| Risk | Control |
| --- | --- |
| Guest reads host data | `public.ts` returns picked fields only; no email, no location before booking |
| Two guests take one slot | Re-check inside the booking transaction |
| Bots and email abuse | Honeypot, per-email limits ([details](features/abuse-protection.md)) |
| Someone cancels another's booking | 64-character random token required |
| SSRF through the calendar link | https only, no IPs or localhost, no ports or credentials, redirects re-validated, size and time limits |
| Forged webhooks | Signature checks (`svix` for Clerk, the Stripe component for Stripe) |
| Open redirect after Stripe | `safeOrigin()` allow-list in `billing.ts` |
| HTML injection in emails | Every value goes through `esc()` in `emailTemplate.ts` |
| Secrets in git | `.env*` ignored; `.env.example` has names only |
