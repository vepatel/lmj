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

/** "£1,234.56" or "1234" to whole pence. Empty or invalid gives 0. */
export function toPence(v: string): number {
  const n = Number(String(v).replace(/[£,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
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
