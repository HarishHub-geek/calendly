# Accounts, onboarding and account deletion

**Code:** `convex/users.ts`, `convex/accounts.ts`, `convex/http.ts`, `convex/lib/username.ts`,
`components/onboarding-form.tsx`, `app/dashboard/settings/page.tsx`. **Tests:** `tests/username.test.ts`.

## Two identities

Clerk owns *who you are* (login, password, email, avatar). Convex owns the *Slotify profile*
(username, time zone, hours). They are joined by `users.clerkId`.

A person who has signed in but not finished onboarding has a Clerk account but **no** `users` row; `useCurrentUser()`
reports `user === null` and the dashboard sends them to `/onboarding`.

## Onboarding

The form asks for a **username** (your public link) and **time zone** and calls `completeOnboarding`, which:

- normalizes the username (trim, lowercase) and validates it (3 to 30 characters, `a-z 0-9 -`, no leading or trailing
  hyphen, not on the reserved list);
- checks it is free **inside the mutation** (transactional, so two people cannot claim the same name at once; the live
  "taken" hint while typing is only feedback);
- creates the profile with defaults: Monday to Friday 09:00 to 17:00 in their zone, no buffer, 4 hours minimum notice,
  60 days ahead.

The reserved list (`dashboard`, `api`, `sign-in`, `b`, `images`, ...) exists because usernames become URL paths and must
not collide with app routes. Changing the username later (Settings) reuses the same mutation.

## Keeping profiles in sync (Clerk webhook)

`POST /clerk-users-webhook`, verified with `svix` and `CLERK_WEBHOOK_SECRET`:

- `user.updated` updates name, email and picture (`syncProfile`). This matters because hosts receive email at the address
  stored on their profile.
- `user.deleted` starts account closure (below).

## Deleting an account

Deleting your Clerk account must not leave guests waiting for a host who no longer exists, nor leave billing running.

```mermaid
sequenceDiagram
    participant C as Clerk
    participant X as closeAccount
    participant G as Guests
    participant S as Stripe
    participant P as purge
    C->>X: user.deleted
    X->>X: cancel every upcoming booking
    X-->>G: cancellation emails ("the host closed their account")
    X->>S: cancel subscription immediately
    X->>P: schedule in 10 minutes
    P->>P: delete bookings, event types, calendar busy rows, user
```

The purge is delayed 10 minutes so the cancellation emails (which read the booking and host rows) go out first. This is
a deliberate two-step design, and the delay is a plain constant in `accounts.ts`.

## Privacy notes

- Guests' emails live on bookings, and are deleted with the host's data in the purge.
- The public API never returns host emails; hosts and guests reach each other through the email `Reply-To` header.
