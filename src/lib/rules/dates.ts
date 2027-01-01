// Date helpers on ISO strings (YYYY-MM-DD), in UTC so time zones never shift a day.

export function parse(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, n: number): string {
  const d = parse(isoDate);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Adds calendar months. If the day does not exist in the target month, uses that month's last day. */
export function addMonths(isoDate: string, n: number): string {
  const d = parse(isoDate);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return iso(target);
}

export function addYears(isoDate: string, n: number): string {
  return addMonths(isoDate, n * 12);
}

/** Whole days from a to b (b minus a). */
export function diffDays(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

/** Complete months from a to b. */
export function fullMonths(a: string, b: string): number {
  if (b < a) return 0;
  let n = 0;
  while (addMonths(a, n + 1) <= b) n++;
  return n;
}

/** Complete years from a to b. */
export function fullYears(a: string, b: string): number {
  return Math.floor(fullMonths(a, b) / 12);
}

/**
 * The day after n months of service that began on firstDay. Where the month it lands in has no
 * matching day, that is the first day of the month after, so the month must end before it counts.
 */
function monthsOfServiceEndBefore(firstDay: string, n: number): string {
  const d = parse(firstDay);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  if (d.getUTCDate() > last) target.setUTCMonth(target.getUTCMonth() + 1);
  else target.setUTCDate(d.getUTCDate());
  return iso(target);
}

/**
 * Complete months of service. Service includes the first and the last day worked
 * (Employment Rights Act 1996, section 211), so 1 August to 31 January is 6 months.
 * A job that started on 31 August has 6 months on 28 February, when that month ends, not the day before.
 */
export function serviceMonths(firstDay: string, lastDay: string): number {
  if (lastDay < firstDay) return 0;
  const end = addDays(lastDay, 1);
  let n = 0;
  while (monthsOfServiceEndBefore(firstDay, n + 1) <= end) n++;
  return n;
}

/** Complete years of service, counting the first and the last day worked. */
export function serviceYears(firstDay: string, lastDay: string): number {
  return Math.floor(serviceMonths(firstDay, lastDay) / 12);
}

export function isIso(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime());
}
