// Runway projection. Pure: no DOM, no storage. Money in whole pence, dates as ISO strings.
// Every rule figure comes from the facts lookup.
import type { FactLookup } from '../facts-core.ts';
import { maybe } from '../facts-core.ts';
import { addDays, addMonths, diffDays } from './dates.ts';
import { ucSavings } from './uc-savings.ts';

export type Outgoing = { id: string; label: string; pence: number; essential: boolean };

export type RunwayInput = {
  /** Last day paid by the employer. The projection starts the next day. */
  lastDay: string;
  lumpSumsPence: number;
  savingsPence: number;
  partnerSavingsPence: number;
  couple: boolean;
  monthlyIncomePence: number;
  outgoings: Outgoing[];
  jsa: 'yes' | 'no' | 'unsure';
  age?: number;
  /** Universal Credit a calculator says you would get with savings under the lower limit. Monthly. */
  ucMonthlyPence: number;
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
  ucBand: 'ignored' | 'reduced' | 'over_limit';
};

export type RunwayEvent = { date: string; id: string; label: string; facts: string[] };

export type RunwayResult = {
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

export function runway(input: RunwayInput, L: FactLookup, scenario: Scenario = 'as_entered'): RunwayResult {
  const start = addDays(input.lastDay, 1);
  const outgoings = input.outgoings.filter((o) => scenario !== 'essentials' || o.essential);
  const monthlyOut = outgoings.reduce((s, o) => s + o.pence, 0);
  const job = scenario === 'with_job' ? input.job : undefined;

  // New Style JSA: a weekly rate by age, paid for a set number of days from the claim.
  let jsaWeekly = 0;
  const jsaDays = maybe(L, 'jsa.max_days') ?? 0;
  if (input.jsa === 'yes') {
    const threshold = maybe(L, 'jsa.age_threshold');
    const young = input.age !== undefined && threshold !== undefined && input.age < threshold;
    const rate = maybe(L, young ? 'jsa.weekly_rate_under_25' : 'jsa.weekly_rate_25_plus');
    jsaWeekly = rate ? Math.round(rate * 100) : 0;
  }
  const jsaEnd = addDays(start, jsaDays);

  const lower = Math.round((maybe(L, 'uc.savings_lower') ?? 0) * 100);
  const upper = Math.round((maybe(L, 'uc.savings_upper') ?? 0) * 100);
  const smiWait = maybe(L, 'smi.wait_months');

  const months: MonthRow[] = [];
  const events: RunwayEvent[] = [];
  let balance = input.lumpSumsPence + input.savingsPence;
  let runsOut: string | null = null;
  let monthsLasting = MAX_MONTHS;
  let ucStart: string | null = null;
  let below16 = false;
  let below6 = false;

  for (let i = 0; i < MAX_MONTHS; i++) {
    const from = addMonths(start, i);
    const to = addDays(addMonths(start, i + 1), -1);
    const days = diffDays(from, to) + 1;
    const open = balance;

    const testSavings = Math.max(0, open) + (input.couple ? input.partnerSavingsPence : 0);
    const uc = ucSavings(testSavings, L);
    if (!below16 && testSavings <= upper) {
      below16 = true;
      if (i > 0) events.push({ date: from, id: 'below-upper', label: 'Savings for the Universal Credit test fall to the upper limit or below', facts: ['uc.savings_upper'] });
    }
    if (!below6 && testSavings <= lower) {
      below6 = true;
      if (i > 0) events.push({ date: from, id: 'below-lower', label: 'Savings for the Universal Credit test fall to the lower limit or below', facts: ['uc.savings_lower'] });
    }

    let moneyIn = input.monthlyIncomePence;
    if (jsaWeekly > 0) {
      const overlap = Math.max(0, Math.min(diffDays(from, jsaEnd), days));
      moneyIn += Math.round((jsaWeekly / 7) * overlap);
    }
    if (input.ucMonthlyPence > 0 && uc.band !== 'over_limit') {
      if (!ucStart) ucStart = from;
      moneyIn += Math.max(0, input.ucMonthlyPence - uc.reductionPence);
    }
    if (job && job.startDate <= to) {
      const paidDays = job.startDate > from ? diffDays(job.startDate, to) + 1 : days;
      moneyIn += Math.round((job.monthlyPence * paidDays) / days);
    }

    const close = open + moneyIn - monthlyOut;
    if (runsOut === null && close < 0) {
      monthsLasting = i + open / (monthlyOut - moneyIn);
      const dailyNet = (monthlyOut - moneyIn) / days;
      const dayIndex = dailyNet > 0 ? Math.floor(open / dailyNet) : days - 1;
      runsOut = addDays(from, Math.max(0, Math.min(days - 1, dayIndex)));
    }
    months.push({ from, to, open, moneyIn, moneyOut: monthlyOut, close, ucBand: uc.band });
    balance = close;
    if (runsOut && i >= 2 && close < 0 && months.length >= 3 && months[months.length - 3].close < 0) break;
  }

  if (jsaWeekly > 0) events.push({ date: jsaEnd, id: 'jsa-ends', label: 'New Style JSA ends', facts: ['jsa.max_days'] });
  if (input.housing === 'own' && ucStart && smiWait !== undefined) {
    events.push({ date: addMonths(ucStart, smiWait), id: 'smi', label: 'Support for Mortgage Interest can start, as a loan', facts: ['smi.wait_months'] });
  }
  if (job) events.push({ date: job.startDate, id: 'job', label: 'New job starts', facts: [] });
  events.sort((a, b) => a.date.localeCompare(b.date));

  const startSavings = input.lumpSumsPence + input.savingsPence + (input.couple ? input.partnerSavingsPence : 0);
  const ucNote = startSavings > upper ? 'not_while_over_limit' : startSavings > lower ? 'reduced' : 'likely';

  return { months, runsOut, monthsLasting, events, ucNote, jsaWeeklyPence: jsaWeekly };
}

/** The headline figure, to the nearest month. An exact half rounds down, so it does not overstate. */
export function runwayHeadline(r: Pick<RunwayResult, 'runsOut' | 'monthsLasting'>): string {
  if (!r.runsOut) return `More than ${MAX_MONTHS / 12} years`;
  if (r.monthsLasting < 1) return 'Under 1 month';
  const m = Math.ceil(r.monthsLasting - 0.5);
  return `About ${m} ${m === 1 ? 'month' : 'months'}`;
}
