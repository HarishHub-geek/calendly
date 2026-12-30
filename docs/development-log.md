# Development log

A record of the work done on this repository: what was decided, what went wrong, and how each problem was solved.
Newest work is last. Commit hashes refer to `git log`.

## 0. Starting point

The project was an existing, unversioned Next.js app ("Slotify", a Calendly-style scheduler) with a Convex backend,
Clerk sign-in, Stripe billing and Resend email: 109 untracked files and no commits. It already type-checked and linted
cleanly and had 15 unit tests.

## 1. Getting the code into git

**Goal:** put the project on GitHub with a clean, readable history under the owner's personal GitHub identity.

- Split the whole project into **34 logical commits**, in dependency order: project config, helpers, UI primitives,
  hooks, the Convex backend (schema, auth, slot logic, emails, functions), then the pages (landing, auth, onboarding,
  dashboard, booking). Each commit is one coherent unit.
- Commit messages are short and plain, in the owner's style, and **carry no co-author trailer** (an earlier attempt had
  added one, and the history was rebuilt without it before anything was pushed).
- Created `origin` pointing at the GitHub repository. A typo (`git add .git remote add ...`) had been treated as a file
  name; the right command is `git remote add origin <url>`.

**Problem: push rejected with 403.** The commits were authored as the personal account, but Windows had saved a
*different* GitHub account in its credential store, and git used that one to push.
**Fix:** keep both accounts and tell git which one this repo uses:

```bash
git config --local credential.username <personal-account>
git remote set-url origin https://<personal-account>@github.com/<personal-account>/calendly.git
```

Git Credential Manager then asks for (and stores) the right login for this repository only.

## 2. Audit and plan

Before changing anything the whole codebase was read (schema, every Convex function, the booking widget, emails, ICS,
billing, webhooks). Type check and lint were clean. The audit produced a list of about 45 ideas. They were then cut to
what most users would actually use, and the rest were left out on purpose (see [roadmap](roadmap.md)).

**Selected, in order of value:**

1. Abuse protection for the public booking form
2. Real calendar invites (Accept/Decline, in-place updates) and a copy for the host
3. Reschedule
4. Reminder emails
5. Calendar check, so external events block times
6. Real README, `.env.example`, CI

Already present and therefore skipped: reserved usernames, copy-link buttons.

## 3. Implementation, one small commit at a time

### 3.1 Abuse protection
- Added the `by_guestEmail` index and a pure `bookingLimitError()` with 5 tests.
- Wired it into `createBooking`; added the honeypot field to the form.
- See [abuse protection](features/abuse-protection.md).

### 3.2 Calendar invites
- Rewrote `buildIcs`: `REQUEST` with organizer and attendee, `SEQUENCE`, optional deterministic timestamp for tests.
- **Bug found and fixed:** line folding counted characters, not UTF-8 bytes, so non-ASCII text could be cut mid-character.
- 6 tests.
- See [emails and invites](features/emails-and-invites.md).

### 3.3 Reschedule and reminders
- `busyRanges` / `openSlots` accept an `ignore` booking id so a guest's own slot looks free.
- `emails.sendForBooking` extended with `rescheduled` and `reminder` kinds; hosts now get a calendar file too.
- New mutation `rescheduleByToken`; `public.slots` accepts `rescheduleToken`.
- Reminders are scheduled 24 hours ahead and **drop themselves** if the booking moved or was cancelled
  (the `expectedStart` check), which avoided having to track and cancel scheduler job ids.
- UI: the day/time picker was extracted from the booking widget into `SlotPicker` so the manage page could reuse it;
  the widget keeps it mounted so *Back* preserves the guest's month and day.
- **Small bug caught while building the UI:** an edit left a template literal unterminated; type check caught it
  immediately.
- See [reschedule and reminders](features/reschedule-and-reminders.md).

### 3.4 Project housekeeping
- A real README, `.env.example`, `.gitattributes` (line endings), and a GitHub Actions workflow
  (type check, lint, tests).
