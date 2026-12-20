// Statutory minimum notice from the employer, by length of service.
import type { FactLookup } from '../facts-core.ts';
import { addDays, serviceMonths } from './dates.ts';

export function statutoryNoticeWeeks(startDate: string, noticeDate: string, L: FactLookup): number {
  const months = serviceMonths(startDate, noticeDate);
  if (months < L('notice.min_service_months')) return 0;
  const years = Math.floor(months / 12);
  if (years < L('notice.per_year_from_years')) return L('notice.weeks_under_2_years');
  return Math.min(years * L('notice.weeks_per_year'), L('notice.max_weeks'));
}

/**
 * The date used to count length of service when the employer gave less than the legal minimum notice.
 * Sections 97(2) and 145(5) of the Employment Rights Act 1996 add the missing notice. The minimum runs
 * from the day notice was given or, with no notice, from the last day. Returns the last day itself when
 * the minimum notice was given.
 */
export function serviceEndWithMinimumNotice(startDate: string, lastDay: string, noticeDate: string | undefined, L: FactLookup): string {
  const from = noticeDate && noticeDate <= lastDay ? noticeDate : lastDay;
  const end = addDays(from, statutoryNoticeWeeks(startDate, from, L) * 7);
  return end > lastDay ? end : lastDay;
}
