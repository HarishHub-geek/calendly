// End-to-end check of the guest-facing backend, run against a real Convex deployment.
//
//   CONVEX_URL=http://127.0.0.1:3210 HOST_USERNAME=alex EVENT_SLUG=intro node scripts/e2e-backend.mjs
//
// The host must already exist (see docs/e2e-and-screenshots.md for a seed). The script books, double-books,
// reschedules and cancels real rows, then cancels them again. Use a development deployment, never production.
import { ConvexHttpClient } from "convex/browser";

const url = process.env.CONVEX_URL ?? "http://127.0.0.1:3210";
const username = process.env.HOST_USERNAME ?? "alex";
const slug = process.env.EVENT_SLUG ?? "intro";
const client = new ConvexHttpClient(url);
const run = Date.now().toString(36); // keeps guest emails unique per run

let failed = 0;
const ok = (name) => console.log(`  ok    ${name}`);
const bad = (name, why) => (failed++, console.log(`  FAIL  ${name}: ${why}`));
const check = (name, cond, why = "condition was false") => (cond ? ok(name) : bad(name, why));
async function rejects(name, fn, pattern) {
  try {
    await fn();
    bad(name, "expected an error but it succeeded");
  } catch (e) {
    const msg = String(e?.data ?? e?.message ?? e);
    if (pattern.test(msg)) ok(`${name} -> "${msg}"`);
    else bad(name, `wrong error: ${msg}`);
  }
}

const DAY = 86_400_000;
const q = (name, args) => client.query(name, args);
const m = (name, args) => client.mutation(name, args);

const page = await q("public:eventType", { username, slug });
if (!page) throw new Error(`No bookable event "${slug}" for host "${username}" on ${url}. Seed the host first.`);
const eventTypeId = page.eventType._id;
const hostTz = page.host.timezone;
const slotsFor = (rescheduleToken) => q("public:slots", { eventTypeId, from: Date.now(), to: Date.now() + 30 * DAY, rescheduleToken });
const guest = (n, start, extra = {}) => ({
  eventTypeId, start, guestName: `Guest ${n}`, guestEmail: `e2e-${run}-${n}@example.com`, guestTimezone: "America/New_York", ...extra,
});
/** The first open slot on the n-th distinct day, so test bookings never touch each other's buffers. */
const pickSlot = (slots, n) => {
  const days = new Map();
  for (const s of slots) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: hostTz }).format(s);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(s);
  }
  return [...days.values()][n][2]; // third slot of that day: away from the day's edges
};

console.log(`Backend e2e against ${url} (host ${username}, event ${slug}, host zone ${hostTz})\n`);

console.log("Public data");
check("host page hides private data", !JSON.stringify(page).match(/@|clerkId|icalUrl/), "found private field in payload");
check("location is withheld before booking", !("location" in page.eventType));

console.log("Slots");
let slots = await slotsFor();
check("there are open slots", slots.length > 10, `only ${slots.length}`);
const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: hostTz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((p) => [p.type, p.value]));
check("every slot is a weekday inside host hours (9:00 to 17:00)", slots.every((s) => { const p = parts(s); return !["Sat", "Sun"].includes(p.weekday) && +p.hour >= 9 && +p.hour < 17; }));
check("no slot is sooner than the minimum notice (4 h)", slots.every((s) => s >= Date.now() + 4 * 3_600_000));
check("slots are sorted", slots.every((s, i) => i === 0 || s > slots[i - 1]));

console.log("Booking");
const A = pickSlot(slots, 2);
const a = await m("public:createBooking", guest(1, A, { notes: "e2e run", website: "" }));
check("createBooking returns a token and booking id", a.cancelToken?.length === 64 && a.bookingId, JSON.stringify(a));
slots = await slotsFor();
check("booked slot is gone", !slots.includes(A));
check("slots within the 15 min buffer are gone too", !slots.includes(A - 30 * 60_000) && !slots.includes(A + 30 * 60_000));
check("the slot after the buffer is still open", slots.includes(A + 60 * 60_000));
await rejects("double-booking the same slot", () => m("public:createBooking", guest(2, A)), /just taken/);
await rejects("a bad email", () => m("public:createBooking", guest(3, pickSlot(slots, 3), { guestEmail: "nope" })), /valid email/);
await rejects("a missing name", () => m("public:createBooking", guest(3, pickSlot(slots, 3), { guestName: "  " })), /name/i);
await rejects("an unknown time zone", () => m("public:createBooking", guest(3, pickSlot(slots, 3), { guestTimezone: "Mars/Base" })), /time zone/i);
await rejects("a time that is not a slot", () => m("public:createBooking", guest(3, A + 7 * 60_000)), /just taken/);

