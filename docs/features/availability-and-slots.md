# Availability and slots

**What it is:** turning a host's rules ("Mon to Fri, 9 to 5, 15 minute buffer, not on 25 December") into the list of
start times a guest can click.

**Code:** `convex/lib/slots.ts` (the algorithm), `convex/lib/availability.ts` (validation),
`convex/lib/booking.ts` (database glue), `app/dashboard/availability/page.tsx` (editor).
**Tests:** `tests/slots.test.ts`, `tests/availability.test.ts`.

## The host's settings

| Setting | Meaning | Allowed values |
| --- | --- | --- |
| Weekly hours | Ranges per weekday in the host's wall-clock time | up to 6 ranges a day, 15-minute grid, no overlaps, `24:00` allowed as end of day |
| Time zone | The zone the hours are in | any IANA zone |
| Buffer | Gap kept before and after every booking | 0 to 120 minutes |
| Minimum notice | How soon from now a slot may start | 0 to 14 days |
| Bookable up to | How far ahead guests may book | 1 to 365 days |
| Days off | Whole dates with no slots | up to 366 dates |

Validation is one function (`availabilityError`) used by **both** the editor (instant feedback) and the mutation
(the real gate), so the two can never disagree.

## The algorithm

`getSlots(input)` is a pure function: settings and existing busy time in, sorted UTC start times out.

1. Work out the earliest start (`max(from, now + minimum notice)`) and the latest (`min(to, now + days ahead)`).
2. Walk **host-local calendar days**, starting one day early so late-night ranges are not missed.
3. Skip days off. For each weekly range that matches the weekday, convert its wall-clock start and end to UTC
   **for that specific date**.
4. Step through the range every 15 minutes (events up to 15 minutes) or 30 minutes (longer events).
   A start is valid when the whole event fits inside the range.
5. Drop any start that is too early or too late, or that comes within `buffer` of a busy block
   (`start < busy.end + buffer && end > busy.start - buffer`).

### Busy time comes from two places

`busyRanges()` in `convex/lib/booking.ts` combines:

- confirmed bookings (looked back `8 hours + buffer`, the longest allowed event, so a long meeting that started earlier
  is still seen), and
- the host's imported calendar events ([calendar sync](calendar-sync.md)).

Because the same function feeds the slot list **and** the final check inside `createBooking`, what guests see and what
the server enforces cannot drift apart.

## Problems this design solved

| Problem | Solution |
| --- | --- |
| **Daylight saving.** "9:00" is 08:00 UTC in winter and 07:00 UTC in summer. | Never store UTC for the weekly hours. Convert each date's wall time with `@date-fns/tz`, so the host's local 9:00 is kept and only the UTC value shifts. |
| **Guest in another zone** sees the wrong day. | Slots are grouped by the **guest's** local date in the picker; the server only deals in UTC. |
| **Half-hour zones** (India, Nepal) | Everything is UTC milliseconds; formatting is done by `Intl` in the viewer's zone. |
| **Overlapping ranges, nonsense times** typed into the editor | Validated before saving, with a plain message and the Save button disabled. |
| **Host edits an event's length** after people booked | Bookings snapshot `durationMinutes`; rescheduling uses the snapshot. |
| **Long meeting that began yesterday still blocks today** | The busy lookup reaches back `MAX_EVENT_MS` (8 hours) plus the buffer. |

## Changing it

- New setting: add it to the `users` table, `Availability` type, `availabilityError`, `updateAvailability`, the editor
  UI, and (if it affects times) `SlotInput` plus a test.
- Keep `getSlots` free of database calls so it stays testable.
