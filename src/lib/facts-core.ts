// Browser-safe helpers for facts. No Node imports here: the calculators use this file too.

export type Nation = 'england' | 'wales' | 'scotland';

export type Fact = {
  key: string;
  value: number | string | boolean | null;
  unit: string;
  display?: string;
  nations: Nation[];
  effective_from: string | null;
  effective_to: string | null;
  source: string;
  status: 'verified' | 'to_verify' | 'disputed';
  last_checked: string | null;
  review_by: string | null;
  notes?: string;
};

export type Source = {
  id: string;
  publisher: string;
  title: string;
  url: string;
  tier: 1 | 2 | 3;
  licence: string | null;
  page_updated: string | null;
  last_checked: string | null;
  status: 'verified' | 'to_verify';
  /** manual: the site blocks automated checks, so it is checked by hand each month. */
  watch?: 'manual';
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** ISO date (YYYY-MM-DD) to "1 January 2027". */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!d) return `${MONTHS[m - 1]} ${y}`;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function money(n: number): string {
  const pence = Math.round(n * 100) % 100 !== 0;
  return '£' + n.toLocaleString('en-GB', {
    minimumFractionDigits: pence ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;
}

/** Formats a fact's value for prose. `bare` drops the unit word ("12" instead of "12 weeks"). */
export function formatFact(f: Fact, bare = false): string {
  if (f.display && !bare) return f.display;
  const v = f.value;
  switch (f.unit) {
    case 'GBP':
    case 'GBP_per_week':
    case 'GBP_per_month':
      return money(Number(v));
    case 'days': return bare ? String(v) : plural(Number(v), 'day');
    case 'weeks': return bare ? String(v) : plural(Number(v), 'week');
    case 'months': return bare ? String(v) : plural(Number(v), 'month');
    case 'years': return bare ? String(v) : plural(Number(v), 'year');
    case 'percent': return `${v}%`;
    case 'date':
    case 'month':
      return longDate(String(v));
    default:
      return String(v);
  }
}

/** Picks the entry of `key` in force on `onDate` (ISO). Without a date, picks the current entry. */
export function pickFact(facts: Fact[], key: string, onDate?: string): Fact | undefined {
  const all = facts.filter((f) => f.key === key);
  if (all.length === 0) return undefined;
  if (!onDate) {
    const current = all.filter((f) => f.effective_to === null);
    return current.sort((a, b) => (b.effective_from ?? '').localeCompare(a.effective_from ?? ''))[0] ?? all[0];
  }
  return all.find(
    (f) => (f.effective_from === null || f.effective_from <= onDate) &&
           (f.effective_to === null || f.effective_to >= onDate),
  );
}

/** A lookup that returns a fact's number, or throws if the fact is missing. Used by the rules. */
export type FactLookup = (key: string, onDate?: string) => number;

export function makeLookup(facts: Fact[]): FactLookup {
  return (key, onDate) => {
    const f = pickFact(facts, key, onDate);
    if (!f || typeof f.value !== 'number') throw new Error(`No number for fact ${key}${onDate ? ' on ' + onDate : ''}`);
    return f.value;
  };
}

/** Same as makeLookup but returns undefined instead of throwing. */
export function maybe(lookup: FactLookup, key: string, onDate?: string): number | undefined {
  try { return lookup(key, onDate); } catch { return undefined; }
}
