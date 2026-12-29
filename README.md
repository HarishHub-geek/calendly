# Slotify

A scheduling app in the spirit of Calendly. Hosts set their weekly hours, share a link, and guests pick a time. Everyone gets email confirmations with a calendar invite.

## What it does

- **Booking pages** at `/<username>` and `/<username>/<event>`, with times shown in the guest's own time zone
- **Availability**: weekly hours, buffers, minimum notice, how far ahead people can book, days off
- **Event types** with custom booking questions (Pro)
- **Guests can reschedule or cancel** from the link in their email, no account needed
- **Emails** for confirmed, rescheduled and cancelled bookings, a reminder 24 hours before, and `.ics` invites that update in place
- **Calendar check**: hosts paste their private iCal link (Google, Outlook or Apple) and those events block booking times, refreshed every 15 minutes
- **Double-booking safe**: the slot is re-checked inside the same database transaction that creates the booking
- **Free and Pro plans** through Stripe
- **Spam guard**: a hidden honeypot field and per-email booking limits

## Stack

Next.js (App Router), Convex (database and backend functions), Clerk (auth), Stripe (billing), Resend (email), Tailwind and shadcn/ui.

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill it in, see the file for details
npx convex dev               # in one terminal: syncs the backend and fills in the Convex URL
npm run dev                  # in another: http://localhost:3000
```

Set the Convex-side variables listed in `.env.example` with `npx convex env set`.
Point the Clerk and Stripe webhooks at your Convex deployment's `.convex.site` URL (paths are in `.env.example`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) for slots, availability, usernames, invites, calendar feeds and booking limits |

If tests suddenly fail with "failed to find the current suite", delete `node_modules/.vite` and run them again.

## How booking works

Scheduling logic lives in plain functions under `convex/lib/` (`slots.ts`, `availability.ts`, `ics.ts`) so it can be unit tested without a database. The Convex functions in `convex/public.ts` are the only ones guests can call, and they never return the host's email or account id.
