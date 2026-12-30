// Captures every page of the app into docs/screenshots/, driving the real UI with Playwright.
//
//   BASE_URL=http://localhost:3000 CONVEX_URL=https://<deployment>.convex.cloud HOST_USERNAME=alex EVENT_SLUG=intro \
//     STORAGE_STATE=.auth/host.json node scripts/screenshots.mjs
//
// - Guest pages need a host that already exists (the script makes one real booking through the form).
// - Signed-in pages need STORAGE_STATE: a Playwright session file for the host
//   (run `npx playwright-core ...` or your own login script once and save `context.storageState()`).
//   Without it those pages are skipped.
// - FAKE_CLERK_COOKIES=1 is only for running with placeholder Clerk keys (see docs/e2e-and-screenshots.md).
// - ONBOARDING_STATE is a session for an account that has NOT finished onboarding; used for the onboarding page.
// Needs Google Chrome installed (it is used instead of downloading a browser).
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const USERNAME = process.env.HOST_USERNAME ?? "alex";
const SLUG = process.env.EVENT_SLUG ?? "intro";
const OUT = process.env.OUT_DIR ?? "docs/screenshots";
const STATE = process.env.STORAGE_STATE;
const ONBOARDING_STATE = process.env.ONBOARDING_STATE;
const FAKE_COOKIES = process.env.FAKE_CLERK_COOKIES === "1";

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? "chrome" });
const taken = [];

async function context({ mobile = false, dark = false, auth = false, state = STATE } = {}) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    colorScheme: dark ? "dark" : "light",
    storageState: auth && state ? state : undefined,
  });
  await ctx.addInitScript((theme) => localStorage.setItem("theme", theme), dark ? "dark" : "light");
  if (FAKE_COOKIES) {
    const url = new URL(BASE);
    await ctx.addCookies([
      { name: "__client_uat", value: "0", domain: url.hostname, path: "/" },
      { name: "__clerk_db_jwt", value: "dummy", domain: url.hostname, path: "/" },
    ]);
  }
  return ctx;
}

async function settle(page) {
  await page.waitForLoadState("load");
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(900); // live queries and fonts
  await page.addStyleTag({ content: "nextjs-portal, [data-nextjs-toast] { display: none !important }" }).catch(() => {});
}

async function shot(page, name, { full = false } = {}) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  taken.push(name);
  console.log("  captured", name);
}

async function open(page, path) {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 60000 });
}

const timeButton = (page) => page.getByRole("button", { name: /^\d{1,2}:\d{2}(\s?[AP]M)?$/i });

// ---------- Guest pages (no sign-in) ----------
console.log("Guest pages");
let ctx = await context();
let page = await ctx.newPage();
await open(page, "/");
await shot(page, "01-landing", { full: true });
await open(page, `/${USERNAME}`);
await shot(page, "02-host-page");
await open(page, `/${USERNAME}/${SLUG}`);
await timeButton(page).first().waitFor({ timeout: 30000 });
await shot(page, "03-booking-pick-time");
await timeButton(page).first().click();
await page.getByLabel("Name").waitFor();
await page.getByLabel("Name").fill("Jordan Rivera");
await page.getByLabel("Email").fill(`shots-${Date.now().toString(36)}@example.com`);
await page.getByLabel(/Anything to share/).fill("Looking forward to it. I'd like to talk about the roadmap.");
await shot(page, "04-booking-details-form");
await page.getByRole("button", { name: "Confirm booking" }).click();
await page.getByText("You're booked.").waitFor({ timeout: 30000 });
await shot(page, "05-booking-confirmed");
await page.getByRole("link", { name: "Reschedule or cancel" }).click();
await page.getByRole("button", { name: "Reschedule" }).waitFor({ timeout: 30000 });
await shot(page, "06-manage-booking");
await page.getByRole("button", { name: "Reschedule" }).click();
await timeButton(page).first().waitFor({ timeout: 30000 });
await shot(page, "07-reschedule-picker");
await timeButton(page).nth(2).click();
await page.getByText(/Booking moved|Confirmed/).first().waitFor({ timeout: 30000 });
await shot(page, "08-manage-after-reschedule");
await page.getByRole("button", { name: "Cancel booking" }).click();
await page.getByLabel(/Reason/).fill("Plans changed, sorry!");
await shot(page, "09-cancel-confirm");
await page.getByRole("button", { name: "Cancel booking" }).click();
await page.getByText("Book another time").waitFor({ timeout: 30000 });
await shot(page, "10-booking-cancelled");
await open(page, "/b/this-is-not-a-real-token");
await page.getByText("Booking not found").waitFor({ timeout: 30000 });
await shot(page, "11-booking-not-found");
await open(page, "/no-such-page-here/nothing");
await shot(page, "12-not-found");
// Clerk's form is loaded from Clerk's servers. With placeholder keys it never appears, so say so in the file name.
for (const [name, path] of [["13-sign-in", "/sign-in"], ["14-sign-up", "/sign-up"]]) {
  await open(page, path);
  const form = await page.locator("input[name=identifier], input[name=emailAddress], .cl-rootBox").first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  await shot(page, form ? name : `${name}-frame-only`);
}
await ctx.close();

