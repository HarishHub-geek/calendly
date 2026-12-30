# Manual testing guide

A walk-through to check every feature by hand, in the order a real user meets them.
Automated tests (`npm test`) cover the scheduling maths; this guide covers everything that needs a browser,
an inbox, or a real service. Do [setup](setup.md) first.

**What you need**

- Two browser profiles (or one normal and one private window): one is the **host**, one is the **guest**.
- Two email addresses. While you use Resend's shared sender, the *guest* email must be the email on your Resend account.
- Stripe test card: `4242 4242 4242 4242`, any future expiry, any CVC, any postcode.
- The Convex dashboard open (`npx convex dashboard`): the *Data*, *Logs* and *Functions* pages are used below.

Tick the boxes as you go. "Expect" says what a correct result looks like.

---

## A. Sign-up and onboarding

- [ ] Open `http://localhost:3000`. **Expect:** landing page with pricing (Free $0, Pro $12).
- [ ] Click *Start for free*, sign up as the host. **Expect:** you land on the dashboard, then are sent to onboarding if no profile exists.
- [ ] On onboarding type a username with capitals or spaces. **Expect:** it is lowercased/trimmed; invalid characters show a message.
- [ ] Try `admin`, `dashboard`, `ab`. **Expect:** "reserved" / "at least 3 characters".
- [ ] Pick a free username and your time zone, submit. **Expect:** dashboard opens. In the Convex *Data* page a `users` row exists with Monday to Friday 09:00 to 17:00 as `weeklyHours`.
- [ ] In the guest browser, sign up a second user and try the *same* username. **Expect:** "That username is taken." appears while typing.

## B. Availability

Go to *Availability*.

- [ ] Toggle Saturday on, set 10:00 to 12:00. **Expect:** a bar appears at the bottom: "You have unsaved changes." *Discard* resets, *Save changes* saves ("Availability saved").
- [ ] Add a second range to Monday (the plus button). **Expect:** it starts where the first ends. Overlapping ranges show an error and *Save* is disabled.
- [ ] Set *Buffer* to 15 minutes, *Minimum notice* to 4 hours, *Bookable up to* 30 days.
- [ ] Mark a date next week as a day off. **Expect:** the date appears as a chip you can remove.
- [ ] Change the time zone. **Expect:** saved. (Change it back afterwards.)

## C. Event types and plan limits (Free)

Go to *Event types*.

- [ ] Create "30 min intro" (30 minutes, location `https://meet.example.com/abc`). **Expect:** the URL slug follows the title until you edit it by hand.
- [ ] Go back to the *Event types* list. **Expect:** the *New event type* button has become *Upgrade for more*, with a note "The Free plan includes 1 event type...". (If you open `/dashboard/event-types/new` directly and save, the server refuses with "The Free plan includes 1 event type. Upgrade to Pro for more.")
- [ ] Open the event and look at the questions area. **Expect:** a "Pro feature" link instead of an editor.
- [ ] *Copy link* in the menu. **Expect:** `http://localhost:3000/<username>/<slug>` is on the clipboard.
- [ ] Toggle the event off, open its link in the guest browser. **Expect:** page not found. Toggle on again.

## D. Booking as a guest

In the **guest** browser (signed out, or a different user), open `/<host-username>`.

- [ ] **Expect:** host name, avatar, one event card, and "Powered by Slotify" branding (Free plan).
- [ ] Open the event. **Expect:** a month calendar with only bookable days enabled; days off, Sundays, and days past the 30-day limit are greyed out.
- [ ] Late in the month, if no day is left, **Expect:** the calendar moves on by itself to the next month that has open times.
- [ ] Pick a day. **Expect:** time buttons every 30 minutes inside the host's hours; nothing earlier than 4 hours from now.
- [ ] Change the guest time zone dropdown. **Expect:** the same slots re-label in the new zone; the host's hours do not move.
- [ ] Pick a time. **Expect:** *Back* works and the same month and day are still selected.
- [ ] Submit with an empty name or a bad email. **Expect:** a clear message.
- [ ] Submit properly with your Resend email. **Expect:** "You're booked." screen, with the time followed by your time zone, e.g. "(Asia/Calcutta)".
- [ ] **Expect (host browser):** the dashboard *Upcoming* tab shows the booking; the slot has vanished from the guest page after you reload it. Buffer: the slot 15 minutes either side is gone too.
- [ ] Check the inbox(es). **Expect:** a "Confirmed" email to the guest with an `invite.ics` attachment and a *Manage booking* button; a "New booking" email to the host with a calendar file.

### D2. Double-booking

- [ ] Open the booking page in two guest windows, pick the **same time** in both, submit both quickly. **Expect:** one succeeds; the other says "That time was just taken. Please pick another." and returns to the picker.

### D3. Add to calendar

