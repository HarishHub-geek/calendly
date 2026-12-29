import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { getPlan } from "./plan";
import { getSlots } from "./slots";

const MAX_EVENT_MS = 8 * 60 * 60_000; // longest allowed event; bounds the busy-time lookup
const MAX_EXTERNAL_SPAN_MS = 14 * 24 * 60 * 60_000; // longest busy block we expect from a calendar feed

/**
 * Event types guests can book right now. On Free only the oldest active one is bookable,
 * so downgrading from Pro hides extras without deleting them.
 */
export async function bookableEventTypes(ctx: QueryCtx, host: Doc<"users">) {
  const all = await ctx.db
    .query("eventTypes")
    .withIndex("by_user_slug", (q) => q.eq("userId", host._id))
    .collect();
  const active = all.filter((e) => e.isActive && !e.deletedAt).sort((a, b) => a._creationTime - b._creationTime);
  return (await getPlan(ctx, host)) === "pro" ? active : active.slice(0, 1);
}

/**
 * Busy time overlapping [from, to), plus the host's buffer around it: confirmed bookings and,
 * if the host connected a calendar feed, their other events. `ignore` skips one booking (the one being rescheduled).
 */
export async function busyRanges(ctx: QueryCtx, hostId: Id<"users">, from: number, to: number, bufferMinutes: number, ignore?: Id<"bookings">) {
  const pad = bufferMinutes * 60_000;
  const bookings = await ctx.db
    .query("bookings")
    .withIndex("by_host_start", (q) => q.eq("hostId", hostId).gte("startAt", from - MAX_EVENT_MS - pad).lt("startAt", to + pad))
    .collect();
  const external = await ctx.db
    .query("externalBusy")
    .withIndex("by_user_start", (q) => q.eq("userId", hostId).gte("start", from - MAX_EXTERNAL_SPAN_MS).lt("start", to + pad))
    .collect();
  return [
    ...bookings.filter((b) => b.status === "confirmed" && b._id !== ignore).map((b) => ({ start: b.startAt, end: b.endAt })),
    ...external.filter((e) => e.end > from - pad).map((e) => ({ start: e.start, end: e.end })),
  ];
}

/** Open start times (UTC ms) for an event type between `from` and `to`. */
export async function openSlots(ctx: QueryCtx, host: Doc<"users">, eventType: Doc<"eventTypes">, from: number, to: number, ignore?: Id<"bookings">) {
  return getSlots({
    timezone: host.timezone,
    weeklyHours: host.weeklyHours,
    blockedDates: host.blockedDates,
    bufferMinutes: host.bufferMinutes,
    minNoticeMinutes: host.minNoticeMinutes,
    maxDaysAhead: host.maxDaysAhead,
    durationMinutes: eventType.durationMinutes,
    busy: await busyRanges(ctx, host._id, from, to, host.bufferMinutes, ignore),
    from,
    to,
    now: Date.now(),
  });
}

export async function hostByUsername(ctx: QueryCtx, username: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_username", (q) => q.eq("username", username.toLowerCase()))
    .unique();
}

/** What a guest may see about the host. Never the email or Clerk id. */
export function publicHost(host: Doc<"users">) {
  return { name: host.name ?? host.username, username: host.username, imageUrl: host.imageUrl, timezone: host.timezone };
}

/** What a guest may see about an event type. Location is only revealed after booking. */
export function publicEventType(e: Doc<"eventTypes">) {
  return {
    _id: e._id,
    title: e.title,
    slug: e.slug,
    description: e.description,
    durationMinutes: e.durationMinutes,
    color: e.color,
    questions: e.questions ?? [],
  };
}

const HOUR = 60 * 60_000;
export const MAX_BOOKINGS_PER_EMAIL_PER_HOUR = 5;
export const MAX_UPCOMING_PER_GUEST_PER_HOST = 3;

type PastBooking = { hostId: string; status: string; startAt: number; _creationTime: number };

/**
 * Cheap abuse guard for the public booking form. Returns a message when this guest email is
 * booking too much, otherwise null. `recent` is that email's latest bookings, newest first.
 */
export function bookingLimitError(recent: PastBooking[], hostId: string, now: number): string | null {
  const lastHour = recent.filter((b) => b._creationTime > now - HOUR).length;
  if (lastHour >= MAX_BOOKINGS_PER_EMAIL_PER_HOUR) return "Too many bookings from this email just now. Please try again later.";
  const upcomingWithHost = recent.filter((b) => b.hostId === hostId && b.status === "confirmed" && b.startAt > now).length;
  if (upcomingWithHost >= MAX_UPCOMING_PER_GUEST_PER_HOST) return "You already have several upcoming bookings with this host. Cancel one first.";
  return null;
}
