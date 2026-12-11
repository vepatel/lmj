// Key-dates engine. Every rule and figure comes from the facts lookup, picked by the reader's dates.
// Where sources may differ on how a limit is counted, the earlier date is shown.
import type { FactLookup } from '../facts-core.ts';
import { maybe } from '../facts-core.ts';
import { addDays, addMonths, diffDays, fullMonths, fullYears } from './dates.ts';
import { statutoryNoticeWeeks } from './notice.ts';

export type KeyDatesInput = {
  startDate?: string;
  dateOfBirth?: string;
  noticeDate?: string;
  lastDay?: string;
  today: string;
};

export type KeyItem = {
  id: string;
  kind: 'deadline' | 'status';
  date?: string;
  daysLeft?: number;
  title: string;
  detail: string;
  facts: string[];
  /** The date used to pick each fact, if any. */
  factDate?: string;
};

export function keyDates(input: KeyDatesInput, L: FactLookup): KeyItem[] {
  const out: KeyItem[] = [];
  const { startDate, noticeDate, lastDay, today } = input;

  if (lastDay) {
    const months = maybe(L, 'tribunal.time_limit_months', lastDay);
    if (months !== undefined) {
      // Counted as the limit in months less 1 day, the earlier reading.
      const date = addDays(addMonths(lastDay, months), -1);
      out.push({
        id: 'tribunal',
        kind: 'deadline',
        date,
        daysLeft: diffDays(today, date),
        title: 'Tribunal time limit for most claims',
        detail: `Contact Acas for early conciliation before this date. The limit is ${months} months less 1 day from your last day, the earlier way of counting it.`,
        facts: ['tribunal.time_limit_months'],
        factDate: lastDay,
      });
    }
  }

  if (startDate && lastDay) {
    const months = fullMonths(startDate, lastDay);
    const years = fullYears(startDate, lastDay);

    const needed = maybe(L, 'unfair_dismissal.qualifying_months', lastDay);
    if (needed !== undefined) {
      const ok = months >= needed;
      out.push({
        id: 'unfair-dismissal',
        kind: 'status',
        title: ok ? 'You have the service needed to claim unfair dismissal' : 'You do not have the service needed for most unfair dismissal claims',
        detail: `You have ${months} full months of service by your last day. For your leaving date the qualifying period is ${needed} months.`,
        facts: ['unfair_dismissal.qualifying_months'],
        factDate: lastDay,
      });
    }

    const reqYears = maybe(L, 'redundancy.qualifying_service_years');
    if (reqYears !== undefined) {
      out.push({
        id: 'redundancy-pay',
        kind: 'status',
        title: years >= reqYears ? 'You qualify for statutory redundancy pay on length of service' : 'You do not have the service for statutory redundancy pay',
        detail: `You have ${years} full years of service. Statutory redundancy pay needs ${reqYears} years.`,
        facts: ['redundancy.qualifying_service_years'],
      });
    }

    const jsYears = maybe(L, 'jobsearch.qualifying_years');
    if (jsYears !== undefined) {
      out.push({
        id: 'job-hunting',
        kind: 'status',
        title: years >= jsYears ? 'You can ask for paid time off to look for work' : 'You do not have the service for paid time off to look for work',
        detail: `This needs ${jsYears} years of service by the end of your notice.`,
        facts: ['jobsearch.qualifying_years'],
      });
    }
  }

  if (startDate && noticeDate) {
    try {
      const weeks = statutoryNoticeWeeks(startDate, noticeDate, L);
      const date = addDays(noticeDate, weeks * 7);
      out.push({
        id: 'notice',
        kind: 'deadline',
        date,
        daysLeft: diffDays(today, date),
        title: `Statutory minimum notice: ${weeks} weeks`,
        detail: 'If your employer gave the legal minimum, your notice runs at least to this date. Your contract may give more.',
        facts: ['notice.weeks_under_2_years', 'notice.weeks_per_year', 'notice.max_weeks'],
      });
    } catch {
      /* a notice fact is missing, so this item is left out */
    }
  }

  return out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'deadline' ? -1 : 1;
    return (a.date ?? '').localeCompare(b.date ?? '');
  });
}
