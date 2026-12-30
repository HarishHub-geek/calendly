# Automated tests

Run with `npm test` (Vitest, about one second). CI runs them with the type check and lint on every push
(`.github/workflows/ci.yml`).

## What is covered

| File | Tests | What it proves |
| --- | --- | --- |
| `tests/slots.test.ts` | 7 | Slots land inside the host's hours; daylight saving keeps the host's wall-clock time; buffers, minimum notice, days ahead, days off and existing bookings remove the right slots |
| `tests/availability.test.ts` | 4 | The availability validator accepts split days and `24:00`, rejects overlaps, off-grid times, silly values |
| `tests/username.test.ts` | 4 | Username rules, reserved names, normalization |
| `tests/booking-limits.test.ts` | 5 | Hourly and per-host booking caps; cancelled and past bookings do not count |
| `tests/ics.test.ts` | 6 | Invite methods (`PUBLISH`, `REQUEST`, `CANCEL`), organizer and attendee, sequence, escaping, byte-based line folding |
| `tests/ical.test.ts` | 8 | Feed parsing: UTC and named zones, repeating events with excluded and moved instances, ignoring all-day / free / cancelled events, window limits, merging, URL safety rules |

**34 tests in 6 files.**

All of these test **plain functions** in `convex/lib/`. That was a design choice (see [architecture](architecture.md)):
the logic that is easy to get wrong (time zones, recurrence, invites) is separated from the database so it can be tested
fast and exhaustively.

## End-to-end script (real backend)

`npm run e2e` runs 38 checks against a real Convex deployment through the same client the website uses: booking,
double-booking, buffers, reschedule, cancel and the spam limits. It covers the Convex functions that the unit tests above
deliberately leave out. See [end-to-end checks and screenshots](e2e-and-screenshots.md). It needs a running deployment and a
seeded host, so it is not part of `npm test` or CI.

## What is not covered by automated tests

These need real services or a browser and are verified by hand with the [manual testing guide](manual-testing.md):

- Plan gating and the Clerk and Stripe webhooks (the guest-side functions are covered by `npm run e2e`).
  Testing them with `convex-test` is a good next step, but the Stripe and Resend components need mocking first.
- The React screens (booking widget, manage page, dashboard).
- Email delivery, Stripe checkout and the Clerk and Stripe webhooks.
- The full calendar-feed round trip.

## Other checks

| Command | Checks |
| --- | --- |
| `npx tsc --noEmit` | Types across the app and Convex functions |
| `npm run lint` | ESLint. Four harmless warnings come from generated files in `convex/_generated/` |
| `npm run build` | Production build. Needs real (or placeholder) `NEXT_PUBLIC_CONVEX_URL` and Clerk keys, or prerendering fails with "No address provided to ConvexReactClient" |

## Known issue: intermittent "failed to find the current suite"

Occasionally every test file fails at once with:

```
Error: Vitest failed to find the current suite.
TypeError: Cannot read properties of undefined (reading 'config')
```

- It happened on Windows several times, always on the **first run after a pause or after files changed**; the very next
  run passes.
- It is not a problem in the tests (no test code runs at all).
- Deleting Vitest's on-disk transform cache (`node_modules/.vitest-cache`) cleared it once. `vitest.config.ts` now turns
  that cache off. The failure was seen once more after the cache was disabled, and has not been reproduced in
  more than ten runs since, so the cause is **not fully identified**.
- **What to do:** run the tests again. If it persists, delete `node_modules/.vitest-cache` and `node_modules/.vite`.
  Do not "fix" test files; they are fine.

## Adding a test

Put pure logic in `convex/lib/<name>.ts`, add `tests/<name>.test.ts`, import from `"vitest"`, and follow the style in
`tests/slots.test.ts` (a small `base` input object and one behaviour per test).
