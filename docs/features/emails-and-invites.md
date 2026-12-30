# Emails and calendar invites

**Code:** `convex/emails.ts`, `convex/lib/emailTemplate.ts`, `convex/lib/ics.ts`. **Tests:** `tests/ics.test.ts`.

## Which emails exist

| Kind | Guest gets | Host gets |
| --- | --- | --- |
| `confirmed` | Details, manage button, **real invite** (`invite.ics`) | "New booking", calendar file, dashboard button |
| `rescheduled` | New time, the old time ("Was"), updated invite | "Rescheduled", calendar file |
| `reminder` | Details 24 hours before, manage button | nothing |
| `cancelled` | Who cancelled, reason, calendar *cancel* file, "Book another time" | Same, with reason |

All of them go through one internal action, `sendForBooking({ bookingId, kind, previousStart?, expectedStart? })`.
Mutations never send email directly; they schedule this action, so a slow or failing email provider can never fail or
slow down a booking.

## Sending

- The Resend **component** (`@convex-dev/resend`) records each email and its status.
- Attachments are required for invites, and Resend's batch API does not support attachments, so each message is sent with
  `sendEmailManually` and an `Idempotency-Key` derived from the component's email id. If the action retries, Resend does
  not send duplicates.
- `RESEND_API_KEY` missing means a logged warning and no emails, not an error. That makes local development painless.
- The HTML template is a single table layout (the only thing email clients render reliably). Every inserted value goes
  through `esc()`, so a guest typing `<script>` in their notes cannot inject markup into the host's email.
- Replies: guest emails have `Reply-To: host`, host emails have `Reply-To: guest`, so "just hit reply" works.

## Calendar invites (`.ics`)

`buildIcs()` writes a small RFC 5545 file.

| Case | `METHOD` | Why |
| --- | --- | --- |
| Guest, host email known | `REQUEST` with `ORGANIZER` (host) and `ATTENDEE` (guest, `RSVP=TRUE`) | Gmail and Outlook show **Accept / Decline** and treat it as a meeting invitation |
| Host copy, or no host email, or the "Add to calendar" download | `PUBLISH` | A plain event the person adds to their calendar |
| Cancellation | `CANCEL` and `STATUS:CANCELLED` | The calendar removes the event |

Other details that matter:

- **Stable id.** `UID` is `<bookingId>@slotify` everywhere, including the website's *Add to calendar* button, so adding
  it twice (page and email) is one event.
- **`SEQUENCE`** is the booking's `rescheduleCount` (plus one when cancelling), so a reschedule or a cancel replaces
  the older version instead of being ignored.
- **The attachment's content type** includes the method (`text/calendar; method=REQUEST; charset=UTF-8`). Gmail and Outlook
  use it to decide whether to show the invitation (Accept / Decline) card.
- **Line folding** (the 75-byte rule) counts **UTF-8 bytes** and never splits a character. The first version counted
  characters, which could cut an accented letter or emoji in half and corrupt the file. There is a test for this.
- Text is escaped (`\`, `;`, `,`, newlines); person names are quoted so a comma in a name cannot break the line.

## Limits to know

- With Resend's shared sender (`onboarding@resend.dev`) only your own address receives mail. Verify a domain and set
  `EMAIL_FROM` for real use ([setup](../setup.md)).
- `ORGANIZER` is the host's address, but the mail is sent from Slotify's domain; a few strict clients show a notice about
  that. Fully fixing it means sending from the host's own mailbox, which would need calendar OAuth.
