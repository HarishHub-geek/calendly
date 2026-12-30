# Limits and roadmap

## Deliberately not built (and why)

| Idea | Reason it was left out |
| --- | --- |
| Google / Outlook OAuth calendar sync | Needs registered developer apps, secrets and (for Google) a verification review. The iCal feed covers the main need (not double-booking) without any of that. |
| Teams, round-robin, group events | A large product change used by a minority of users. |
| Analytics dashboards | Nice to have; does not change whether people can book. |
| Custom domains, localization | Rarely needed early on. |
| Date-specific hours overrides | Days off cover the common case. |
| Captcha | Adds friction for everyone; cheap limits first (see [abuse protection](features/abuse-protection.md)). |

## Known limitations

- **Calendar check is read-only and delayed** by up to 15 minutes (button for instant refresh).
- **Abuse limits are per email, not per IP** (Convex mutations do not see IPs).
- **Guest emails are not verified.** Someone can book using another person's address; the caps limit how far that goes.
- **Hosts cannot reschedule** a booking from the dashboard, only cancel.
- **One reminder**, 24 hours before. None for bookings made less than 24 hours ahead.
- **Emails need a verified domain** before they reach anyone but the Resend account owner.
- **`getPlan` is called on every public query** (Stripe component lookup). Fine now; cache on the user row if it grows.
- **Dashboard lists load all of a host's bookings** (`bookings.list`). Paginate when a host has thousands.
- **One availability schedule per host.**
- **Signed-in host functions and webhooks** have no automated tests. The guest-side backend is covered by the e2e script (`npm run e2e`), which needs a running deployment and is not in CI.
- **Intermittent test-runner failure on Windows** (see [automated tests](automated-tests.md)).

## Suggested next steps, in order of value

1. **Verify guest email** (confirmation link) and add **Turnstile or hCaptcha** to the booking form.
2. **Run `npm run e2e` in CI** against an anonymous local deployment, and add **`convex-test`** tests for plan gating and the host-only functions.
3. **Host-side reschedule** and a "resend confirmation" action.
4. **Second reminder** (one hour before) and optional SMS later.
5. **Per-event settings**: own buffer, daily limit, own hours.
6. **Google / Outlook OAuth** with write-back of events, if feed-based checking proves too slow for users.
7. **Cache the plan** on the user row from the Stripe webhook.
8. **Pagination** for booking lists; **CSV export**.
9. **Error monitoring** (Sentry) and structured logs for email and webhook actions.
