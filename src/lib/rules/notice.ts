// Statutory minimum notice from the employer, by length of service.
import type { FactLookup } from '../facts-core.ts';
import { fullMonths } from './dates.ts';

export function statutoryNoticeWeeks(startDate: string, noticeDate: string, L: FactLookup): number {
  const months = fullMonths(startDate, noticeDate);
  if (months < L('notice.min_service_months')) return 0;
  const years = Math.floor(months / 12);
  if (years < L('notice.per_year_from_years')) return L('notice.weeks_under_2_years');
  return Math.min(years * L('notice.weeks_per_year'), L('notice.max_weeks'));
}
