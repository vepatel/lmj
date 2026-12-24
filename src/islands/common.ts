// Shared browser helpers for the calculators. Every storage call is wrapped in try/catch.
import { makeLookup, pickFact, formatFact, longDate, money, type Fact, type FactLookup } from '../lib/facts-core.ts';

type Src = { publisher: string; title: string; url: string; last_checked: string | null };

export function loadFacts(): { facts: Fact[]; sources: Record<string, Src>; L: FactLookup } {
  const el = document.getElementById('lmj-facts');
  const data = el ? JSON.parse(el.textContent || '{}') : { facts: [], sources: {} };
  return { facts: data.facts, sources: data.sources, L: makeLookup(data.facts) };
}

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** "£1,234.56" or "1234" to whole pence. Empty gives 0. Text that is not an amount gives null. */
export function readPence(v: string): number | null {
  const s = v.replace(/[£,\s]/g, '');
  if (!s) return 0;
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(Number(s) * 100) : null;
}

export const toPence = (v: string): number => readPence(v) ?? 0;

/** A field's id and what to change in it. */
export type Problem = [id: string, text: string];

/** Answers the browser or the tool cannot read, so they are never treated as empty without saying so. */
export function unreadable(form: HTMLFormElement): Problem[] {
  const out: Problem[] = [];
  for (const el of form.querySelectorAll<HTMLInputElement>('input[type=date], input[type=number], .money input')) {
    if (el.closest('[hidden]')) continue;
    if (el.type === 'date') {
      if (el.validity.badInput) out.push([el.id, 'Enter the full date: day, month and year.']);
      else if (el.value && !/^(19|20)/.test(el.value)) out.push([el.id, 'Check the year. It needs 4 digits.']);
    } else if (el.type === 'number') {
      if (!el.validity.valid) out.push([el.id, `Enter a whole number from ${el.min} to ${el.max}.`]);
    } else if (readPence(el.value) === null) {
      out.push([el.id, 'Enter an amount in pounds, using numbers only.']);
    }
  }
  return out;
}

/** Shows each problem above its field and moves to the first one. With no problems, clears old ones. */
export function showProblems(form: HTMLFormElement, problems: Problem[]): boolean {
  for (const p of form.querySelectorAll('.ferr')) p.remove();
  for (const el of form.querySelectorAll('[aria-invalid]')) {
    el.removeAttribute('aria-invalid');
    const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== el.id + '-err');
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  }
  // One message for each field, in the order the fields appear.
  const texts = new Map<string, string>();
  for (const [id, text] of problems) if (!texts.has(id)) texts.set(id, text);
  const bad = [...form.querySelectorAll<HTMLElement>('input, select')].filter((el) => texts.has(el.id));
  for (const el of bad) {
    const p = document.createElement('p');
    p.className = 'ferr';
    p.id = el.id + '-err';
    p.textContent = texts.get(el.id)!;
    (el.closest('.money') ?? el).before(p);
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', [el.getAttribute('aria-describedby'), p.id].filter(Boolean).join(' '));
  }
  if (bad[0]) {
    (bad[0].closest('.field') ?? bad[0]).scrollIntoView({ block: 'center' });
    bad[0].focus({ preventScroll: true });
  }
  return bad.length > 0;
}

/** Moves to a result, so it is on screen and a screen reader starts from it. */
export function showResult(out: HTMLElement): void {
  out.focus({ preventScroll: true });
  out.scrollIntoView({ block: 'start' });
}

export function gbp(pence: number): string {
  return (pence < 0 ? 'minus ' : '') + money(Math.abs(pence) / 100);
}

export { longDate, formatFact, pickFact };

/** A short "source" note for a fact, linking to where it was checked. */
export function factNote(facts: Fact[], sources: Record<string, Src>, key: string, onDate?: string): string {
  const f = pickFact(facts, key, onDate);
  if (!f) return '';
  const s = sources[f.source];
  if (!s) return '';
  const checked = s.last_checked ? `, checked ${longDate(s.last_checked)}` : ', not yet checked';
  return ` <span class="hint inl">(<a href="${esc(s.url)}">${esc(s.publisher)}</a>${checked})</span>`;
}

export const store = {
  get<T>(key: string): T | null {
    try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
  set(key: string, value: unknown): void {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the tool still works */ }
  },
  remove(key: string): void {
    try { localStorage.removeItem(key); } catch { /* nothing to clear */ }
  },
};

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
