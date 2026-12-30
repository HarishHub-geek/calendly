/** 30 -> "30 min", 60 -> "1 h", 90 -> "1 h 30 min" */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "America/New_York" -> "America/New York", easier to read next to a time. */
export function formatZone(timezone: string) {
  return timezone.replaceAll("_", " ");
}
