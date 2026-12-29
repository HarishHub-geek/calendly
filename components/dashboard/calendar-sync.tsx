"use client";

import { useMutation } from "convex/react";
import { CalendarCheck, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/lib/errors";

/** Lets a host block out the events already in their Google, Outlook or Apple calendar. */
export function CalendarSync({ user }: { user: Doc<"users"> }) {
  const connect = useMutation(api.calendar.connect);
  const disconnect = useMutation(api.calendar.disconnect);
  const refresh = useMutation(api.calendar.refresh);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const connected = Boolean(user.icalUrl);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[1.75rem] border bg-card p-6">
      <h2 className="font-display text-2xl font-light">Your calendar</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Add your calendar&apos;s private link and meetings from Google, Outlook or Apple Calendar will block your booking times, so nobody gets double-booked.
      </p>

      {connected ? (
        <div className="mt-4 space-y-4">
          <p className="flex items-start gap-2 text-sm">
            <CalendarCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Calendar connected.{" "}
              {user.icalError ? (
                <span className="text-destructive">{user.icalError}</span>
              ) : user.icalSyncedAt ? (
                <span className="text-muted-foreground">Last checked {ago(user.icalSyncedAt)}. It refreshes every 15 minutes.</span>
              ) : (
                <span className="text-muted-foreground">Reading your events…</span>
              )}
            </span>
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="rounded-full" disabled={busy} onClick={() => run(() => refresh(), "Checking your calendar")}>
              <RefreshCw /> Refresh now
            </Button>
            <Button variant="ghost" size="sm" className="rounded-full" disabled={busy} onClick={() => run(() => disconnect(), "Calendar disconnected")}>
              Disconnect
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await connect({ url });
              setUrl("");
            }, "Calendar connected");
          }}
        >
          <Label htmlFor="ical-url">Private calendar link (iCal)</Label>
          <Input id="ical-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" required autoComplete="off" />
          <Button type="submit" className="rounded-full" disabled={busy || !url.trim()}>
            {busy && <Loader2 className="animate-spin" />} Connect calendar
          </Button>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Where do I find it?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                <b>Google:</b> Calendar settings → your calendar → Integrate calendar → Secret address in iCal format
              </li>
              <li>
                <b>Outlook:</b> Settings → Calendar → Shared calendars → Publish a calendar → copy the ICS link
              </li>
              <li>
                <b>Apple:</b> Calendar app → share the calendar as a public calendar → copy the link
              </li>
            </ul>
            <p className="mt-2">Treat the link like a password. Anyone with it can read your events. Only busy times are used; titles are never stored.</p>
          </details>
        </form>
      )}
    </section>
  );
}

function ago(ms: number) {
  const minutes = Math.round((Date.now() - ms) / 60_000);
  if (minutes < 1) return "just now";
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  return minutes < 60 ? rtf.format(-minutes, "minute") : rtf.format(-Math.round(minutes / 60), "hour");
}
