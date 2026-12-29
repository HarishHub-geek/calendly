import ICAL from "ical.js";

export type BusyRange = { start: number; end: number }; // UTC ms

const MAX_OCCURRENCES = 20_000; // stops runaway "repeat forever" rules from eating the action's time

/**
 * Busy time from an iCal feed (the "secret address" Google, Outlook and Apple calendars offer),
 * limited to [from, to). Expands repeating events and honours moved or cancelled instances.
 * Skips all-day events, events marked "free", and cancelled ones, since those shouldn't block a booking.
 */
export function busyFromIcs(text: string, from: number, to: number): BusyRange[] {
  // The time zone registry is global, so start clean for every feed.
  ICAL.TimezoneService.reset();
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);

  const events = root.getAllSubcomponents("vevent").map((component) => new ICAL.Event(component));
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  const standalone: ICAL.Event[] = [];
  for (const event of events) {
    if (event.isRecurrenceException()) exceptions.push(event);
    else {
      masters.set(event.uid, event);
      standalone.push(event);
    }
  }
  for (const exception of exceptions) {
    const master = masters.get(exception.uid);
    if (master) master.relateException(exception);
    else standalone.push(exception); // moved instance whose original isn't in the feed
  }

  const busy: BusyRange[] = [];
  const add = (start: number, end: number) => {
    if (end > from && start < to && end > start) busy.push({ start, end });
  };

  for (const event of standalone) {
    if (!blocksTime(event.component) || event.startDate.isDate) continue;
    if (!event.isRecurring()) {
      add(event.startDate.toJSDate().getTime(), event.endDate.toJSDate().getTime());
      continue;
    }
    const it = event.iterator();
    for (let n = 0, next = it.next(); next && n < MAX_OCCURRENCES; n++, next = it.next()) {
      if (next.toJSDate().getTime() >= to) break;
      const occurrence = event.getOccurrenceDetails(next);
      if (!blocksTime(occurrence.item.component)) continue;
      add(occurrence.startDate.toJSDate().getTime(), occurrence.endDate.toJSDate().getTime());
    }
  }

  return mergeRanges(busy);
}

function blocksTime(component: ICAL.Component) {
  const status = String(component.getFirstPropertyValue("status") ?? "").toUpperCase();
  const transp = String(component.getFirstPropertyValue("transp") ?? "").toUpperCase();
  return status !== "CANCELLED" && transp !== "TRANSPARENT";
}

/** Sorts and joins overlapping ranges, so a busy day is a handful of rows, not hundreds. */
export function mergeRanges(ranges: BusyRange[]): BusyRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const out: BusyRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** Only plain https feeds are fetched. webcal:// is just https:// with a different label. */
export function normalizeFeedUrl(input: string): string | null {
  const raw = input.trim().replace(/^webcal:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const isIp = /^[\d.]+$/.test(host) || host.includes(":");
  if (isIp || host === "localhost" || !host.includes(".") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  return url.toString();
}
