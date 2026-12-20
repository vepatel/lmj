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
  /** A page on this site that explains the item. */
  link?: { href: string; text: string };
};

/**
 * The qualifying test if the legal minimum notice is added to the last day, as section 97(2) allows for
 * length of service. Returns null when full notice was given, or when a fact is missing.
 */
function withMinimumNotice(startDate: string, lastDay: string, noticeDate: string | undefined, L: FactLookup): { enough: boolean; needed: number } | null {
  const from = noticeDate && noticeDate <= lastDay ? noticeDate : lastDay;
  try {
    const end = addDays(from, statutoryNoticeWeeks(startDate, from, L) * 7);
    if (end <= lastDay) return null;
    const needed = L('unfair_dismissal.qualifying_months', end);
    return { enough: fullMonths(startDate, addDays(end, 1)) >= needed, needed };
  } catch {
    return null;
  }
}

export function keyDates(input: KeyDatesInput, L: FactLookup): KeyItem[] {
  const out: KeyItem[] = [];
  const { startDate, noticeDate, lastDay, today } = input;

  if (lastDay) {
    const months = maybe(L, 'tribunal.time_limit_months', lastDay);
    if (months !== undefined) {
      // The Act counts the months beginning with the last day, so the limit is the months less 1 day.
      // It runs from the day the job ended, with no added notice (Employment Rights Act 1996, sections 97 and 111).
      const date = addDays(addMonths(lastDay, months), -1);
      out.push({
        id: 'tribunal',
        kind: 'deadline',
        date,
        daysLeft: diffDays(today, date),
        title: 'Tribunal time limit for most claims',
        detail: `Contact Acas for early conciliation before this date. The law counts ${months} months beginning with your last day, which is ${months} months less 1 day.`,
        facts: ['tribunal.time_limit_months'],
        factDate: lastDay,
      });
    }
  }

  if (startDate && lastDay) {
    // Service runs from the first day to the last day, both included (section 211).
    const months = fullMonths(startDate, addDays(lastDay, 1));
    const years = fullYears(startDate, lastDay);

    const needed = maybe(L, 'unfair_dismissal.qualifying_months', lastDay);
    if (needed !== undefined) {
      const ok = months >= needed;
      const extra = ok ? null : withMinimumNotice(startDate, lastDay, noticeDate, L);
      const item: KeyItem = {
        id: 'unfair-dismissal',
        kind: 'status',
        title: ok ? 'You have the service needed to claim unfair dismissal' : 'You do not have the service needed for most unfair dismissal claims',
        detail: `You have ${months} full months of service by your last day. For your leaving date the qualifying period is ${needed} months.`,
        facts: ['unfair_dismissal.qualifying_months'],
        factDate: lastDay,
      };
      if (extra?.enough) {
        item.title = 'Check with Acas if you have enough service to claim unfair dismissal';
        item.detail += ' If you did not get the minimum notice the law requires, that notice can count towards your service.';
        if (extra.needed !== needed) {
          item.detail += ' Your last day is also close to the date the qualifying period changes, and how the two fit together is not settled.';
          item.link = { href: '/changes/2027-01-01/', text: 'What changes and who to ask' };
        }
      }
      out.push(item);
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
