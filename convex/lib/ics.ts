// Minimal iCalendar (RFC 5545) invite. Calendar apps show it as an event card with "Add to calendar".

type Person = { name: string; email: string };

type Invite = {
  uid: string;
  start: number; // UTC ms
  end: number;
  title: string;
  description?: string;
  location?: string;
  cancelled?: boolean; // sends METHOD:CANCEL so calendars remove the event
  // With both set, this is a real invite (METHOD:REQUEST): Gmail and Outlook show Accept/Decline
  // and update the same event when it is rescheduled. Without them it's a plain "add to calendar" file.
  organizer?: Person;
  attendee?: Person;
  sequence?: number; // bump on every change so calendars know which version is newest
  now?: number; // only for tests
};

export function buildIcs(i: Invite) {
  const invite = Boolean(i.organizer && i.attendee);
  const method = i.cancelled ? "CANCEL" : invite ? "REQUEST" : "PUBLISH";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Slotify//Bookings//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${i.uid}@slotify`,
    `SEQUENCE:${i.sequence ?? (i.cancelled ? 1 : 0)}`,
    `DTSTAMP:${stamp(i.now ?? Date.now())}`,
    `DTSTART:${stamp(i.start)}`,
    `DTEND:${stamp(i.end)}`,
    `SUMMARY:${escape(i.title)}`,
    i.description && `DESCRIPTION:${escape(i.description)}`,
    i.location && `LOCATION:${escape(i.location)}`,
    invite && `ORGANIZER;CN=${param(i.organizer!.name)}:mailto:${i.organizer!.email}`,
    invite && `ATTENDEE;CN=${param(i.attendee!.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${i.attendee!.email}`,
    `STATUS:${i.cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean) as string[];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** 1700000000000 -> "20231114T221320Z" */
function stamp(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escape(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Parameter values (like CN) can't contain quotes; wrap in quotes so commas and colons are fine. */
function param(text: string) {
  return `"${text.replace(/["\r\n]/g, "")}"`;
}

/**
 * Lines longer than 75 bytes continue on the next line, indented by one space.
 * Counts UTF-8 bytes (not characters) and never splits a character in half.
 */
export function fold(line: string) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // The first line may hold 75 bytes; continuation lines lose one to the leading space.
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}
