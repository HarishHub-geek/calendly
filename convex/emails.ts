import { Resend } from "@convex-dev/resend";
import { v } from "convex/values";
import { Resend as ResendSdk } from "resend";
import { components, internal } from "./_generated/api";
import { internalAction, internalQuery } from "./_generated/server";
import { emailHtml, formatRange } from "./lib/emailTemplate";
import { buildIcs } from "./lib/ics";

// testMode would only deliver to Resend's test inboxes; Resend itself still limits an
// unverified domain to your own address, which is the safety net while setting up.
export const resend = new Resend(components.resend, { testMode: false });

const siteUrl = () => process.env.SITE_URL ?? "https://slotify.fun";
const from = () => process.env.EMAIL_FROM ?? "Slotify <onboarding@resend.dev>";

export const details = internalQuery({
  args: { bookingId: v.id("bookings") },
  handler: async (ctx, { bookingId }) => {
    const booking = await ctx.db.get(bookingId);
    const host = booking && (await ctx.db.get(booking.hostId));
    return booking && host ? { booking, host } : null;
  },
});

type Message = { to: string; replyTo?: string; subject: string; html: string; ics?: string };

const kinds = v.union(v.literal("confirmed"), v.literal("cancelled"), v.literal("rescheduled"), v.literal("reminder"));

/**
 * Sends the guest and host emails for a booking event. Scheduled from mutations.
 * `previousStart` is the old time for "rescheduled". `expectedStart` lets a reminder
 * drop itself if the booking was moved or cancelled after the reminder was scheduled.
 */
