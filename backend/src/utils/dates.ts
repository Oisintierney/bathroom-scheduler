export function todayISO(tz: string): string {
  // en-CA formats as YYYY-MM-DD
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return fmt.format(new Date());
}

export function isoToDate(iso: string): Date {
  // Treat as UTC midnight to avoid DST drift.
  // Prisma @db.Date stores date-only (time ignored by DB).
  return new Date(`${iso}T00:00:00.000Z`);
}

export function dateToISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysISO(iso: string, days: number): string {
  const d = isoToDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return dateToISO(d);
}

export function clampToNonNegative(n: number): number {
  return n < 0 ? 0 : n;
}

export function diffDaysISO(fromIso: string, toIso: string): number {
  // (to - from) in whole days, using UTC midnight
  const a = isoToDate(fromIso).getTime();
  const b = isoToDate(toIso).getTime();
  return Math.round((b - a) / 86400000);
}
