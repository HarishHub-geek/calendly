# Setup guide

How to get Slotify running locally and in production, including every service and every value.
Budget about 30 to 45 minutes the first time. Every service has a free tier that is enough for testing.

Slotify uses four outside services:

| Service | What it does here | Where its keys live |
| --- | --- | --- |
| [Convex](https://convex.dev) | Database, backend functions, scheduled jobs | `.env.local` (URL) and the Convex deployment (secrets) |
| [Clerk](https://clerk.com) | Sign-in and sign-up | `.env.local` and the Convex deployment |
| [Resend](https://resend.com) | Sends booking emails | Convex deployment |
| [Stripe](https://stripe.com) | Pro plan billing | Convex deployment |

Only Convex and Clerk are required to sign in and take bookings. Without Resend, no emails are sent
(the app logs a warning and carries on). Without Stripe, everyone stays on the Free plan.

> **Two places for settings.** `.env.local` is read by Next.js. Variables for the backend are read by
> Convex functions and must be set on the Convex deployment with `npx convex env set NAME value`.
> Putting a backend variable in `.env.local` does nothing.

---

## 1. Prerequisites

- Node.js 22 or newer and npm
- Accounts on the four services above (all free to start)
- Git

```bash
npm install
```

---

## 2. Convex

1. Run `npx convex dev` and sign in when asked. Choose "create a new project".
2. It creates a development deployment, writes `NEXT_PUBLIC_CONVEX_URL` into `.env.local`, pushes the
   functions and the schema, and then keeps watching for changes. **Leave this terminal running.**
3. It also regenerates `convex/_generated/`. Commit those changes if the diff looks sensible.

The Resend and Stripe parts are Convex *components* (see `convex/convex.config.ts`); they are installed
automatically on the first push.

Your deployment's two addresses, used below:

| Address | Looks like | Used for |
| --- | --- | --- |
| Cloud URL | `https://happy-animal-123.convex.cloud` | The app talking to Convex (`NEXT_PUBLIC_CONVEX_URL`) |
| Site URL | `https://happy-animal-123.convex.site` | Incoming webhooks from Clerk and Stripe |

---

## 3. Clerk (sign-in)

1. Create an application at [dashboard.clerk.com](https://dashboard.clerk.com). Enable the sign-in methods you want (email and Google are typical).
2. **API keys** page: copy the keys into `.env.local`:
   ```
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   ```
3. **Connect Clerk to Convex.** In the Clerk dashboard open *Integrations* and activate **Convex**. Clerk then shows a
   *Frontend API URL* such as `https://your-app-12.clerk.accounts.dev`. Tell Convex to trust it:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app-12.clerk.accounts.dev
   ```
   `convex/auth.config.ts` reads this value and uses the application id `convex`.
   If your Clerk dashboard still uses the older approach, create a JWT template named `convex` instead.
   Either way the symptom of getting this wrong is the same: you can sign in, but the dashboard says you
   are not authenticated (see Troubleshooting).
4. **Webhook** (keeps names and emails in sync, and cleans up when someone deletes their account):
   - Clerk dashboard, *Webhooks*, *Add endpoint*.
   - URL: `https://<your-deployment>.convex.site/clerk-users-webhook`
   - Events: `user.updated` and `user.deleted`.
   - Copy the *Signing secret* (starts with `whsec_`):
     ```bash
     npx convex env set CLERK_WEBHOOK_SECRET whsec_...
     ```

---

## 4. Resend (booking emails)

1. Create an account at [resend.com](https://resend.com) and make an API key.
   ```bash
   npx convex env set RESEND_API_KEY re_...
   ```
2. **Testing without a domain.** Resend's shared sender `onboarding@resend.dev` (the default) only delivers
   to *your own* Resend account email. For testing, use that address as the guest email too.
3. **For real use**, verify a domain in Resend (add the DNS records it shows) and set the sender:
   ```bash
   npx convex env set EMAIL_FROM "Slotify <hello@yourdomain.com>"
   ```
4. Links inside emails use `SITE_URL`:
   ```bash
   npx convex env set SITE_URL http://localhost:3000     # production: https://yourdomain.com
   ```

---

## 5. Stripe (Pro plan)

Use **test mode** (the toggle in the Stripe dashboard) while setting up.

1. **Product and price.** *Product catalog*, add a product called "Slotify Pro" with a **recurring monthly** price
   (the landing page says $12; change the text in `components/landing/pricing.tsx` if you pick another).
   Copy the price id (`price_...`):
   ```bash
   npx convex env set STRIPE_PRO_PRICE_ID price_...
   ```
2. **API key.** *Developers*, *API keys*, copy the secret key:
   ```bash
   npx convex env set STRIPE_SECRET_KEY sk_test_...
   ```
3. **Webhook.** *Developers*, *Webhooks*, *Add endpoint*:
   - URL: `https://<your-deployment>.convex.site/stripe/webhook`
   - Events (these are the ones the Stripe component needs):
     `charge.refunded`, `checkout.session.async_payment_failed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.completed`, `customer.created`, `customer.updated`, `customer.deleted`,
     `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.created`, `invoice.finalized`, `invoice.updated`, `invoice.paid`, `invoice.payment_failed`,
     `payment_intent.succeeded`, `refund.failed`
   - Copy the signing secret:
     ```bash
     npx convex env set STRIPE_WEBHOOK_SECRET whsec_...
     ```
4. **Customer portal.** *Settings*, *Billing*, *Customer portal*: turn it on and allow cancelling subscriptions.
   The "Manage billing" button in Slotify opens it.

---

## 6. Local environment file

Copy `.env.example` to `.env.local` and fill in the top part:

```
NEXT_PUBLIC_CONVEX_URL=https://happy-animal-123.convex.cloud   # written by `npx convex dev`
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Then run, in two terminals:

```bash
npx convex dev     # backend, keep running
npm run dev        # app on http://localhost:3000
```

---

## 7. Every variable in one table

| Name | Set where | Required | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | yes | Convex cloud URL |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | yes | Clerk, browser side |
| `CLERK_SECRET_KEY` | `.env.local` | yes | Clerk, server side |
| `NEXT_PUBLIC_APP_URL` | `.env.local` | no | Public site address for metadata, sitemap (default `https://slotify.fun`) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | yes | Lets Convex trust Clerk sign-ins |
| `CLERK_WEBHOOK_SECRET` | Convex | for webhooks | Verifies Clerk webhook calls |
| `RESEND_API_KEY` | Convex | for email | Sends booking emails |
| `EMAIL_FROM` | Convex | for real email | Sender, needs a verified Resend domain |
| `SITE_URL` | Convex | recommended | Base of links in emails and Stripe return URLs |
| `STRIPE_SECRET_KEY` | Convex | for Pro | Stripe API |
| `STRIPE_WEBHOOK_SECRET` | Convex | for Pro | Verifies Stripe webhook calls |
| `STRIPE_PRO_PRICE_ID` | Convex | for Pro | The Pro plan's recurring price |

Check what is set on the backend at any time with `npx convex env list`.

---

## 8. Production

1. Deploy the backend: `npx convex deploy`. This is a **separate production deployment** with its own URL and its
   own, empty environment. Repeat every `npx convex env set` for it, using live-mode Stripe and Clerk production keys.
2. Deploy the web app (for example on Vercel). Set the three `.env.local` keys plus `NEXT_PUBLIC_APP_URL`
   (the production Convex URL, production Clerk keys, your real domain). Set the Vercel build command to `npx convex deploy --cmd 'npm run build'` if you want Convex to deploy with every build.
3. Create the Clerk and Stripe webhooks again for the **production** `.convex.site` address.
4. Set `SITE_URL` on the production Convex deployment to your real domain.
5. Verify a Resend domain and set `EMAIL_FROM`.

---

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| "No address provided to ConvexReactClient" during `npm run build` | `NEXT_PUBLIC_CONVEX_URL` is missing. Run `npx convex dev` once, or set it. |
| Signed in with Clerk but the dashboard keeps loading or says "not authenticated" | The Clerk to Convex link is wrong. Check `CLERK_JWT_ISSUER_DOMAIN` with `npx convex env list`; it must be the exact Frontend API URL, no trailing slash. |
| "Finish setting up your account first." | You are signed in but skipped onboarding. Go to `/onboarding`. |
| Booking works but no email arrives | `RESEND_API_KEY` not set (see Convex logs for the warning), or you are using `onboarding@resend.dev` and the recipient is not your own Resend email. |
| Upgrade button says "Billing isn't set up yet." | `STRIPE_PRO_PRICE_ID` is missing on the Convex deployment. |
| Paid in Stripe but the app still shows Free | The Stripe webhook is not reaching Convex. Check the endpoint URL, the event list, and `STRIPE_WEBHOOK_SECRET`; the Stripe dashboard shows delivery attempts. |
| Clerk webhook returns 400 or 500 | `CLERK_WEBHOOK_SECRET` missing (500) or wrong (400). |
| Tests fail with "failed to find the current suite" | Fixed in the repo (`vitest.config.ts`). If it returns, delete `node_modules/.vitest-cache`. |