- **Problem:** `.gitignore` had `.env*`, which also ignored `.env.example`. **Fix:** an exception line `!.env.example`.
- **Build check:** `npm run build` compiled and type-checked, then failed at prerender with "No address provided to
  ConvexReactClient" because this machine has no `.env.local`. With placeholder values the full production build
  succeeded. (The CI workflow deliberately does not run the build for this reason.)

### 3.5 Calendar check (iCal import)
- **Decision:** feed URL instead of OAuth (see [calendar sync](features/calendar-sync.md)).
- Added `ical.js`; wrote `busyFromIcs` and `normalizeFeedUrl` with 8 tests covering repeating events, excluded and moved
  instances, time zones, ignored event kinds and URL safety.
- Added the `externalBusy` table and a `by_icalUrl` index; `busyRanges` now includes imported busy time, so both the slot
  list and the final booking check respect it.
- `calendar.ts`: connect, disconnect, refresh, sync (action), store (transaction); `crons.ts`: every 15 minutes.
- `convex/_generated/api.d.ts` was updated by hand (no deployment is connected here); it regenerates with
  `npx convex dev`.
- Account deletion now also removes imported busy rows.
- UI: a "Your calendar" card on the Availability page.

### 3.6 Final polish
- **Duplicate events.** The website's *Add to calendar* button used the cancel token as the event id, while emails use the
  booking id, so a guest using both got two events. `createBooking` now also returns `bookingId`, and the button uses it.

## 4. Problems we hit along the way

| Problem | Cause | Resolution |
| --- | --- | --- |
| `git push` 403 | Windows credential store held a different GitHub account | Pin the username per repo (above) |
| Commit message trailers the owner did not want | Tool default | History rebuilt before push; none since |
| `.env.example` not committed | `.env*` ignore pattern | Added `!.env.example` |
| ICS test failed on a correct file | Long lines are folded, the test searched for an unfolded line | Test now unfolds first (the code was right) |
| All tests fail with "failed to find the current suite" | Intermittent test-runner problem on Windows | **Not fully solved.** Cache disabled; rerun fixes it. Details in [automated tests](automated-tests.md) |
| Production build fails locally | Missing Convex URL and Clerk keys | Expected; use real or placeholder values |

## 5. What was verified, and what was not

Verified here:

- `npx tsc --noEmit`: clean
- `npm run lint`: 0 errors (4 warnings in generated files)
- `npm test`: 34 passing
- `npm run build`: succeeds with placeholder environment values

**Not verified here**, because no Convex deployment, Clerk app, Resend key or Stripe account is connected on the
development machine: the real flows (booking, reschedule, reminder delivery, calendar-feed fetch, checkout,
webhooks). They are covered by the [manual testing guide](manual-testing.md) and should be run once after
[setup](setup.md).

## 6. Documentation

All of `docs/` and the README were written at the end, from the code as it stands, including how to set up every service
and a step-by-step manual test of every feature.

## 7. Real-backend testing, screenshots and UI fixes

**Goal:** finally exercise the code against a running backend instead of only reasoning about it, photograph every page,
and improve whatever the pictures showed.

### Running the real backend without any accounts
- Convex can run a private local deployment (`CONVEX_AGENT_MODE=anonymous npx convex dev`). It was started in a **separate copy
  of the repository**, so the developer's own `.env.local` and running dev server were never touched.
- First attempt failed because a Windows folder junction made Convex resolve packages outside the project; a real copy of
  `node_modules` fixed it.
- The auth config reads `CLERK_JWT_ISSUER_DOMAIN`, so a placeholder value was set to let the functions load.
- A demo host, event types and bookings were seeded with `convex import`.

