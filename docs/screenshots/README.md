# Screenshots

Captured with `npm run screenshots` (see [how](../e2e-and-screenshots.md)). 1440 x 900 desktop unless stated.
Data is a demo host, "Alex Morgan", on the Free plan with a few sample bookings.

## Guest pages (no sign-in)

| | |
| --- | --- |
| ![Landing](01-landing.png) | **Landing page.** Hero, features, pricing, FAQ. |
| ![Host page](02-host-page.png) | **Host page** `/alex`: the events a guest can book. |
| ![Pick a time](03-booking-pick-time.png) | **Pick a time.** Month calendar and open times in the guest's time zone. |
| ![Details form](04-booking-details-form.png) | **Details form.** Name, email, notes. (Plus the host's own questions on Pro.) |
| ![Confirmed](05-booking-confirmed.png) | **Confirmed.** With *Add to calendar* and a link to manage the booking. |
| ![Manage booking](06-manage-booking.png) | **Manage booking** `/b/<token>`: reschedule or cancel, in the guest's own time zone. |
| ![Reschedule](07-reschedule-picker.png) | **Reschedule.** The same picker; the booking's own time shows as free. |
| ![After reschedule](08-manage-after-reschedule.png) | **After rescheduling.** Same booking, new time. |
| ![Cancel](09-cancel-confirm.png) | **Cancel**, with an optional reason for the host. |
| ![Cancelled](10-booking-cancelled.png) | **Cancelled**, with a way to book again. |
| ![Not found](11-booking-not-found.png) | **Unknown booking link.** |
| ![404](12-not-found.png) | **404 page.** |
| ![Sign in](13-sign-in-frame-only.png) | **Sign in.** Frame only: Clerk's form loads from Clerk's servers. |
| ![Sign up](14-sign-up-frame-only.png) | **Sign up.** Frame only, same reason. |

## Host pages (signed in)

| | |
| --- | --- |
| ![Onboarding](26-onboarding.png) | **Onboarding.** Claim a link and pick a time zone. |
| ![Dashboard](20-dashboard-overview.png) | **Dashboard.** Booking link, upcoming bookings (with the guest's local time when it differs), getting-started cards. |
| ![Past](20-dashboard-bookings-past.png) | **Past** bookings tab. |
| ![Cancelled](20-dashboard-bookings-cancelled.png) | **Cancelled** bookings tab, with reasons. |
| ![Event types](21-event-types.png) | **Event types.** Free plan: one bookable event; the rest are kept but hidden from guests. |
| ![New event](22-event-type-new.png) | **New event type.** With a live preview of the booking page. |
| ![Edit event](23-event-type-edit.png) | **Edit event type.** On the Free plan the booking-questions area is a "Pro feature" prompt. |
| ![Availability](24-availability.png) | **Availability.** Weekly hours, rules, **calendar connection**, days off. |
| ![Settings](25-settings.png) | **Settings.** Link, plan and billing, account. |

## Dark mode

| | |
| --- | --- |
| ![Dark landing](30-dark-landing.png) | Landing |
| ![Dark booking](31-dark-booking.png) | Booking page |
| ![Dark dashboard](32-dark-dashboard.png) | Dashboard |
| ![Dark availability](33-dark-availability.png) | Availability |

## Phone (390 px wide)

| | |
| --- | --- |
| ![Mobile landing](40-mobile-landing.png) | Landing |
| ![Mobile booking](41-mobile-booking.png) | Booking page |
| ![Mobile dashboard](42-mobile-dashboard.png) | Dashboard (compact rows) |
| ![Mobile availability](43-mobile-availability.png) | Availability |
