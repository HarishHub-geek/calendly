# Rescheduling and reminders

**What it is:** guests can move a booking without cancelling and rebooking, and get an email the day before.

**Code:** `convex/public.ts` (`rescheduleByToken`, `slots`, `scheduleReminder`), `convex/emails.ts`,
`components/booking/manage-booking.tsx`, `components/booking/slot-picker.tsx`.

## Why

Cancelling and rebooking is the biggest annoyance in a scheduling tool: guests have to find the host page again, the
old slot is released before they know the new one is free, and the host gets two confusing emails. Reminders cut
no-shows. Both are things nearly every user touches, so they were built before anything rarer.

## Reschedule

The guest opens the link in their email (`/b/<token>`), clicks *Reschedule*, and picks a new time in the same picker
used for booking.

`rescheduleByToken({ token, start })`:

1. Finds the booking by token; refuses if cancelled, already started, moved 5 times already, or the time is unchanged.
2. Checks the event is still bookable.
3. **Re-checks the new slot inside the transaction, ignoring this booking's own old time.** Without the `ignore`, a guest
   could not move a 30-minute booking by 30 minutes, because their own booking would block the neighbouring slot.
4. Updates `startAt` and `endAt` (keeping the duration the guest booked), and increments `rescheduleCount`.
5. Schedules a "rescheduled" email (with the previous time) and a fresh reminder.

The picker gets the same exemption through `slots({ ..., rescheduleToken })`: it looks up the booking and passes its id
to `busyRanges` as `ignore`, so the guest sees their current time as free.

**Why the same booking row is edited instead of creating a new one:** the booking id stays the same, so the calendar
event id stays the same, so Gmail and Outlook update the existing event in place instead of adding a second one.
`rescheduleCount` doubles as the invite's `SEQUENCE` number, which is how calendars know which version is newest.

## Reminders

When a booking is created or rescheduled, `scheduleReminder` schedules
`emails.sendForBooking({ kind: "reminder", expectedStart })` for **24 hours before the start**, but only if that moment
is more than 5 minutes in the future. A guest who books for tomorrow morning at 5 pm gets no reminder; they just
booked it.

### The stale-reminder problem and its fix

Convex scheduled jobs cannot easily be edited. If a guest reschedules, the old reminder is still queued for the old time.
Instead of tracking and cancelling job ids, every reminder carries the start time it was scheduled for
(`expectedStart`). When it fires, the action loads the booking and **does nothing unless**:

- the booking is still `confirmed`,
- its `startAt` equals `expectedStart`, and
- it is still in the future.

So a reminder for a cancelled or moved booking quietly drops itself. The reschedule schedules a new reminder for the new
time, which passes the check.

## Limits

- 5 reschedules per booking (`MAX_RESCHEDULES`), so a booking cannot be shuffled forever.
- Hosts cannot yet reschedule from the dashboard; they cancel and the guest rebooks. (See the [roadmap](../roadmap.md).)
- Only one reminder (24 hours). A second one an hour before is a small change in `scheduleReminder`.