### The backend e2e script (`scripts/e2e-backend.mjs`)
- Drives `public:*` through the same client the browser uses.
- **38 checks, all passing** on the first full run: slots only in the host's Berlin hours, buffers, double-booking refused,
  validation messages, reschedule (including moving onto the booking's own buffer), cancel, honeypot, both spam caps.
- The scheduler table confirmed that every booking queued a confirmation (completed) and a reminder (pending, 24 hours before,
  with `expectedStart`).
- The script left an extra booking behind, which showed up in the dashboard screenshots as "Guest 4"; it now cancels it.

### The calendar path
Needs a signed-in host, so it was driven with a temporary helper (not committed). Imported busy time blocked a slot and
a booking attempt was refused; stale and unreachable feeds behaved as designed (error saved, last good data kept).

### Screenshots (`scripts/screenshots.mjs`)
- Uses `playwright-core` with the installed Chrome (no browser download).
- **Problem:** Chrome could not open any page with placeholder Clerk keys: Clerk's middleware redirected to a handshake on
  a domain that does not exist. **Fix:** present the cookies Clerk sets for a signed-out visitor (`__client_uat=0`,
  `__clerk_db_jwt`), which makes it skip the handshake.
- **Problem:** the dashboard needs a signed-in user and there is no Clerk app here. **Fix (throwaway copy only):** a tiny local
  OIDC provider (discovery, JWKS and a signed token, about 25 lines of Node) plus swapping Clerk's provider for Convex's
  generic one. Convex verified the token like any other, so the pages showed real data. Nothing of this is in the repository.
- The guest part of the script uses the real UI end to end (pick, fill, book, manage, reschedule, cancel), so it doubles as
  a UI smoke test.
- 31 screenshots: guest flow, every host page, dark mode, phone width. Sign-in and sign-up are labelled `frame-only` because
  Clerk's form cannot load with placeholder keys.

### Improvements driven by looking at the screenshots
| What the pictures showed | Change |
| --- | --- |
| Confirmation and manage pages gave a time with no time zone. A guest in another zone could misread it. | Both now state the zone ("Asia/Calcutta time"). |
| Dashboard times had no zone, and a host cannot tell what time it is for the guest. | A line says which zone the times are in; the guest's local time shows when it differs. |
| On a phone each booking card was very tall (the date badge sat on its own row). | Compact rows with the badge beside the text and a full-width cancel button. |
| On the 30th of a month the calendar shows an almost empty month. | If a month has no open times, the picker moves on to the next one (up to 3 months) unless the guest has already navigated. |
| The onboarding screenshot showed the dashboard (the demo user had already onboarded). | The script takes a second session for a user who has not finished onboarding. |

### Honest notes
- The local backend could not reach the internet for the calendar-feed fetch, so that part was tested through the internal
  store function, not a real Google feed.
- Email sending was not exercised (no Resend key); the jobs ran and skipped sending as designed.
- Stripe and Clerk were not exercised.
- The test-runner glitch from section 4 happened again during this work and again cleared on rerun.

## Commit history at a glance

| Phase | Commits (approx.) | Examples |
| --- | --- | --- |
| Initial import | 34 | `initial commit: gitignore and readme`, `convex schema and config`, `landing page` |
| Abuse protection | 2 | `add guest email index and booking limit check`, `throttle repeat bookings and add honeypot field...` |
| Invites | 1 | `make calendar invites real invites and fold long lines by bytes` |
| Reschedule and reminders | 5 | `let slot lookups ignore one booking...`, `add guest reschedule mutation...`, `let guests reschedule from the manage booking page` |
| Housekeeping | 5 | `write a real readme`, `run typecheck, lint and tests in CI`, `track the env example file` |
| Calendar check | 8 | `parse busy time out of ical feeds, with tests`, `sync calendar feeds on connect and every 15 minutes` |
| Polish and docs | several | `use the booking id in add-to-calendar...`, documentation commits |
| E2E, screenshots, UI fixes | about 10 | `add backend e2e script...`, `show the time zone on the confirmation and manage pages`, `jump to the next month...` |
