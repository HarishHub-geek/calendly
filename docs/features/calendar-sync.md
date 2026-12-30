# Calendar check (iCal feed import)

**What it is:** the host pastes the private iCal address of their Google, Outlook or Apple calendar. Events in that
calendar then block booking times, so nobody is booked on top of a dentist appointment made somewhere else.

**Code:** `convex/lib/ical.ts` (parser), `convex/calendar.ts` (sync), `convex/crons.ts` (timer),
`convex/lib/booking.ts` (`busyRanges`), `components/dashboard/calendar-sync.tsx` (settings card).
**Tests:** `tests/ical.test.ts`.

## Why this approach

Double-booking against outside events is the main reason people use a scheduling tool at all. The "proper" way is
Google and Microsoft OAuth, but that needs registered developer apps, review processes and secrets that this project
does not have. Every calendar app can instead publish a **private feed address** in the standard iCal format.
Reading that feed gives most of the value with **no credentials, no review, and it works with any calendar**.
The trade-off is freshness (minutes, not instant) and that it is read-only. It cannot write the booking back
(the emailed invite does that).

## How it works

```mermaid
sequenceDiagram
    participant H as Host
    participant M as calendar.ts mutations
    participant A as calendar.sync (action)
    participant F as Calendar server
    participant DB as externalBusy table
    H->>M: connect(url)
    M->>M: validate url, save on user
    M->>A: schedule sync now
    A->>F: GET feed (20 s timeout)
    F-->>A: .ics text
    A->>A: busyFromIcs(text, now-1d, now+maxDays+1d)
    A->>DB: replace this host's rows (one transaction)
    Note over A,DB: repeated every 15 min by the cron for every connected host
```

1. **Connect.** `connect` validates the address with `normalizeFeedUrl` and saves it on the user.
2. **Sync.** The action `sync` downloads the feed and extracts busy time.
3. **Store.** `store` deletes the host's old rows and inserts the new ones in a single transaction, so guests never see
   a half-updated state. It first checks the host still has the same link, so a sync that was in flight when they
   disconnected cannot resurrect the data.
4. **Use.** `busyRanges()` adds `externalBusy` rows to the busy list. That list feeds the slot picker **and** the
   booking transaction, so an external event blocks both what guests see and what the server will accept.
5. **Refresh.** `crons.ts` runs `syncAll` every 15 minutes; it queues one `sync` per connected host so a slow or broken
   feed cannot delay the others. *Refresh now* in settings queues one immediately.

## What counts as busy

`busyFromIcs` uses the `ical.js` library, then:

| Event | Result |
| --- | --- |
| Normal timed event | busy |
| **Repeating** event (`RRULE`) | expanded into every occurrence in the window; repeat-forever rules are capped (20,000 steps) |
| Excluded date (`EXDATE`) | skipped |
| **Moved** instance (`RECURRENCE-ID`) | the moved time is used, the original is not |
| Named time zone (`TZID`) | converted correctly; the feed's own `VTIMEZONE` definitions are registered first |
| **All-day** events | ignored (birthdays and holidays should not block a day) |
| Marked **Free** (`TRANSP:TRANSPARENT`) | ignored |
| `STATUS:CANCELLED` | ignored |

Overlapping or touching blocks are merged, so a busy day becomes a handful of rows. **Only start and end times are
stored. Event titles, descriptions and attendees are never saved.**

## Safety (the host supplies a URL that our server fetches)

This is a classic server-side request forgery risk, so `normalizeFeedUrl` and `sync` apply these rules:

- `https` only (`webcal://` is rewritten to `https://`).
- No IP addresses, `localhost`, single-label names, `.local`, `.internal`; no custom ports; no username or password in the URL.
- The final address after redirects is checked again.
- 20 second timeout, 8 MB size limit, 2000 stored rows per host, must contain `BEGIN:VCALENDAR`.
- The secret link is never sent back to the browser in a visible form; the settings card only shows "connected".
  (It is part of the host's own user document, readable only by that host.)

## Failure behaviour

- Fetch or parse errors are saved on the user (`icalError`) and shown in red in settings. Known problems get a specific
  message; anything else gets a generic one (`FeedError`).
- On an error the **last good busy data is kept**. Freeing every slot because Google had a hiccup would cause
  double-bookings, which is worse than slightly stale data.
- External changes appear within 15 minutes, or immediately with *Refresh now*.

## Limits

- Read-only and delayed (not push-based).
- A single feed per host.
- Busy blocks longer than 14 days are not expected (`MAX_EXTERNAL_SPAN_MS`); the lookup window assumes that.
- Not covered by an automated end-to-end test, because it needs a real feed. The parser is unit tested with
  hand-written feeds; the full path is in the [manual testing guide](../manual-testing.md), section H.