export const sendForBooking = internalAction({
  args: { bookingId: v.id("bookings"), kind: kinds, previousStart: v.optional(v.number()), expectedStart: v.optional(v.number()) },
  handler: async (ctx, { bookingId, kind, previousStart, expectedStart }) => {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return console.warn("RESEND_API_KEY is not set, so booking emails were skipped.");
    const data = await ctx.runQuery(internal.emails.details, { bookingId });
    if (!data) return;
    const { booking: b, host } = data;
    if (kind === "reminder" && (b.status !== "confirmed" || b.startAt !== expectedStart || b.startAt < Date.now())) return;

    const hostName = host.name ?? host.username;
    const manageUrl = `${siteUrl()}/b/${b.cancelToken}`;
    const cancelled = kind === "cancelled";
    const sequence = (b.rescheduleCount ?? 0) + (cancelled ? 1 : 0);
    const title = `${b.title} with ${hostName}`;
    const description = `Manage, reschedule or cancel: ${manageUrl}`;
    // The guest gets a real invite (Accept/Decline, updates in place). The host gets a plain calendar file.
    const guestIcs = buildIcs({
      uid: b._id,
      start: b.startAt,
      end: b.endAt,
      title,
      description,
      location: b.location,
      cancelled,
      sequence,
      organizer: host.email ? { name: hostName, email: host.email } : undefined,
      attendee: host.email ? { name: b.guestName, email: b.guestEmail } : undefined,
    });
    const hostIcs = buildIcs({
      uid: b._id,
      start: b.startAt,
      end: b.endAt,
      title: `${b.title} with ${b.guestName}`,
      description: `Guest: ${b.guestName} (${b.guestEmail})`,
      location: b.location,
      cancelled,
      sequence,
    });
    const extra = [
      ...(b.notes ? [{ label: "Notes", value: b.notes }] : []),
      ...(b.answers ?? []).map((a) => ({ label: a.label, value: a.value })),
    ];
    const was = previousStart ? [{ label: "Was", value: formatRange(previousStart, previousStart + (b.endAt - b.startAt), b.guestTimezone) }] : [];
    const hostWas = previousStart ? [{ label: "Was", value: formatRange(previousStart, previousStart + (b.endAt - b.startAt), host.timezone) }] : [];
    const where = { label: "Where", value: b.location ?? `${hostName} will share the details.` };
    const guestWhen = { label: "When", value: formatRange(b.startAt, b.endAt, b.guestTimezone) };
    const hostWhen = { label: "When", value: formatRange(b.startAt, b.endAt, host.timezone) };
    const dashboard = { label: "Open dashboard", url: `${siteUrl()}/dashboard` };

    const messages: Message[] = [];
    if (kind === "confirmed") {
      messages.push({
        to: b.guestEmail,
        replyTo: host.email,
        subject: `Confirmed: ${b.title} with ${hostName}`,
        ics: guestIcs,
        html: emailHtml({
          eyebrow: "Booking confirmed",
          heading: "You're booked.",
          intro: `Your ${b.title} with ${hostName} is confirmed. The calendar invite is attached.`,
          rows: [guestWhen, { label: "With", value: hostName }, where, ...extra],
          button: { label: "Manage booking", url: manageUrl },
          footer: "Plans changed? Use the button above to pick a new time or cancel, so the slot opens up for someone else.",
        }),
      });
      if (host.email) {
        messages.push({
          to: host.email,
          replyTo: b.guestEmail,
          subject: `New booking: ${b.guestName} · ${b.title}`,
          ics: hostIcs,
          html: emailHtml({
            eyebrow: "New booking",
            heading: `${b.guestName} booked you.`,
            intro: `A new ${b.title} was added to your Slotify calendar.`,
            rows: [hostWhen, { label: "Guest", value: `${b.guestName} (${b.guestEmail})` }, ...extra],
            button: dashboard,
          }),
        });
      }
    } else if (kind === "rescheduled") {
      messages.push({
        to: b.guestEmail,
        replyTo: host.email,
        subject: `New time: ${b.title} with ${hostName}`,
        ics: guestIcs,
        html: emailHtml({
          eyebrow: "Booking rescheduled",
          heading: "Your new time is set.",
          intro: `Your ${b.title} with ${hostName} was moved. The updated invite is attached.`,
          rows: [guestWhen, ...was, where],
          button: { label: "Manage booking", url: manageUrl },
        }),
      });
      if (host.email) {
        messages.push({
          to: host.email,
          replyTo: b.guestEmail,
          subject: `Rescheduled: ${b.guestName} · ${b.title}`,
          ics: hostIcs,
          html: emailHtml({
            eyebrow: "Booking rescheduled",
            heading: `${b.guestName} picked a new time.`,
            intro: `The ${b.title} with ${b.guestName} moved. Your calendar file is updated.`,
            rows: [hostWhen, ...hostWas],
            button: dashboard,
          }),
        });
      }
    } else if (kind === "reminder") {
      messages.push({
        to: b.guestEmail,
        replyTo: host.email,
        subject: `Reminder: ${b.title} with ${hostName} tomorrow`,
        html: emailHtml({
          eyebrow: "Reminder",
          heading: "Coming up soon.",
          intro: `Just a nudge about your ${b.title} with ${hostName}.`,
          rows: [guestWhen, where],
          button: { label: "Manage booking", url: manageUrl },
          footer: "Can't make it anymore? Reschedule or cancel from the link above.",
        }),
      });
    } else {
      const by = b.cancelledBy === "host" ? hostName : b.guestName;
      const reason = b.cancelReason ? [{ label: "Reason", value: b.cancelReason }] : [];
      messages.push({
        to: b.guestEmail,
        replyTo: host.email,
        subject: `Cancelled: ${b.title} with ${hostName}`,
        ics: guestIcs,
        html: emailHtml({
          eyebrow: "Booking cancelled",
          heading: "This meeting is off.",
          intro: `${by} cancelled your ${b.title}.`,
          rows: [{ label: "Was", value: guestWhen.value }, ...reason],
          button: { label: "Book another time", url: `${siteUrl()}/${host.username}` },
        }),
      });
      if (host.email) {
        messages.push({
          to: host.email,
          replyTo: b.guestEmail,
          subject: `Cancelled: ${b.guestName} · ${b.title}`,
          ics: hostIcs,
          html: emailHtml({
            eyebrow: "Booking cancelled",
            heading: "A meeting was cancelled.",
            intro: `${by} cancelled the ${b.title} with ${b.guestName}. The time is open again.`,
            rows: [{ label: "Was", value: hostWhen.value }, ...reason],
            button: dashboard,
          }),
        });
      }
    }

    const sdk = new ResendSdk(apiKey);
    for (const m of messages) {
      // sendEmailManually (not the batch API) because batch sending doesn't support attachments.
      await resend.sendEmailManually(ctx, { from: from(), to: m.to, subject: m.subject }, async (emailId) => {
        const { data: sent, error } = await sdk.emails.send({
          from: from(),
          to: m.to,
          replyTo: m.replyTo,
          subject: m.subject,
          html: m.html,
          attachments: m.ics ? [{ filename: "invite.ics", content: base64(m.ics), contentType: `text/calendar; method=${m.ics.match(/METHOD:(\w+)/)?.[1] ?? "PUBLISH"}; charset=UTF-8` }] : undefined,
          headers: { "Idempotency-Key": emailId },
        });
        if (error || !sent) throw new Error(`Email to ${m.to} failed: ${error?.message}`);
        return sent.id;
      });
    }
  },
});

/** UTF-8 safe base64 (btoa alone breaks on non-Latin characters like "ö"). */
function base64(text: string) {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
