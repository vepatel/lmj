// Runway projection. Pure: no DOM, no storage. Money in whole pence, dates as ISO strings.
// Every rule figure comes from the facts lookup.
import type { FactLookup } from '../facts-core.ts';
import { longDate, maybe, money } from '../facts-core.ts';
import { addDays, addMonths, diffDays } from './dates.ts';
import { ucSavings } from './uc-savings.ts';

export type Outgoing = { id: string; label: string; pence: number; essential: boolean };

export type RunwayInput = {
  /** Last day paid by the employer. The projection starts the next day. */
  lastDay: string;
  /** Today. Savings are what the reader has now, so once the last day has passed the projection starts today. */
  today?: string;
  lumpSumsPence: number;
  savingsPence: number;
  partnerSavingsPence: number;
  couple: boolean;
  monthlyIncomePence: number;
  outgoings: Outgoing[];
  jsa: 'yes' | 'no' | 'unsure';
  age?: number;
  /** Universal Credit a calculator says you would get with savings under the lower limit and no JSA. Monthly. */
  ucMonthlyPence: number;
  /** The reader already gets the benefits they entered, so there is no wait for the first payment. */
  benefitsInPayment?: boolean;
  housing: 'rent' | 'own' | 'other';
  job?: { startDate: string; monthlyPence: number };
};

export type MonthRow = {
  from: string;
  to: string;
  open: number;
  moneyIn: number;
  moneyOut: number;
  close: number;
  /** The New Style JSA and Universal Credit included in moneyIn. */
  jsa: number;
  uc: number;
  ucBand: 'ignored' | 'reduced' | 'over_limit';
};

export type RunwayEvent = { date: string; id: string; label: string; facts: string[] };

export type RunwayResult = {
  /** The first day counted. */
  start: string;
  months: MonthRow[];
  /** Date the balance falls below zero, or null if it lasts the whole projection. */
  runsOut: string | null;
  /** Full months covered, plus the share of the last month the money covers. MAX_MONTHS if it never runs out. */
  monthsLasting: number;
  events: RunwayEvent[];
  ucNote: 'likely' | 'reduced' | 'not_while_over_limit';
  jsaWeeklyPence: number;
};

export const MAX_MONTHS = 36;

export type Scenario = 'as_entered' | 'essentials' | 'with_job';

const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

