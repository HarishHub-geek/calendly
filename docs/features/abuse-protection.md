# Abuse protection

**Code:** `convex/lib/booking.ts` (`bookingLimitError`), `convex/public.ts` (`createBooking`),
`components/booking/booking-widget.tsx` (honeypot). **Tests:** `tests/booking-limits.test.ts`.

## The problem

The booking form needs no login, so it is open to anyone. Two realistic abuses:

1. A bot (or a bored person) books every free slot, blocking the host's calendar.
2. Someone types **another person's email** and books repeatedly, turning Slotify into a way to spam that person.

A full captcha adds friction for every real guest. The first version uses cheap controls that real guests never notice.

## What is in place

| Control | Rule | What the guest sees |
| --- | --- | --- |
| **Honeypot** | A text input named `website`, moved off-screen and hidden from assistive tech. People never fill it; many bots fill every field. If it has a value, `createBooking` returns a fake success and stores nothing. | Nothing (a bot thinks it worked) |
| **Hourly cap per email** | At most 5 bookings created with one email in the last hour, across all hosts | "Too many bookings from this email just now. Please try again later." |
| **Upcoming cap per guest per host** | At most 3 confirmed future bookings with the same host for one email | "You already have several upcoming bookings with this host. Cancel one first." |

The logic is a pure function, `bookingLimitError(recent, hostId, now)`, fed the guest email's latest 30 bookings via the
`by_guestEmail` index. Because it is pure it is easy to test (`tests/booking-limits.test.ts`). The constants are
exported (`MAX_BOOKINGS_PER_EMAIL_PER_HOUR`, `MAX_UPCOMING_PER_GUEST_PER_HOST`).

Other limits that already existed and also help: names max 100 characters, notes max 1000, answers max 1000, reschedule
max 5 per booking, slot queries limited to 45 days per request.

## Why the honeypot returns success

Telling a bot it was caught invites it to adapt. A fake success with no data written costs the attacker time and tells
them nothing.

## Honest limits

- Convex mutations do not see the visitor's IP address, so limits are per email, not per IP. A determined attacker can
  vary emails.
- Real protection against a determined attacker needs a challenge (Cloudflare Turnstile or hCaptcha) and ideally
  confirming guest emails before a booking becomes active. Both are listed in the [roadmap](../roadmap.md).
