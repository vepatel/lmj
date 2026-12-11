// Statutory redundancy pay. Every figure comes from the facts lookup.
// Each full year of service, counted back from the leaving date, is paid at the
// multiplier for the employee's age throughout that year.
import type { FactLookup } from '../facts-core.ts';
import { addYears, fullYears } from './dates.ts';

export type RedundancyInput = {
  dateOfBirth: string;
  startDate: string;
  leaveDate: string;
  weeklyPayPence: number;
};

export type RedundancyLine = { yearFrom: string; yearTo: string; ageAtStart: number; multiplier: number };

export type RedundancyResult =
  | { eligible: false; reason: 'service'; years: number; requiredYears: number }
  | {
      eligible: true;
      years: number;
      countedYears: number;
      weeklyPayPence: number;
      cappedWeeklyPence: number;
      capPence: number;
      lines: RedundancyLine[];
      weeks: number;
      totalPence: number;
    };

export function redundancyPay(input: RedundancyInput, L: FactLookup): RedundancyResult {
  const { dateOfBirth, startDate, leaveDate, weeklyPayPence } = input;
  const required = L('redundancy.qualifying_service_years');
  const years = fullYears(startDate, leaveDate);
  if (years < required) return { eligible: false, reason: 'service', years, requiredYears: required };

  const maxYears = L('redundancy.max_years_counted');
  const lowerAge = L('redundancy.age_band_lower');
  const upperAge = L('redundancy.age_band_upper');
  const mLow = L('redundancy.multiplier_lower');
  const mMid = L('redundancy.multiplier_middle');
  const mHigh = L('redundancy.multiplier_upper');
  const capPence = Math.round(L('redundancy.weekly_pay_cap', leaveDate) * 100);

  const counted = Math.min(years, maxYears);
  const lines: RedundancyLine[] = [];
  for (let i = 0; i < counted; i++) {
    const yearTo = addYears(leaveDate, -i);
    const yearFrom = addYears(leaveDate, -(i + 1));
    const ageAtStart = fullYears(dateOfBirth, yearFrom);
    const multiplier = ageAtStart >= upperAge ? mHigh : ageAtStart >= lowerAge ? mMid : mLow;
    lines.push({ yearFrom, yearTo, ageAtStart, multiplier });
  }
  const weeks = lines.reduce((s, l) => s + l.multiplier, 0);
  const cappedWeeklyPence = Math.min(weeklyPayPence, capPence);
  return {
    eligible: true,
    years,
    countedYears: counted,
    weeklyPayPence,
    cappedWeeklyPence,
    capPence,
    lines,
    weeks,
    totalPence: Math.round(weeks * cappedWeeklyPence),
  };
}