export function runway(input: RunwayInput, L: FactLookup, scenario: Scenario = 'as_entered'): RunwayResult {
  const dayAfter = addDays(input.lastDay, 1);
  const start = input.today ? later(input.today, dayAfter) : dayAfter;
  const outgoings = input.outgoings.filter((o) => scenario !== 'essentials' || o.essential);
  const monthlyOut = outgoings.reduce((s, o) => s + o.pence, 0);
  const job = scenario === 'with_job' ? input.job : undefined;

  // New Style JSA: a weekly rate by age, paid for a set number of days once it starts.
  // It stops when a new job starts, because it is not usually paid to people working most of the week.
  let jsaWeekly = 0;
  if (input.jsa === 'yes') {
    const threshold = maybe(L, 'jsa.age_threshold');
    const young = input.age !== undefined && threshold !== undefined && input.age < threshold;
    const rate = maybe(L, young ? 'jsa.weekly_rate_under_25' : 'jsa.weekly_rate_25_plus');
    jsaWeekly = rate ? Math.round(rate * 100) : 0;
  }
  const jsaStart = addDays(input.benefitsInPayment ? dayAfter : start, maybe(L, 'jsa.start_wait_days') ?? 0);
  const jsaFullEnd = addDays(jsaStart, maybe(L, 'jsa.max_days') ?? 0);
  const jsaEnd = job ? earlier(job.startDate, jsaFullEnd) : jsaFullEnd;

  const lower = Math.round((maybe(L, 'uc.savings_lower') ?? 0) * 100);
  const upper = Math.round((maybe(L, 'uc.savings_upper') ?? 0) * 100);
  const ucWaitDays = input.benefitsInPayment ? 0 : (maybe(L, 'uc.first_payment_weeks') ?? 0) * 7;
  const taper = (maybe(L, 'uc.taper_percent') ?? 0) / 100;
  const smiWait = maybe(L, 'smi.wait_months');

  const months: MonthRow[] = [];
  const events: RunwayEvent[] = [];
  let balance = input.lumpSumsPence + input.savingsPence;
  let runsOut: string | null = null;
  let monthsLasting = MAX_MONTHS;
  let ucClaim: string | null = null;
  // The month Universal Credit last started being payable without a gap, and the date that run reaches the wait for a mortgage loan.
  let ucRunFrom: number | null = null;
  let smiDate: string | null = null;
  let belowUpper = false;
  let belowLower = false;
  let last: { jsa: number; job: number } | null = null;

  for (let i = 0; i < MAX_MONTHS; i++) {
    const from = addMonths(start, i);
    const next = addMonths(start, i + 1);
    const to = addDays(next, -1);
    const days = diffDays(from, next);
    const open = balance;

    const testSavings = Math.max(0, open) + (input.couple ? input.partnerSavingsPence : 0);
    const band = ucSavings(testSavings, L);
    if (!belowUpper && testSavings <= upper) {
      belowUpper = true;
      if (i > 0) events.push({ date: from, id: 'below-upper', label: `Savings for the Universal Credit test fall to ${money(upper / 100)} or below, so they no longer stop a claim`, facts: ['uc.savings_upper'] });
    }
    if (!belowLower && testSavings <= lower) {
      belowLower = true;
      if (i > 0) events.push({ date: from, id: 'below-lower', label: `Savings for the Universal Credit test fall to ${money(lower / 100)} or below, so they no longer reduce it`, facts: ['uc.savings_lower'] });
    }

    const jsaDays = Math.max(0, diffDays(later(from, jsaStart), earlier(next, jsaEnd)));
    const jsa = Math.round((jsaWeekly / 7) * jsaDays);
    const jobDays = job ? Math.max(0, diffDays(later(from, job.startDate), next)) : 0;
    const pay = job ? Math.round((job.monthlyPence * jobDays) / days) : 0;

    // Universal Credit is paid after the month it is for, so it is worked out on last month's JSA and pay.
    let uc = 0;
    let award = 0;
    if (input.ucMonthlyPence > 0 && band.band !== 'over_limit') {
      const basis = last ?? { jsa, job: pay };
      award = Math.max(0, input.ucMonthlyPence - band.reductionPence - basis.jsa - Math.round(basis.job * taper));
      // The claim is dated from the first month with an amount to pay. While savings, New Style JSA or pay
      // leave nothing, there is no payment date to show.
      if (award > 0) ucClaim ??= from;
      if (ucClaim && addDays(ucClaim, ucWaitDays) <= to) uc = award;
    }
    // Support for Mortgage Interest needs Universal Credit for a set number of months in a row.
    if (award > 0) ucRunFrom ??= i; else ucRunFrom = null;
    if (smiDate === null && ucRunFrom !== null && smiWait !== undefined && i - ucRunFrom + 1 >= smiWait) smiDate = next;
    last = { jsa, job: pay };

    const moneyIn = input.monthlyIncomePence + jsa + uc + pay;
    const close = open + moneyIn - monthlyOut;
    if (runsOut === null && close < 0) {
      monthsLasting = i + open / (monthlyOut - moneyIn);
      const dailyNet = (monthlyOut - moneyIn) / days;
      const dayIndex = dailyNet > 0 ? Math.floor(open / dailyNet) : days - 1;
      runsOut = addDays(from, Math.max(0, Math.min(days - 1, dayIndex)));
    }
    months.push({ from, to, open, moneyIn, moneyOut: monthlyOut, close, jsa, uc, ucBand: band.band });
    balance = close;
    if (runsOut && i >= 2 && close < 0 && months[months.length - 3].close < 0) break;
  }

  if (jsaWeekly > 0 && jsaEnd > start) events.push({ date: jsaEnd, id: 'jsa-ends', label: 'New Style JSA ends', facts: ['jsa.max_days'] });
  if (ucClaim && !input.benefitsInPayment) {
    events.push({ date: addDays(ucClaim, ucWaitDays), id: 'uc-first', label: `First Universal Credit payment, if you claim on ${longDate(ucClaim)}`, facts: ['uc.first_payment_weeks'] });
  }
  if (input.housing === 'own' && smiDate) {
    events.push({ date: smiDate, id: 'smi', label: 'Support for Mortgage Interest can start, as a loan', facts: ['smi.wait_months'] });
  }
  if (job) events.push({ date: job.startDate, id: 'job', label: 'New job starts', facts: [] });
  events.sort((a, b) => a.date.localeCompare(b.date));

  const startSavings = input.lumpSumsPence + input.savingsPence + (input.couple ? input.partnerSavingsPence : 0);
  const ucNote = startSavings > upper ? 'not_while_over_limit' : startSavings > lower ? 'reduced' : 'likely';

  return { start, months, runsOut, monthsLasting, events, ucNote, jsaWeeklyPence: jsaWeekly };
}

/** The headline figure, to the nearest month. An exact half rounds down, so it does not overstate. */
export function runwayHeadline(r: Pick<RunwayResult, 'runsOut' | 'monthsLasting'>): string {
  if (!r.runsOut) return `At least ${MAX_MONTHS / 12} years`;
  if (r.monthsLasting < 1) return 'Under 1 month';
  const m = Math.ceil(r.monthsLasting - 0.5);
  return `About ${m} ${m === 1 ? 'month' : 'months'}`;
}