- [ ] On the confirmation screen click *Add to calendar*, open the `.ics`. Then also open the `.ics` from the email. **Expect:** your calendar app treats them as **one** event (same id), not two.

## E. Managing a booking as a guest

Open the *Manage booking* link from the email (`/b/<token>`).

- [ ] **Expect:** title, host, the time with "<zone> time" underneath it, location, and two buttons: *Reschedule* and *Cancel booking*.

### E1. Reschedule

- [ ] Click *Reschedule*. **Expect:** the picker; the booking's **own current time** is shown as available (you can move by 30 minutes).
- [ ] Pick a new time. **Expect:** toast "Booking moved"; the page shows the new time.
- [ ] **Expect (emails):** guest gets "New time: ...", including the old time ("Was") and an updated invite; host gets "Rescheduled: ...". Opening the new `.ics` **updates** the existing calendar event instead of adding another.
- [ ] **Expect (host dashboard):** the booking shows the new time.
- [ ] Reschedule to the time it already has. **Expect:** "That's the time you already have."
- [ ] Reschedule 5 times in a row. **Expect:** the 6th says it has been moved too many times.

### E2. Cancel

- [ ] Click *Cancel booking*, add a reason, confirm. **Expect:** the page shows "Cancelled" with *Book another time*.
- [ ] **Expect (emails):** guest gets "Cancelled" with a calendar cancel file; host gets "Cancelled" including the reason.
- [ ] **Expect:** the slot is free again on the booking page.
- [ ] Reload the manage link of a cancelled booking and click cancel again (use two tabs). **Expect:** no error.

## F. Reminders

Reminders go out 24 hours before the meeting. Only bookings made more than 24 hours ahead get one.

- [ ] Book a time at least two days away. In the Convex dashboard open *Functions*, then the *Scheduled functions* view. **Expect:** a job `emails:sendForBooking` with `kind: "reminder"` scheduled for exactly 24 hours before the meeting.
- [ ] **Run it now** to see the email: in *Functions* choose `emails:sendForBooking` and run it with
  `{ "bookingId": "<id from the bookings table>", "kind": "reminder", "expectedStart": <startAt value from the row> }`.
  **Expect:** the guest gets a "Reminder" email with a *Manage booking* button.
- [ ] Run it again with a **wrong** `expectedStart` (add 1000). **Expect:** nothing is sent. This is how a reminder drops itself after a reschedule.
- [ ] Cancel the booking, then run it with the right `expectedStart`. **Expect:** nothing is sent.
- [ ] Book a time less than 24 hours away. **Expect:** no scheduled reminder job.

## G. Host dashboard

- [ ] *Overview*: your public link with a copy button and an open-in-new-tab button, plus upcoming meetings.
- [ ] *Bookings* tabs: Upcoming, Past, Cancelled show the right items. A line under the heading says which time zone the times are in; when a guest is in a different zone, their local time shows next to the meeting time ("2:30 PM for them (Asia/Kolkata)").
- [ ] Cancel an upcoming booking from the host side with a reason. **Expect:** guest gets a cancellation email naming the host; the booking moves to *Cancelled*.
- [ ] Past meetings cannot be cancelled: "This meeting is already over." (Make one by temporarily editing `startAt`/`endAt` in the Convex data page.)

## H. Calendar check (iCal link)

This is how Slotify avoids double-booking against events made elsewhere.

**Get a feed URL**

- Google Calendar: Settings, your calendar, *Integrate calendar*, **Secret address in iCal format**.
- Or host a test file: save the sample below as `test.ics`, upload it as a public GitHub Gist, and use the **Raw** link (must be `https://`).

```
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
BEGIN:VEVENT
UID:manual-test-1
DTSTAMP:20270101T000000Z
DTSTART:20270111T100000Z
DTEND:20270111T110000Z
SUMMARY:Blocks one hour
END:VEVENT
END:VCALENDAR
```
Change the dates to a day that is bookable for your host. Times are UTC.

**Steps**

- [ ] *Availability*, *Your calendar*. Paste the link, *Connect calendar*. **Expect:** "Calendar connected", "Reading your events..." then "Last checked just now".
- [ ] In the Convex *Data* page open `externalBusy`. **Expect:** one row per busy block (no titles, only start and end).
- [ ] Open the host booking page as a guest on that day. **Expect:** the blocked hour (plus the buffer) is gone.
- [ ] Add a new event in Google Calendar, click *Refresh now*. **Expect:** the matching slot disappears within seconds. (Without the button, within 15 minutes.)
- [ ] Make the event a **repeating weekly** event. **Expect:** every week is blocked.
- [ ] Mark an event **Free** (not Busy) or make it **all-day**. **Expect:** it does *not* block times.
- [ ] Paste garbage (`https://example.com/`) and connect. **Expect:** an error shown in red: "That link isn't an iCal feed...".
- [ ] Paste `http://...`, `https://localhost/x`, `https://127.0.0.1/x`. **Expect:** rejected immediately.
- [ ] *Disconnect*. **Expect:** the rows disappear from `externalBusy` and slots return.
- [ ] Try booking a slot that the calendar blocks by calling the mutation directly. **Expect:** "That time was just taken." (The check runs inside the booking transaction.)

