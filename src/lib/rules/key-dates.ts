// Key-dates engine. Every rule and figure comes from the facts lookup, picked by the reader's dates.
// Where sources may differ on how a limit is counted, the earlier date is shown.
import type { FactLookup } from '../facts-core.ts';
import { longDate, maybe } from '../facts-core.ts';
import { addDays, addMonths, diffDays, serviceMonths, serviceYears } from './dates.ts';
import { serviceEndWithMinimumNotice, statutoryNoticeWeeks } from './notice.ts';

export type KeyDatesInput = {
  startDate?: string;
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

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function keyDates(input: KeyDatesInput, L: FactLookup): KeyItem[] {
  const out: KeyItem[] = [];
  const { startDate, noticeDate, lastDay, today } = input;

  if (lastDay) {
    const months = maybe(L, 'tribunal.time_limit_months', lastDay);
    if (months !== undefined) {
      // The Act counts the months beginning with the last day, so the limit is the months less 1 day.
      // It runs from the day the job ended, with no added notice (Employment Rights Act 1996, sections 97 and 111).
      const date = addDays(addMonths(lastDay, months), -1);
      const counted = `The law counts ${months} months beginning with your last day, which is ${months} months less 1 day.`;
      out.push({
        id: 'tribunal',
        kind: 'deadline',
        date,
        daysLeft: diffDays(today, date),
        title: 'Tribunal time limit for most claims',
        detail: date < today
          ? `${counted} If you contacted Acas in time, your limit is later than this. A tribunal can accept a late claim only in limited cases. Acas can tell you more.`
          : `Contact Acas for early conciliation on or before this date. ${counted} If you have already contacted Acas, your limit may be later.`,
        facts: ['tribunal.time_limit_months'],
        factDate: lastDay,
      });
    }
  }

  if (startDate && lastDay) {
    const months = serviceMonths(startDate, lastDay);
    const years = serviceYears(startDate, lastDay);
    // Where the employer gave too little notice, the missing legal minimum counts as service.
    let serviceEnd = lastDay;
    try { serviceEnd = serviceEndWithMinimumNotice(startDate, lastDay, noticeDate, L); } catch { /* a notice fact is missing */ }
    const yearsWithNotice = serviceYears(startDate, serviceEnd);
    const noticeNote = ' If you did not get the minimum notice the law requires, that notice can count towards your service. This does not usually apply to gross misconduct.';

    const needed = maybe(L, 'unfair_dismissal.qualifying_months', lastDay);
    if (needed !== undefined) {
      const ok = months >= needed;
      const neededWithNotice = maybe(L, 'unfair_dismissal.qualifying_months', serviceEnd) ?? needed;
      const maybeOk = !ok && serviceEnd > lastDay && serviceMonths(startDate, serviceEnd) >= neededWithNotice;
      const item: KeyItem = {
        id: 'unfair-dismissal',
        kind: 'status',
        title: ok ? 'You have the service needed to claim unfair dismissal' : 'You do not have the service needed for most unfair dismissal claims',
        detail: `You have ${count(months, 'full month')} of service by your last day. For your leaving date the qualifying period is ${needed} months.`,
        facts: ['unfair_dismissal.qualifying_months'],
        factDate: lastDay,
      };
      if (maybeOk) {
        item.title = 'Check with Acas if you have enough service to claim unfair dismissal';
        item.detail += noticeNote;
        if (neededWithNotice !== needed) {
          item.detail += ' Your last day is also close to the date the qualifying period changed. The missing notice can move the date your job legally ends past it.';
          item.link = { href: '/changes/2027-01-01/', text: 'What changed and who to ask' };
        }
      }
      out.push(item);
    }

    const reqYears = maybe(L, 'redundancy.qualifying_service_years');
    if (reqYears !== undefined) {
      const ok = years >= reqYears;
      const maybeOk = !ok && yearsWithNotice >= reqYears;
      // The time limit runs from the day the job ended, without added notice (sections 145 and 164).
      const claimMonths = maybe(L, 'redundancy.claim_months');
      const claimBy = claimMonths === undefined ? '' : ` If your employer does not pay it, claim in writing by ${longDate(addDays(addMonths(lastDay, claimMonths), -1))}.`;
      out.push({
        id: 'redundancy-pay',
        kind: 'status',
        title: ok ? 'You qualify for statutory redundancy pay on length of service'
          : maybeOk ? 'Check with Acas if you have enough service for statutory redundancy pay'
            : 'You do not have the service for statutory redundancy pay',
        detail: `You have ${count(years, 'full year')} of service. Statutory redundancy pay needs ${reqYears} years.${maybeOk ? noticeNote : ''}${ok || maybeOk ? claimBy : ''}`,
        facts: ['redundancy.qualifying_service_years'],
        ...(ok || maybeOk ? { link: { href: '/money/redundancy-pay/', text: 'Work out how much' } } : {}),
      });
    }

    const jsYears = maybe(L, 'jobsearch.qualifying_years');
    if (jsYears !== undefined) {
      out.push({
        id: 'job-hunting',
        kind: 'status',
        title: yearsWithNotice >= jsYears ? 'You have the service for paid time off to look for work' : 'You do not have the service for paid time off to look for work',
        detail: `If you are being made redundant, you can ask for it. It needs ${jsYears} years of service by the end of your notice.`,
        facts: ['jobsearch.qualifying_years'],
      });
    }
  }

  if (startDate && noticeDate) {
    try {
      const weeks = statutoryNoticeWeeks(startDate, noticeDate, L);
      const date = addDays(noticeDate, weeks * 7);
      const short = lastDay !== undefined && lastDay < date;
      if (weeks === 0) {
        out.push({
          id: 'notice',
          kind: 'status',
          title: 'You do not have the service for statutory notice',
          detail: `Statutory notice starts once you have worked ${count(L('notice.min_service_months'), 'month')}. Your contract may still give you notice.`,
          facts: ['notice.min_service_months'],
        });
      } else {
        out.push({
          id: 'notice',
          kind: 'deadline',
          date,
          daysLeft: diffDays(today, date),
          title: `Statutory minimum notice: ${count(weeks, 'week')}`,
          detail: short
            ? 'The legal minimum notice runs to this date. Your last day is earlier, so you got less than the minimum.'
            : 'If your employer gave the legal minimum, your notice runs at least to this date. Your contract may give more.',
          facts: ['notice.weeks_under_2_years', 'notice.weeks_per_year', 'notice.max_weeks'],
          ...(short ? { link: { href: '/money/notice-and-holiday-pay/', text: 'Notice and pay instead of notice' } } : {}),
        });
      }
    } catch {
      /* a notice fact is missing, so this item is left out */
    }
  }

  return out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'deadline' ? -1 : 1;
    return (a.date ?? '').localeCompare(b.date ?? '');
  });
}
