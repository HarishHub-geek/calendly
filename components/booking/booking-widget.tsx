"use client";

import { useMutation } from "convex/react";
import { ArrowLeft, CalendarPlus, Check, Clock, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { HostAvatar } from "@/components/booking/public-shell";
import { SlotPicker } from "@/components/booking/slot-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buildIcs } from "@/convex/lib/ics";
import { errorMessage } from "@/lib/errors";
import { formatDuration, formatZone } from "@/lib/format";

type Props = {
  host: { name: string; username: string; imageUrl?: string };
  eventType: {
    _id: Id<"eventTypes">;
    title: string;
    description?: string;
    durationMinutes: number;
    color: string;
    questions: { label: string; required: boolean }[];
  };
};

export function BookingWidget({ host, eventType }: Props) {
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [slot, setSlot] = useState<number>();
  const [step, setStep] = useState<"pick" | "form" | "done">("pick");
  const [booked, setBooked] = useState<{ cancelToken: string; bookingId: string }>();

  const timeFmt = new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: "numeric", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat(undefined, { timeZone: timezone, weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="overflow-hidden rounded-[2rem] border bg-card shadow-2xl shadow-black/10">
      <div className="h-1.5" style={{ backgroundColor: eventType.color }} />
      <div className="grid lg:grid-cols-[18rem_1fr]">
        {/* Event details */}
        <aside className="border-b p-6 sm:p-8 lg:border-r lg:border-b-0">
          {step !== "pick" && step !== "done" && (
            <Button variant="ghost" size="sm" className="-ml-2 mb-4 rounded-full" onClick={() => setStep("pick")}>
              <ArrowLeft /> Back
            </Button>
          )}
          <div className="flex items-center gap-3">
            <HostAvatar name={host.name} imageUrl={host.imageUrl} className="size-10" />
            <Link href={`/${host.username}`} className="text-sm text-muted-foreground hover:text-foreground">
              {host.name}
            </Link>
          </div>
          <h1 className="mt-4 font-display text-3xl font-light leading-tight">{eventType.title}</h1>
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="size-4" /> {formatDuration(eventType.durationMinutes)}
          </p>
          {slot && step !== "pick" && (
            <p className="mt-2 flex items-start gap-2 text-sm font-medium">
              <CalendarPlus className="mt-0.5 size-4 shrink-0" />
              {dayFmt.format(slot)}, {timeFmt.format(slot)}
            </p>
          )}
          {eventType.description && <p className="mt-5 text-sm whitespace-pre-line text-muted-foreground">{eventType.description}</p>}
        </aside>

        <section className="p-6 sm:p-8">
          {/* Kept mounted so going Back keeps the month and day the guest was on. */}
          <div hidden={step !== "pick"}>
            <SlotPicker
              eventTypeId={eventType._id}
              timezone={timezone}
              onTimezoneChange={setTimezone}
              onPick={(s) => {
                setSlot(s);
                setStep("form");
              }}
            />
          </div>

          {step === "form" && slot && (
            <BookingForm
              eventTypeId={eventType._id}
              questions={eventType.questions}
              slot={slot}
              timezone={timezone}
              onBooked={(result) => {
                setBooked(result);
                setStep("done");
              }}
              onTaken={() => setStep("pick")}
            />
          )}

          {step === "done" && slot && booked && (
            <Confirmation host={host} title={eventType.title} slot={slot} durationMinutes={eventType.durationMinutes} when={`${dayFmt.format(slot)}, ${timeFmt.format(slot)} (${formatZone(timezone)})`} booked={booked} />
          )}
        </section>
      </div>
    </div>
  );
}

function BookingForm({
  eventTypeId,
  questions,
  slot,
  timezone,
  onBooked,
  onTaken,
}: {
  eventTypeId: Id<"eventTypes">;
  questions: { label: string; required: boolean }[];
  slot: number;
  timezone: string;
  onBooked: (booked: { cancelToken: string; bookingId: string }) => void;
  onTaken: () => void;
}) {
  const createBooking = useMutation(api.public.createBooking);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const booked = await createBooking({
        eventTypeId,
        start: slot,
        guestName: name,
        guestEmail: email,
        guestTimezone: timezone,
        notes,
        website: honeypot,
        answers: questions.map((q, i) => ({ label: q.label, value: answers[i] })),
      });
      onBooked(booked);
    } catch (err) {
      const message = errorMessage(err);
      toast.error(message);
      setSubmitting(false);
      if (message.includes("just taken")) onTaken();
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-5">
      <h2 className="font-display text-2xl font-light">Your details</h2>
      {/* Honeypot: invisible to people, tempting to bots. */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
      />
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="email" />
        <p className="text-xs text-muted-foreground">Your confirmation and calendar invite go here.</p>
      </div>
      {questions.map((q, i) => (
        <div key={q.label} className="space-y-2">
          <Label htmlFor={`q${i}`}>
            {q.label}
            {q.required ? "" : <span className="font-normal text-muted-foreground"> (optional)</span>}
          </Label>
          <Input id={`q${i}`} value={answers[i]} required={q.required} maxLength={1000} onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))} />
        </div>
      ))}
      <div className="space-y-2">
        <Label htmlFor="notes">
          Anything to share? <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={3} />
      </div>
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={submitting}>
        {submitting && <Loader2 className="animate-spin" />}
        Confirm booking
      </Button>
    </form>
  );
}

function Confirmation({
  host,
  title,
  slot,
  durationMinutes,
  when,
  booked,
}: {
  host: { name: string };
  title: string;
  slot: number;
  durationMinutes: number;
  when: string;
  booked: { cancelToken: string; bookingId: string };
}) {
  const { cancelToken, bookingId } = booked;
  function downloadInvite() {
    const ics = buildIcs({
      uid: bookingId || cancelToken, // same id as the emailed invite, so calendars treat them as one event
      start: slot,
      end: slot + durationMinutes * 60_000,
      title: `${title} with ${host.name}`,
      description: `Manage or cancel: ${window.location.origin}/b/${cancelToken}`,
    });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "invite.ics" });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col items-center py-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30">
        <Check className="size-6" />
      </span>
      <p className="eyebrow mt-6 text-primary">Confirmed</p>
      <h2 className="mt-3 font-display text-4xl font-light">You&apos;re booked.</h2>
      <p className="mt-3 max-w-sm text-muted-foreground">
        {title} with {host.name}
        <br />
        <span className="font-medium text-foreground">{when}</span>
      </p>
      <p className="mt-4 text-sm text-muted-foreground">A confirmation with the meeting details is on its way to your inbox.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button variant="outline" className="rounded-full" onClick={downloadInvite}>
          <CalendarPlus /> Add to calendar
        </Button>
        <Button asChild variant="ghost" className="rounded-full">
          <Link href={`/b/${cancelToken}`}>Reschedule or cancel</Link>
        </Button>
      </div>
    </div>
  );
}