// ---------- Signed-in pages ----------
if (STATE || FAKE_COOKIES) {
  console.log("Signed-in pages");
  ctx = await context({ auth: true });
  page = await ctx.newPage();
  const dash = [
    ["20-dashboard-overview", "/dashboard", true],
    ["21-event-types", "/dashboard/event-types", true],
    ["22-event-type-new", "/dashboard/event-types/new", true],
    ["24-availability", "/dashboard/availability", true],
    ["25-settings", "/dashboard/settings", true],
  ];
  for (const [name, path, full] of dash) {
    await open(page, path);
    await shot(page, name, { full });
    if (name === "21-event-types") {
      const href = await page.locator('a[href^="/dashboard/event-types/"]:not([href$="/new"])').first().getAttribute("href");
      if (href) {
        await open(page, href);
        await shot(page, "23-event-type-edit", { full: true });
      }
    }
  }
  for (const tab of ["Past", "Cancelled"]) {
    await open(page, "/dashboard");
    await page.getByRole("tab", { name: new RegExp(tab, "i") }).click().catch(() => {});
    await shot(page, `20-dashboard-bookings-${tab.toLowerCase()}`, { full: true });
  }
  await ctx.close();

  if (ONBOARDING_STATE) {
    ctx = await context({ auth: true, state: ONBOARDING_STATE });
    page = await ctx.newPage();
    await open(page, "/onboarding");
    await shot(page, "26-onboarding");
    await ctx.close();
  }

  console.log("Dark mode and mobile");
  ctx = await context({ dark: true, auth: true });
  page = await ctx.newPage();
  for (const [name, path] of [["30-dark-landing", "/"], ["31-dark-booking", `/${USERNAME}/${SLUG}`], ["32-dark-dashboard", "/dashboard"], ["33-dark-availability", "/dashboard/availability"]]) {
    await open(page, path);
    await shot(page, name, { full: name.endsWith("landing") });
  }
  await ctx.close();
  ctx = await context({ mobile: true, auth: true });
  page = await ctx.newPage();
  for (const [name, path] of [["40-mobile-landing", "/"], ["41-mobile-booking", `/${USERNAME}/${SLUG}`], ["42-mobile-dashboard", "/dashboard"], ["43-mobile-availability", "/dashboard/availability"]]) {
    await open(page, path);
    await shot(page, name, { full: name.endsWith("landing") || name.endsWith("availability") });
  }
  await ctx.close();
} else {
  console.log("Skipping signed-in pages (set STORAGE_STATE to a saved host session).");
}

await browser.close();
console.log(`\n${taken.length} screenshots saved to ${OUT}/`);
