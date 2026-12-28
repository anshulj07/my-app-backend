// The server decides when a check-in code may leave the database: 60 minutes before the start.

// "2026-12-30" + "18:30" are wall-clock values in the event's time zone, not the server's.
function zonedMs(date: string, time: string, timeZone: string): number {
  const utc = Date.parse(`${date.slice(0, 10)}T${time.slice(0, 5)}:00Z`);
  if (!Number.isFinite(utc)) return NaN;
  const format = (zone: string) => new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(format(timeZone).formatToParts(utc).map((p) => [p.type, p.value]));
  } catch {
    parts = Object.fromEntries(format("Asia/Kolkata").formatToParts(utc).map((p) => [p.type, p.value]));
  }
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return utc - (wall - utc);
}

// date + time come first: editing an event can leave startsAt shifted by the server's time zone.
function startMs(event: any, booking?: any): number {
  const recurring = event?.isRecurring === true || event?.isRecurring === "true" || event?.kind === "recurring";
  const date = recurring || !event?.date ? booking?.startDate || event?.date : event.date;
  const time = booking?.startTime || event?.time;
  if (date) {
    const ms = zonedMs(String(date), String(time || "00:00"), event?.timezone || "Asia/Kolkata");
    if (Number.isFinite(ms)) return ms;
  }
  return event?.startsAt ? new Date(event.startsAt).getTime() : NaN;
}

/** The code if it is unlocked (or the start is unknown), otherwise "". */
export function visibleOtp(otp: unknown, event: any, booking?: any): string {
  const start = startMs(event, booking);
  if (Number.isFinite(start) && Date.now() < start - 60 * 60 * 1000) return "";
  return otp ? String(otp) : "";
}

/** For event objects sent to the app: nobody's code belongs in them. */
export function withoutOtps<T extends object>(event: T): T {
  const { attendees } = event as { attendees?: unknown };
  if (!Array.isArray(attendees)) return event;
  return { ...event, attendees: attendees.map(({ checkInOtp, ...rest }: any) => rest) };
}
