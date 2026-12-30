# End-to-end checks and screenshots

Two scripts in `scripts/` exercise the real app instead of isolated functions:

| Script | Command | What it does |
| --- | --- | --- |
| `scripts/e2e-backend.mjs` | `npm run e2e` | Calls the real Convex functions the way the website does: books, double-books, reschedules, cancels, trips the spam limits. 38 checks. |
| `scripts/screenshots.mjs` | `npm run screenshots` | Opens the real pages in Chrome, drives the booking flow through the UI, and saves a picture of every page to `docs/screenshots/`. |

They need a running backend and a host to book with. You do **not** need Clerk, Stripe or Resend for the guest-side
checks.

## 1. A throwaway local backend (no account needed)

Convex can run a private local deployment for automated agents and tests:

```bash
# in a COPY of the repo, so your own .env.local is not touched
CONVEX_AGENT_MODE=anonymous npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.example.com
CONVEX_AGENT_MODE=anonymous npx convex dev          # keep running; backend on http://127.0.0.1:3210
```

It writes `.env.local` with `NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210`. Data lives only on your machine.
(`CLERK_JWT_ISSUER_DOMAIN` is only needed so the auth config loads; any URL works for guest-only testing.)

## 2. Seed a demo host

Hosts normally get created when someone signs up through Clerk. For a throwaway deployment, import rows directly:

```bash
# users.jsonl  (one line)
{"clerkId":"demo_host_1","email":"alex@example.com","name":"Alex Morgan","username":"alex","timezone":"Europe/Berlin","weeklyHours":[{"day":1,"start":"09:00","end":"17:00"},{"day":2,"start":"09:00","end":"17:00"},{"day":3,"start":"09:00","end":"17:00"},{"day":4,"start":"09:00","end":"17:00"},{"day":5,"start":"09:00","end":"13:00"}],"bufferMinutes":15,"minNoticeMinutes":240,"maxDaysAhead":60,"blockedDates":[]}

CONVEX_AGENT_MODE=anonymous npx convex import --table users --append users.jsonl
CONVEX_AGENT_MODE=anonymous npx convex data users          # copy the _id
```

```bash
# eventTypes.jsonl  (replace USER_ID)
{"userId":"USER_ID","title":"30 min intro call","slug":"intro","description":"A relaxed first chat.","durationMinutes":30,"location":"https://meet.example.com/alex-intro","color":"#9a5b5e","isActive":true}

CONVEX_AGENT_MODE=anonymous npx convex import --table eventTypes --append eventTypes.jsonl
```

## 3. Backend end-to-end script

```bash
CONVEX_URL=http://127.0.0.1:3210 HOST_USERNAME=alex EVENT_SLUG=intro npm run e2e
```

It uses the same client library as the website, so it goes through the same validation, transactions and scheduler.
Checks, in order:

- **Public data:** no email, account id or iCal link in the host payload; location withheld before booking.
- **Slots:** only weekdays, inside the host's hours *in the host's time zone*, none sooner than the minimum notice, sorted.
- **Booking:** a token and booking id come back; the slot and the buffered neighbours disappear; the slot after the buffer
  is still open; double-booking, bad email, empty name, unknown time zone and a time that is not a slot are all refused with
  the right message.
- **Guest view:** the manage data is right, shows the location only after booking, exposes no host email, unknown token gives nothing.
- **Reschedule:** the guest's own time shows as free while rescheduling (and stays blocked otherwise); the booking moves;
  old time frees, new time blocks; same time, onto someone else's booking, and made-up tokens are refused; a booking can move
  by 30 minutes onto its own buffer.
- **Cancel:** state and `cancelledBy`, the slot frees, cancelling twice is harmless, rescheduling a cancelled booking is refused.
- **Abuse:** the honeypot looks like success but stores nothing; a fourth upcoming booking with one host is refused; more than
  five bookings in an hour are refused.

The script cancels everything it books. It exits with a non-zero code on any failure, so it can run in CI against a
disposable deployment.

**Result on the last run: all 38 checks passed.**

Scheduled work is easy to confirm too:

```bash
CONVEX_AGENT_MODE=anonymous npx convex data _scheduled_functions
```

Each booking shows a `confirmed` job (completed) and a `reminder` job still pending for 24 hours before the meeting, with
`expectedStart` set; cancelled bookings show a `cancelled` job.

### What was also checked, by hand, on the same deployment

The calendar-feed path needs a signed-in host to connect a link, so it was driven with a temporary test helper (not part of
the repo) that set a feed address on the demo host and called the internal `calendar:store` and `calendar:sync` functions.
Result: an imported busy block removed its slot; booking that slot was refused ("That time was just taken"); a result for an
old link was ignored; an unreachable feed saved a readable error and **kept the last good busy data**; an empty feed freed
the slot again. (A real feed over the internet was not reachable from the test machine.)

## 4. Screenshots

```bash
BASE_URL=http://localhost:3000 HOST_USERNAME=alex EVENT_SLUG=intro \
  STORAGE_STATE=.auth/host.json ONBOARDING_STATE=.auth/new-user.json npm run screenshots
```

| Variable | Meaning |
| --- | --- |
| `BASE_URL` | Where the app runs. Use a production build (`npm run build && npm start`) to avoid the Next.js dev badge. |
| `HOST_USERNAME`, `EVENT_SLUG` | The seeded host and event. |
| `STORAGE_STATE` | A Playwright session file for the host, so signed-in pages can be captured. Without it those pages are skipped. |
| `ONBOARDING_STATE` | A session for a user who has not finished onboarding (for the onboarding page). Optional. |
| `FAKE_CLERK_COOKIES=1` | Only when running with placeholder Clerk keys, to stop Clerk redirecting the browser to a domain that does not exist. |
| `OUT_DIR` | Where to save pictures (default `docs/screenshots`). |

It drives Google Chrome through `playwright-core` (no browser download). The guest part uses the **real UI**: it opens the
booking page, picks a time, fills the form, books, opens the manage link, reschedules, then cancels. That makes the script a
UI smoke test as well as a camera: if any of those steps broke, it would fail waiting for the expected text.

### Creating `STORAGE_STATE` for a real Clerk account

Sign in once in a Playwright-controlled browser and save the session:

```js
import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto("http://localhost:3000/sign-in");
// sign in by hand in the window, then press Enter in the terminal
await new Promise((r) => process.stdin.once("data", r));
await context.storageState({ path: ".auth/host.json" });
await browser.close();
```

Add `.auth/` to `.gitignore` before committing anything: that file is a logged-in session.

### What was done for the screenshots in this repo

No Clerk application is connected to the development machine, so the signed-in pages were captured from a **throwaway copy
of the app** (never committed) with two changes:

1. The Clerk provider was replaced by a small local identity provider that signs a token for the seeded host; Convex
   was told to trust that issuer. The dashboard therefore showed **real data from the real backend**, just for a fake login.
2. The page-level "must be signed in" check was switched off.

Everything else (every component, every query, every page) is the code in this repository. The only pages that cannot be
shown faithfully without Clerk are `/sign-in` and `/sign-up`, whose form is loaded from Clerk's servers. They are saved as
`*-frame-only.png` and show just Slotify's side of the page.

See the [gallery](screenshots/README.md).
