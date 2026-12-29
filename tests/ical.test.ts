import { expect, test } from "vitest";
import { busyFromIcs, mergeRanges, normalizeFeedUrl } from "../convex/lib/ical";

const wrap = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//test//EN\r\n${body}\r\nEND:VCALENDAR\r\n`;
const ms = (s: string) => Date.parse(s);
const from = ms("2027-01-01T00:00:00Z");
const to = ms("2027-02-01T00:00:00Z");

test("reads a simple UTC event", () => {
  const ics = wrap(`BEGIN:VEVENT\r\nUID:a\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20270106T100000Z\r\nDTEND:20270106T110000Z\r\nSUMMARY:Dentist\r\nEND:VEVENT`);
  expect(busyFromIcs(ics, from, to)).toEqual([{ start: ms("2027-01-06T10:00:00Z"), end: ms("2027-01-06T11:00:00Z") }]);
});

test("converts events that use a named time zone", () => {
  const ics = wrap(`BEGIN:VTIMEZONE\r\nTZID:Europe/Berlin\r\nBEGIN:STANDARD\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nTZNAME:CET\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:19700329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nTZNAME:CEST\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:b\r\nDTSTAMP:20261201T000000Z\r\nDTSTART;TZID=Europe/Berlin:20270106T100000\r\nDTEND;TZID=Europe/Berlin:20270106T113000\r\nEND:VEVENT`);
  // 10:00 in Berlin in January is 09:00 UTC.
  expect(busyFromIcs(ics, from, to)).toEqual([{ start: ms("2027-01-06T09:00:00Z"), end: ms("2027-01-06T10:30:00Z") }]);
});

test("expands a weekly event, skipping an excluded date and moving one instance", () => {
  const ics = wrap(
    [
      "BEGIN:VEVENT\r\nUID:w\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20270104T090000Z\r\nDTEND:20270104T093000Z\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nEXDATE:20270111T090000Z\r\nEND:VEVENT",
      "BEGIN:VEVENT\r\nUID:w\r\nDTSTAMP:20261201T000000Z\r\nRECURRENCE-ID:20270118T090000Z\r\nDTSTART:20270118T140000Z\r\nDTEND:20270118T143000Z\r\nEND:VEVENT",
    ].join("\r\n"),
  );
  expect(busyFromIcs(ics, from, to)).toEqual([
    { start: ms("2027-01-04T09:00:00Z"), end: ms("2027-01-04T09:30:00Z") },
    { start: ms("2027-01-18T14:00:00Z"), end: ms("2027-01-18T14:30:00Z") }, // moved
    { start: ms("2027-01-25T09:00:00Z"), end: ms("2027-01-25T09:30:00Z") },
  ]);
});

test("ignores all-day, free and cancelled events", () => {
  const ics = wrap(
    [
      "BEGIN:VEVENT\r\nUID:d\r\nDTSTAMP:20261201T000000Z\r\nDTSTART;VALUE=DATE:20270107\r\nDTEND;VALUE=DATE:20270108\r\nEND:VEVENT",
      "BEGIN:VEVENT\r\nUID:f\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20270108T100000Z\r\nDTEND:20270108T110000Z\r\nTRANSP:TRANSPARENT\r\nEND:VEVENT",
      "BEGIN:VEVENT\r\nUID:c\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20270109T100000Z\r\nDTEND:20270109T110000Z\r\nSTATUS:CANCELLED\r\nEND:VEVENT",
    ].join("\r\n"),
  );
  expect(busyFromIcs(ics, from, to)).toEqual([]);
});

test("only returns events inside the window", () => {
  const ics = wrap(`BEGIN:VEVENT\r\nUID:o\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20260601T100000Z\r\nDTEND:20260601T110000Z\r\nEND:VEVENT`);
  expect(busyFromIcs(ics, from, to)).toEqual([]);
});

test("a repeat-forever rule stops at the window end", () => {
  const ics = wrap(`BEGIN:VEVENT\r\nUID:r\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20260101T080000Z\r\nDTEND:20260101T083000Z\r\nRRULE:FREQ=DAILY\r\nEND:VEVENT`);
  expect(busyFromIcs(ics, from, ms("2027-01-04T00:00:00Z"))).toHaveLength(3);
});

test("merges overlapping ranges", () => {
  expect(mergeRanges([{ start: 5, end: 10 }, { start: 1, end: 6 }, { start: 20, end: 30 }])).toEqual([
    { start: 1, end: 10 },
    { start: 20, end: 30 },
  ]);
});

test("only accepts public https feed URLs", () => {
  expect(normalizeFeedUrl("webcal://calendar.google.com/x.ics")).toBe("https://calendar.google.com/x.ics");
  expect(normalizeFeedUrl(" https://outlook.office365.com/owa/calendar/x/reachcalendar.ics ")).toMatch(/^https:/);
  for (const bad of ["http://example.com/x.ics", "https://localhost/x", "https://127.0.0.1/x", "https://192.168.1.2/x", "https://[::1]/x", "https://user:pw@example.com/x", "https://example.com:8443/x", "not a url", "https://intranet/x"]) {
    expect(normalizeFeedUrl(bad), bad).toBeNull();
  }
});
