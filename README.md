# Slotify

A scheduling app in the spirit of Calendly. Hosts set their weekly hours and share a link; guests pick a time and get an
email with a calendar invite. No account is needed to book.

## Features

- **Booking pages** at `/<username>` and `/<username>/<event>`, with times shown in the guest's own time zone
- **Availability**: weekly hours (several ranges a day), buffers, minimum notice, how far ahead people can book, days off
- **Event types** with colours, descriptions, locations and custom booking questions (Pro)
- **Guests can reschedule or cancel** from the link in their email, no account needed
- **Emails**: confirmed, rescheduled, cancelled, plus a **reminder 24 hours before**, with real calendar invites
  (Accept/Decline, updates in place) and a calendar file for the host
- **Calendar check**: paste your private iCal link from Google, Outlook or Apple and those events block booking times
- **Double-booking safe**: the slot is re-checked inside the same database transaction that creates the booking
- **Spam guard**: hidden honeypot field and per-email booking limits
- **Free and Pro plans** through Stripe (Free: 1 event type; Pro: unlimited, custom questions, no branding)
- Dark mode, mobile friendly, no sign-up for guests

## Stack

Next.js (App Router) · React 19 · Convex (database, backend, scheduler) · Clerk (sign-in) · Stripe (billing) ·
Resend (email) · Tailwind CSS and shadcn/ui · Vitest

## Quick start

```bash
npm install
cp .env.example .env.local     # fill in the Clerk keys (the Convex URL is written for you)
npx convex dev                 # terminal 1: backend. Sign in, create a project, leave it running
npm run dev                    # terminal 2: http://localhost:3000
```

The backend also needs its own settings (Clerk issuer, webhooks, Resend, Stripe). **[docs/setup.md](docs/setup.md) walks
through every service and every value.**

## Documentation

| | |
| --- | --- |
| [Setup guide](docs/setup.md) | Clerk, Convex, Resend, Stripe, environment variables, production, troubleshooting |
| [Manual testing guide](docs/manual-testing.md) | A checklist to test every feature by hand |
| [Architecture](docs/architecture.md) | Layers, data model, auth, security |
| [Feature guides](docs/README.md#feature-guides) | How each feature works and which problems it solves |
| [Automated tests](docs/automated-tests.md) | What is covered; a known intermittent test-runner glitch |
| [End-to-end checks and screenshots](docs/e2e-and-screenshots.md) | A script that drives the real backend (38 checks) and one that photographs every page |
| [Screenshots](docs/screenshots/README.md) | Every page, desktop, dark mode and phone |
| [Development log](docs/development-log.md) | What was built, problems met and how they were solved |
| [Roadmap and limits](docs/roadmap.md) | What is not built, and what to do next |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build (needs the Convex URL and Clerk keys) |
| `npm run lint` | ESLint |
| `npm test` | 34 unit tests: slots, availability, usernames, invites, calendar feeds, booking limits |
| `npm run e2e` | End-to-end check against a running Convex backend (see the docs) |
| `npm run screenshots` | Regenerates `docs/screenshots/` from a running app |
| `npx tsc --noEmit` | Type check |

## Project layout

```
app/          pages (landing, [username], b/[token], dashboard, onboarding, auth)
components/   booking widget, slot picker, dashboard parts, shadcn/ui
convex/       schema, backend functions, emails, calendar sync, webhooks
convex/lib/   pure logic with unit tests: slots, availability, ics, ical, plan, usernames
tests/        Vitest tests for convex/lib
scripts/      end-to-end and screenshot scripts (Playwright)
docs/         all documentation, including docs/screenshots/
```

Scheduling logic lives in plain functions under `convex/lib/` so it is unit tested without a database. The only Convex
functions guests can call are in `convex/public.ts`, and they never return the host's email or account id.
