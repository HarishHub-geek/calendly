# Booking flow (guest side)

**What it is:** the public pages a guest uses to book a time with no account.

**Code:** `app/[username]/page.tsx`, `app/[username]/[slug]/page.tsx`, `components/booking/booking-widget.tsx`,
`components/booking/slot-picker.tsx`, `convex/public.ts`.

## Steps

```mermaid
sequenceDiagram
    participant G as Guest browser
    participant P as convex/public.ts
    participant DB as Database
    participant S as Scheduler
    G->>P: profile(username)
    P-->>G: host, bookable event types
    G->>P: slots(eventTypeId, month)   (live query)
    P-->>G: open start times
    G->>P: createBooking(start, name, email, tz, answers)
    P->>DB: validate, re-check the slot, insert booking
    P->>S: send confirmation now, reminder at start minus 24h
    P-->>G: cancelToken, bookingId
    Note over G,DB: other open booking pages update live: the slot is gone
```

1. **Host page** `/<username>` lists the host's bookable event types. On the Free plan only the **oldest active** one is
   bookable; the rest are hidden, never deleted (so downgrading is reversible).
2. **Booking page** `/<username>/<slug>`: a month calendar and time list (`SlotPicker`). The guest's time zone defaults
   to the browser's and can be changed.
3. **Details form:** name, email, optional notes and the host's custom questions (Pro).
4. **Confirmation:** "You're booked", an *Add to calendar* button and a link to the manage page.

## `createBooking` in order

1. Honeypot: if the hidden `website` field is filled, pretend success and stop ([abuse protection](abuse-protection.md)).
2. Validate the name (1 to 100 characters), email (format, max 254), notes (max 1000), time zone name.
3. Load the event type and host; check it is currently bookable.
4. Per-email limits ([abuse protection](abuse-protection.md)).
5. Keep only answers to real questions; require the required ones (Pro only).
6. **Re-check the slot** with the same `openSlots` code, inside this transaction.
7. Insert the booking with a snapshot of the event and a fresh 64-character `cancelToken`.
8. Schedule the confirmation email now and the reminder for 24 hours before.

## The double-booking problem and its fix

Two guests click the same time within the same second. Convex runs each mutation as a serializable transaction.
If both read "slot free" and both try to insert, the database detects that the second one read data the first one
changed, and **re-runs the second mutation from the start**. On the re-run, step 6 sees the slot is taken and throws
"That time was just taken. Please pick another." The widget catches that exact message, shows it, and returns the guest
to the picker. No locks or unique indexes are needed.

## What guests can and cannot see

`publicHost()` and `publicEventType()` choose the exposed fields. **Never exposed:** host email, Clerk id, iCal link.
**Location is withheld until after booking** (it appears in the emails and the manage page), so a private meeting link
is not harvestable from the public page.

## UX details that were deliberate

- The picker stays mounted (just hidden) while the guest fills the form, so *Back* keeps their month and day.
- Days with no slots are disabled in the calendar; the first open day is selected automatically.
- Errors are real sentences from the server (`ConvexError`), anything unexpected shows a generic message
  (`lib/errors.ts`) so internals never leak.
- Slots are a live query: if the last slot of the day goes while a guest is looking, it simply disappears.
