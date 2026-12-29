// Calendar feed sync. A host pastes the private iCal address of their Google, Outlook or Apple
// calendar; we copy its busy time into `externalBusy`, and slot lookups treat that time as taken.
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { busyFromIcs, normalizeFeedUrl } from "./lib/ical";

const DAY = 24 * 60 * 60_000;
const MAX_FEED_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 2000;
const GENERIC_ERROR = "Couldn't read the calendar link. Check that it is correct and try again.";

/** A problem worth showing to the host as-is. Anything else gets the generic message. */
class FeedError extends Error {}

/** Saves the feed address and pulls it straight away, so the host sees it work. */
export const connect = mutation({
  args: { url: v.string() },
  handler: async (ctx, { url }) => {
    const user = await requireUser(ctx);
    const feed = normalizeFeedUrl(url);
    if (!feed) throw new ConvexError("Paste the full private iCal address. It starts with https:// or webcal://.");
    await ctx.db.patch(user._id, { icalUrl: feed, icalError: undefined, icalSyncedAt: undefined });
    await ctx.scheduler.runAfter(0, internal.calendar.sync, { userId: user._id });
  },
});

export const disconnect = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await ctx.db.patch(user._id, { icalUrl: undefined, icalError: undefined, icalSyncedAt: undefined });
    const rows = await ctx.db
      .query("externalBusy")
      .withIndex("by_user_start", (q) => q.eq("userId", user._id))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
  },
});

/** "Sync now" button. Same work as the 15-minute timer. */
export const refresh = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (user.icalUrl) await ctx.scheduler.runAfter(0, internal.calendar.sync, { userId: user._id });
  },
});

export const feedFor = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    return user?.icalUrl ? { url: user.icalUrl, maxDaysAhead: user.maxDaysAhead } : null;
  },
});

export const feedUsers = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_icalUrl", (q) => q.gt("icalUrl", ""))
      .collect();
    return users.map((u) => u._id);
  },
});

/** Fetches one host's feed and swaps in their fresh busy time. Errors are saved for the settings page, never thrown. */
export const sync = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const feed = await ctx.runQuery(internal.calendar.feedFor, { userId });
    if (!feed) return;
    try {
      const response = await fetch(feed.url, { headers: { Accept: "text/calendar" }, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new FeedError(`The calendar server answered ${response.status}.`);
      if (!normalizeFeedUrl(response.url)) throw new FeedError("The calendar link redirected somewhere unsafe.");
      const text = await response.text();
      if (text.length > MAX_FEED_BYTES) throw new FeedError("That calendar is too large to read.");
      if (!text.includes("BEGIN:VCALENDAR")) throw new FeedError("That link isn't an iCal feed. Use the secret address in iCal format.");
      const now = Date.now();
      const ranges = busyFromIcs(text, now - DAY, now + (feed.maxDaysAhead + 1) * DAY);
      await ctx.runMutation(internal.calendar.store, { userId, url: feed.url, ranges: ranges.slice(0, MAX_ROWS) });
    } catch (err) {
      console.warn(`Calendar sync failed for ${userId}:`, err);
      await ctx.runMutation(internal.calendar.store, { userId, url: feed.url, error: err instanceof FeedError ? err.message : GENERIC_ERROR });
    }
  },
});

/** Replaces the host's busy rows in one transaction. Ignored if they changed or removed the link meanwhile. */
export const store = internalMutation({
  args: { userId: v.id("users"), url: v.string(), ranges: v.optional(v.array(v.object({ start: v.number(), end: v.number() }))), error: v.optional(v.string()) },
  handler: async (ctx, { userId, url, ranges, error }) => {
    const user = await ctx.db.get(userId);
    if (!user || user.icalUrl !== url) return;
    if (error) {
      await ctx.db.patch(userId, { icalError: error }); // keep the last good data rather than freeing every slot
      return;
    }
    const old = await ctx.db
      .query("externalBusy")
      .withIndex("by_user_start", (q) => q.eq("userId", userId))
      .collect();
    for (const row of old) await ctx.db.delete(row._id);
    for (const r of ranges ?? []) await ctx.db.insert("externalBusy", { userId, ...r });
    await ctx.db.patch(userId, { icalSyncedAt: Date.now(), icalError: undefined });
  },
});

/** Timer entry point: refreshes every host who connected a calendar. */
export const syncAll = internalAction({
  args: {},
  handler: async (ctx) => {
    const ids = await ctx.runQuery(internal.calendar.feedUsers, {});
    // One scheduled run per host, so a slow or broken feed can't hold up the rest.
    for (const userId of ids) await ctx.scheduler.runAfter(0, internal.calendar.sync, { userId });
  },
});