## I. Abuse protection

- [ ] **Per-host cap.** With the same guest email, book three different upcoming times with the same host. **Expect:** the 4th says "You already have several upcoming bookings with this host. Cancel one first."
- [ ] **Hourly cap.** Book and cancel repeatedly with one email until you have made 5 bookings in an hour. **Expect:** the 6th says "Too many bookings from this email just now. Please try again later."
- [ ] **Honeypot.** In the Convex dashboard run `public:createBooking` with a valid body plus `"website": "x"`. **Expect:** it returns a token as if it worked, but **no new row** appears in `bookings` and no email is sent.

## J. Plans and billing

Settings, *Plan & billing*.

- [ ] **Expect:** plan shows Free.
- [ ] *Upgrade to Pro*. **Expect:** redirected to Stripe Checkout. Pay with the test card.
- [ ] Return to settings (`?upgraded=1`). **Expect:** a "Welcome to Pro" toast; within a few seconds the plan shows Pro. (If not, the Stripe webhook is not reaching Convex.)
- [ ] As Pro: create more event types. **Expect:** allowed. Add custom questions, including a required one.
- [ ] Book that event as a guest. **Expect:** the questions show; leaving a required one empty is rejected; answers appear in the host's email and the booking. "Powered by Slotify" is **gone** from the page.
- [ ] *Manage billing* opens the Stripe portal. Cancel the subscription at period end. **Expect:** settings say "Pro ends on <date>. You'll move to Free after that."; still Pro until then.
- [ ] Cancel immediately in the Stripe dashboard. **Expect:** back to Free. Only the **oldest active** event type stays bookable; the others are hidden from guests but not deleted. Upgrading again brings them back.
- [ ] Optional: subscribe with test card `4000 0000 0000 0341` (it attaches fine, but later charges fail) and advance a Stripe test clock past the renewal. **Expect:** the status becomes `past_due`, which still counts as Pro while Stripe retries.

## K. Account settings and deletion

- [ ] Settings, change your username. **Expect:** your old link stops working, the new one works.
- [ ] Settings, *Manage account* opens Clerk's profile (it also has the delete-account option); change your name. **Expect:** after the Clerk webhook, the name on your booking page updates.
- [ ] Create one upcoming booking, then delete the account in Clerk's profile. **Expect (immediately):** the guest receives a cancellation email saying the host closed their account, and the Stripe subscription (if any) is cancelled. **Expect (about 10 minutes later):** the `users`, `eventTypes`, `bookings` and `externalBusy` rows for that user are gone.

## L. Time zones and daylight saving

- [ ] Set the host's time zone to `Europe/Berlin`, hours 09:00 to 17:00.
- [ ] As a guest in `America/New_York`, open the booking page. Look at Monday 22 March and Monday 29 March 2027 (Berlin changes clocks on 28 March; New York changed on 14 March). **Expect:** on each day the first slot is **09:00 in Berlin**. In the guest's own zone, the label shifts by an hour across the change.
- [ ] A host in a half-hour zone (`Asia/Kolkata`) with a guest in `Europe/London`. **Expect:** times like 14:30 appear correctly.

## M. Public pages, SEO and errors

- [ ] `/robots.txt` disallows `/dashboard`, `/onboarding`, `/b/`. `/sitemap.xml` lists only the landing page.
- [ ] `/does-not-exist-123` shows the custom 404.
- [ ] `/b/not-a-real-token` shows "Booking not found".
- [ ] Share a booking link in a chat app. **Expect:** a title and preview image.
- [ ] Toggle dark mode (theme button). **Expect:** every screen above is readable.
- [ ] Resize to phone width. **Expect:** the booking widget and the dashboard sidebar (a drawer) both work.

## N. Privacy checks (guest cannot see host secrets)

- [ ] On a booking page open the browser dev tools Network tab and look at the Convex responses. **Expect:** no host email, no Clerk id, no iCal link, and the event **location is not included** until after booking.
- [ ] Open `/b/<token>` of booking A while signed in as another host. **Expect:** you see only booking A (the token is the only key). Changing a character in the token shows "Booking not found".

---

## After all that

- [ ] `npm test` passes (34 tests).
- [ ] `npx tsc --noEmit` and `npm run lint` show no errors.
- [ ] `npm run build` completes with real environment values.
- [ ] Convex *Logs* show no unexpected errors from the session.
