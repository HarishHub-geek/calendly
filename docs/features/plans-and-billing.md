# Plans and billing

**Code:** `convex/lib/plan.ts`, `convex/billing.ts`, `convex/http.ts`, `convex/eventTypes.ts`,
`app/dashboard/settings/page.tsx`, `components/landing/pricing.tsx`.

## The plans

| | Free ($0) | Pro ($12 / month) |
| --- | --- | --- |
| Event types | 1 | unlimited |
| Bookings | unlimited | unlimited |
| Custom booking questions | no | yes |
| "Powered by Slotify" on booking pages | shown | removed |
| Everything else (availability, reschedule, reminders, calendar check) | yes | yes |

Core scheduling is free on purpose: a host's first experience should work completely.

## How the plan is known

Stripe is the source of truth. The `@convex-dev/stripe` component keeps a **copy of customers and subscriptions** in
Convex, updated by the webhook at `/stripe/webhook`. `getPlan(ctx, user)` simply asks that copy:

```ts
subscriptions.some(s => ["active", "trialing", "past_due"].includes(s.status)) ? "pro" : "free"
```

Subscriptions are linked to a user by Clerk id (`subscriptionMetadata: { userId }` at checkout).

`past_due` still counts as Pro: if a renewal card fails, Stripe retries for days, and hiding a customer's event types
because of one failed payment would be harsh.

## Upgrade, manage, cancel

```mermaid
sequenceDiagram
    participant H as Host
    participant B as billing.ts action
    participant S as Stripe
    H->>B: createCheckout(origin)
    B->>S: customer + Checkout Session
    B-->>H: Checkout URL
    H->>S: pays
    S-->>Convex: webhook (subscription created)
    Note over H: settings shows Pro after the webhook lands (seconds)
    H->>B: createPortal(origin)
    B-->>H: Customer Portal URL (change card, cancel, invoices)
```

- `safeOrigin()` only allows redirects back to `SITE_URL` or localhost, never an arbitrary address a caller supplies.
- The success URL includes `?upgraded=1`; settings shows a toast, but the plan itself only changes once the webhook has
  arrived, which is why the toast says it "can take a few seconds".
- If `STRIPE_PRO_PRICE_ID` is missing, upgrading shows "Billing isn't set up yet." instead of crashing.

## Enforced on the server, not just hidden in the UI

| Rule | Where |
| --- | --- |
| Free users cannot create a second event type | `eventTypes.create` counts event types |
| Free users cannot save custom questions | `create` drops them; `update` keeps the old ones untouched |
| Guests only see questions for Pro hosts | `createBooking` ignores questions unless the host is Pro |
| Branding flag | `public.profile` and `public.eventType` return `branding: plan === "free"` |

## Downgrading without losing data

When a Pro host drops to Free, nothing is deleted. `bookableEventTypes()` returns only the **oldest active** event type
for Free hosts; the rest simply stop being offered to guests. Upgrading again brings them back. The same applies to
questions on existing events: kept, but not editable or asked.

## Known gap

`getPlan` calls the Stripe component on every public query. It is fine at small scale; the roadmap suggests caching
the plan on the user row from the webhook if that ever shows up in profiling.
