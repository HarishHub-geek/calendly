import { expect, test } from "vitest";
import { bookingLimitError } from "../convex/lib/booking";

const now = Date.parse("2027-01-06T12:00:00Z");
const HOUR = 60 * 60_000;
const booking = (over: Partial<{ hostId: string; status: string; startAt: number; _creationTime: number }> = {}) => ({
  hostId: "h1",
  status: "confirmed",
  startAt: now + 24 * HOUR,
  _creationTime: now - 5 * HOUR,
  ...over,
});

test("allows a normal first booking", () => {
  expect(bookingLimitError([], "h1", now)).toBeNull();
});

test("blocks a burst of bookings in one hour", () => {
  const burst = Array.from({ length: 5 }, () => booking({ hostId: "other", _creationTime: now - 10 * 60_000 }));
  expect(bookingLimitError(burst, "h1", now)).toMatch(/Too many/);
});

test("old bookings don't count towards the hourly limit", () => {
  const old = Array.from({ length: 8 }, () => booking({ hostId: "other", startAt: now - HOUR, _creationTime: now - 3 * HOUR }));
  expect(bookingLimitError(old, "h1", now)).toBeNull();
});

test("caps upcoming bookings with the same host", () => {
  const three = Array.from({ length: 3 }, () => booking());
  expect(bookingLimitError(three, "h1", now)).toMatch(/several upcoming/);
  expect(bookingLimitError(three, "h2", now)).toBeNull();
});

test("cancelled and past bookings don't count as upcoming", () => {
  const list = [booking({ status: "cancelled" }), booking({ startAt: now - HOUR }), booking({ status: "cancelled" }), booking()];
  expect(bookingLimitError(list, "h1", now)).toBeNull();
});
