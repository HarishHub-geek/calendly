# Slotify documentation

| Read this | When |
| --- | --- |
| [setup.md](setup.md) | You want to run the app: every service, key and webhook, step by step |
| [manual-testing.md](manual-testing.md) | You want to check every feature by hand after setup |
| [architecture.md](architecture.md) | You want the big picture: layers, data model, auth, security |
| [automated-tests.md](automated-tests.md) | You want to know what the 34 tests cover, and a known test-runner glitch |
| [e2e-and-screenshots.md](e2e-and-screenshots.md) | You want to run the real-backend end-to-end script (38 checks) or regenerate the screenshots |
| [screenshots/README.md](screenshots/README.md) | You want to see every page |
| [development-log.md](development-log.md) | You want to know what was built, in what order, which problems came up and how they were solved |
| [roadmap.md](roadmap.md) | You want to know the limits and what to build next |

## Feature guides

Each explains what the feature does, how it works, the problem it solves, and where the code is.

| Feature | File |
| --- | --- |
| Availability and slot calculation (time zones, buffers, daylight saving) | [features/availability-and-slots.md](features/availability-and-slots.md) |
| The guest booking flow and double-booking prevention | [features/booking-flow.md](features/booking-flow.md) |
| Rescheduling and reminder emails | [features/reschedule-and-reminders.md](features/reschedule-and-reminders.md) |
| Emails and calendar invites | [features/emails-and-invites.md](features/emails-and-invites.md) |
| Calendar check (iCal feed import) | [features/calendar-sync.md](features/calendar-sync.md) |
| Abuse protection | [features/abuse-protection.md](features/abuse-protection.md) |
| Plans and billing | [features/plans-and-billing.md](features/plans-and-billing.md) |
| Accounts, onboarding and account deletion | [features/accounts-and-onboarding.md](features/accounts-and-onboarding.md) |
