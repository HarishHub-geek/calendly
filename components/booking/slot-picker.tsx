"use client";

import { TZDate } from "@date-fns/tz";
import { useQuery } from "convex/react";
import { addMonths, format, parseISO, startOfMonth } from "date-fns";
import { Globe, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { TimezoneSelect } from "@/components/timezone-select";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { isoDate } from "@/convex/lib/slots";
import { cn } from "@/lib/utils";

type Props = {
  eventTypeId: Id<"eventTypes">;
  timezone: string;
  onTimezoneChange: (timezone: string) => void;
  onPick: (slot: number) => void;
  /** Set when moving an existing booking, so its own time shows as free. */
  rescheduleToken?: string;
};

/** Month calendar plus the open times for the chosen day, in the guest's time zone. */
export function SlotPicker({ eventTypeId, timezone, onTimezoneChange, onPick, rescheduleToken }: Props) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [pickedDate, setPickedDate] = useState<string>();
  const hops = useRef(0); // automatic jumps to a later month
  const userMoved = useRef(false);

  // Month boundaries in the guest's time zone, as UTC ms.
  const from = new TZDate(month.getFullYear(), month.getMonth(), 1, timezone).getTime();
  const to = new TZDate(month.getFullYear(), month.getMonth() + 1, 1, timezone).getTime();
  const slots = useQuery(api.public.slots, { eventTypeId, from, to, rescheduleToken });

  // Slots grouped by the guest's local date ("2026-12-17" -> [ms, ms, ...]).
  const byDay = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of slots ?? []) {
      const key = isoDate(new TZDate(s, timezone));
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  }, [slots, timezone]);

  // Late in a month there may be nothing left. Move on to the next month with open times
  // (up to 3 hops), unless the guest has already chosen a month themselves.
  useEffect(() => {
    if (slots?.length === 0 && !userMoved.current && hops.current < 3) {
      hops.current += 1;
      setMonth((m) => addMonths(m, 1));
    }
  }, [slots]);

  // Default to the first open day once slots load; keep the guest's pick while it's still open.
  const day = pickedDate && byDay.has(pickedDate) ? pickedDate : byDay.keys().next().value;
  const timeFmt = new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat(undefined, { timeZone: timezone, weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="grid gap-8 md:grid-cols-[auto_1fr]">
      <div>
        <h2 className="font-display text-2xl font-light">Pick a day</h2>
        <Calendar
          mode="single"
          month={month}
          onMonthChange={(m) => {
            userMoved.current = true;
            setMonth(m);
          }}
          selected={day ? parseISO(day) : undefined}
          onSelect={(d) => d && setPickedDate(format(d, "yyyy-MM-dd"))}
          disabled={(d) => !byDay.has(format(d, "yyyy-MM-dd"))}
          startMonth={startOfMonth(new Date())}
          className={cn("mt-4 rounded-2xl p-0 transition-opacity", slots === undefined && "opacity-50")}
        />
        <div className="mt-6 space-y-2">
          <Label htmlFor="guest-tz" className="flex items-center gap-2 text-muted-foreground">
            <Globe className="size-4" /> Your time zone
          </Label>
          <TimezoneSelect id="guest-tz" value={timezone} onChange={onTimezoneChange} />
        </div>
      </div>

      <div className="min-w-0">
        <h2 className="font-display text-2xl font-light">{day ? dayFmt.format(byDay.get(day)![0]) : "Pick a time"}</h2>
        {slots === undefined ? (
          <div className="mt-6 flex justify-center text-muted-foreground">
            <Loader2 className="animate-spin" />
          </div>
        ) : !day ? (
          <p className="mt-4 text-sm text-muted-foreground">No open times this month. Try the next one.</p>
        ) : (
          <div className="mt-4 grid max-h-[22rem] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-2 xl:grid-cols-3">
            {byDay.get(day)!.map((s) => (
              <button
                key={s}
                onClick={() => onPick(s)}
                className="rounded-full border px-3 py-2.5 text-sm tabular-nums transition-colors hover:border-primary hover:bg-accent hover:text-accent-foreground"
              >
                {timeFmt.format(s)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
