import { expect, test } from "vitest";
import { buildIcs, fold } from "../convex/lib/ics";

/** Undo line folding so assertions can read whole lines. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "");

const base = {
  uid: "abc",
  start: Date.parse("2027-01-06T10:00:00Z"),
  end: Date.parse("2027-01-06T10:30:00Z"),
  title: "Intro call with Jane",
  now: Date.parse("2027-01-01T00:00:00Z"),
};

test("plain invite is a PUBLISH file with the right times", () => {
  const ics = buildIcs(base);
  expect(ics).toContain("METHOD:PUBLISH");
  expect(ics).toContain("DTSTART:20270106T100000Z");
  expect(ics).toContain("DTEND:20270106T103000Z");
  expect(ics).toContain("UID:abc@slotify");
  expect(ics).not.toContain("ATTENDEE");
  expect(ics.endsWith("\r\n")).toBe(true);
});

test("organizer and attendee make it a real invite", () => {
  const ics = unfold(buildIcs({ ...base, organizer: { name: "Jane Host", email: "jane@example.com" }, attendee: { name: "Sam, Guest", email: "sam@example.com" } }));
  expect(ics).toContain("METHOD:REQUEST");
  expect(ics).toContain('ORGANIZER;CN="Jane Host":mailto:jane@example.com');
  expect(ics).toContain('ATTENDEE;CN="Sam, Guest";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:sam@example.com');
});

test("cancelling switches the method and status", () => {
  const ics = buildIcs({ ...base, cancelled: true, organizer: { name: "J", email: "j@x.com" }, attendee: { name: "S", email: "s@x.com" } });
  expect(ics).toContain("METHOD:CANCEL");
  expect(ics).toContain("STATUS:CANCELLED");
});

test("sequence goes up when a booking changes", () => {
  expect(buildIcs({ ...base, sequence: 2 })).toContain("SEQUENCE:2");
});

test("escapes commas, semicolons and newlines in text", () => {
  const ics = buildIcs({ ...base, title: "A, B; C", description: "line1\nline2" });
  expect(ics).toContain("SUMMARY:A\\, B\\; C");
  expect(ics).toContain("DESCRIPTION:line1\\nline2");
});

test("folds long lines by bytes without splitting characters", () => {
  const long = "SUMMARY:" + "é".repeat(100) + "😀".repeat(20);
  const folded = fold(long);
  for (const [i, part] of folded.split("\r\n").entries()) {
    expect(new TextEncoder().encode(i === 0 ? part : part.slice(1)).length).toBeLessThanOrEqual(i === 0 ? 75 : 74);
  }
  expect(folded.replace(/\r\n /g, "")).toBe(long);
});