console.log("Guest view");
let view = await q("public:booking", { token: a.cancelToken });
check("manage page data: confirmed, in the future", view?.status === "confirmed" && view.started === false);
check("manage page shows the location after booking", view?.location === "https://meet.example.com/alex-intro");
check("manage page exposes no host email or account id", !/"email"|clerkId|icalUrl/.test(JSON.stringify(view.host)));
check("unknown token returns nothing", (await q("public:booking", { token: "0".repeat(64) })) === null);

console.log("Reschedule");
const ownSlots = await slotsFor(a.cancelToken);
check("while rescheduling, the booking's own time shows as free", ownSlots.includes(A));
check("without the token it stays blocked", !(await slotsFor()).includes(A));
const B = pickSlot(slots, 4);
await m("public:rescheduleByToken", { token: a.cancelToken, start: B });
view = await q("public:booking", { token: a.cancelToken });
check("booking moved to the new time", view.startAt === B);
slots = await slotsFor();
check("old time is free again", slots.includes(A));
check("new time is blocked", !slots.includes(B));
await rejects("rescheduling to the same time", () => m("public:rescheduleByToken", { token: a.cancelToken, start: B }), /already have/);
const other = await m("public:createBooking", guest(4, A));
await rejects("rescheduling onto another booking", () => m("public:rescheduleByToken", { token: other.cancelToken, start: B }), /just taken/);
await m("public:cancelByToken", { token: other.cancelToken }); // leave nothing behind
// The neighbouring slot is inside the booking's own buffer, so it is only open because the booking is ignored.
const shift = B + 30 * 60_000;
check("the neighbouring slot is offered while rescheduling", (await slotsFor(a.cancelToken)).includes(shift));
await m("public:rescheduleByToken", { token: a.cancelToken, start: shift });
check("a booking can move by 30 min onto its own buffer", (await q("public:booking", { token: a.cancelToken })).startAt === shift);
await rejects("a made-up token", () => m("public:rescheduleByToken", { token: "f".repeat(64), start: B }), /not found/i);

console.log("Cancel");
await m("public:cancelByToken", { token: a.cancelToken, reason: "e2e" });
view = await q("public:booking", { token: a.cancelToken });
check("booking is cancelled by the guest", view.status === "cancelled" && view.cancelledBy === "guest");
check("its slot is free again", (await slotsFor()).includes(shift));
await m("public:cancelByToken", { token: a.cancelToken });
ok("cancelling twice is harmless");
await rejects("rescheduling a cancelled booking", () => m("public:rescheduleByToken", { token: a.cancelToken, start: pickSlot(slots, 5) }), /cancelled/);

console.log("Abuse protection");
const hp = await m("public:createBooking", guest(5, pickSlot(slots, 6), { website: "http://spam.example" }));
check("honeypot looks like success", Boolean(hp.cancelToken));
check("honeypot stored nothing", (await q("public:booking", { token: hp.cancelToken })) === null);
const same = (i) => ({ ...guest(6, pickSlot(slots, 6 + i)), guestEmail: `e2e-${run}-cap@example.com` });
const made = [];
for (let i = 0; i < 3; i++) made.push(await m("public:createBooking", same(i)));
ok("three upcoming bookings with one host are allowed");
await rejects("a fourth upcoming booking with the same host", () => m("public:createBooking", same(3)), /several upcoming/);
for (const b of made) await m("public:cancelByToken", { token: b.cancelToken });
const burst = `e2e-${run}-burst@example.com`;
let hit = null;
for (let i = 0; i < 6 && !hit; i++) {
  try {
    const b = await m("public:createBooking", { ...guest(7, pickSlot(slots, 10 + i)), guestEmail: burst });
    await m("public:cancelByToken", { token: b.cancelToken });
  } catch (e) { hit = String(e.data ?? e.message); }
}
check("more than 5 bookings in an hour are refused", /Too many bookings/.test(hit ?? ""), `got ${hit}`);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
