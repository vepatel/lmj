// Universal Credit savings rule. Every figure comes from the facts lookup.
// Money is in whole pence.
import type { FactLookup } from '../facts-core.ts';

export type UcSavingsResult =
  | { band: 'ignored'; reductionPence: 0 }
  | { band: 'reduced'; reductionPence: number; steps: number }
  | { band: 'over_limit'; reductionPence: 0 };

export function ucSavings(savingsPence: number, L: FactLookup): UcSavingsResult {
  const lower = Math.round(L('uc.savings_lower') * 100);
  const upper = Math.round(L('uc.savings_upper') * 100);
  const step = Math.round(L('uc.tariff_step') * 100);
  const perStep = Math.round(L('uc.tariff_amount') * 100);

  if (savingsPence > upper) return { band: 'over_limit', reductionPence: 0 };
  if (savingsPence <= lower) return { band: 'ignored', reductionPence: 0 };
  // "for every £250 (or part of £250)" above the lower limit
  const steps = Math.ceil((savingsPence - lower) / step);
  return { band: 'reduced', reductionPence: steps * perStep, steps };
}
