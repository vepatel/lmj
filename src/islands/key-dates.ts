import { keyDates } from '../lib/rules/key-dates.ts';
import { isIso } from '../lib/rules/dates.ts';
import { $, esc, factNote, loadFacts, longDate, showProblems, showResult, store, todayIso, unreadable, type Problem } from './common.ts';

const { facts, sources, L } = loadFacts();
const KEY = 'lmj-key-dates';
const form = $<HTMLFormElement>('kd-form');
const out = $('kd-out');
const save = $<HTMLInputElement>('kd-save');
const clear = $<HTMLButtonElement>('kd-clear');
const ids = ['kd-start', 'kd-notice', 'kd-last'];

const saved = store.get<Record<string, string>>(KEY);
if (saved) {
  for (const id of ids) if (saved[id]) $<HTMLInputElement>(id).value = saved[id];
  // Keeps only the dates the tool uses. An older version also saved a date of birth.
  store.set(KEY, Object.fromEntries(ids.filter((id) => saved[id]).map((id) => [id, saved[id]])));
  save.checked = true;
  clear.hidden = false;
}

/** Dates that are missing or in an order that cannot be right. */
function problemsIn(given: Record<string, string>): Problem[] {
  const start = given['kd-start'], notice = given['kd-notice'], last = given['kd-last'];
  const p = unreadable(form);
  if (!last && !notice) p.push(['kd-last', 'Enter your last day of employment, or the date you were given notice.']);
  if (start && last && start > last) p.push(['kd-start', 'This is after your last day. Check both dates.']);
  if (start && notice && start > notice) p.push(['kd-start', 'This is after the date you were given notice. Check both dates.']);
  if (notice && last && notice > last) p.push(['kd-notice', 'This is after your last day. Check both dates.']);
  return p;
}

const daysAway = (n = 0) => n < 0 ? 'This date has passed.' : n === 0 ? 'This is today.' : n + (n === 1 ? ' day' : ' days') + ' from today.';

/** The focus moves to the answer when the reader asks for it, never when saved dates load with the page. */
function run(asked: boolean) {
  const v: Record<string, string> = {};
  for (const id of ids) v[id] = $<HTMLInputElement>(id).value.trim();
  const given = Object.fromEntries(Object.entries(v).filter(([, x]) => isIso(x)));
  const problems = problemsIn(given);
  if (problems.length) {
    if (asked) showProblems(form, problems);
    out.innerHTML = '';
    return;
  }
  showProblems(form, []);
  if (save.checked) { store.set(KEY, given); clear.hidden = false; }

  const today = todayIso();
  const items = keyDates({
    startDate: given['kd-start'],
    noticeDate: given['kd-notice'],
    lastDay: given['kd-last'],
    today,
  }, L);

  out.innerHTML = !items.length ? '<h2>Your dates</h2><p>Add your start date or your last day to see your dates.</p>' : `<h2>Your dates, soonest first</h2><dl class="kd">${items.map((i) => {
    const when = i.date
      ? `<strong class="num">${esc(longDate(i.date))}</strong>. ${daysAway(i.daysLeft)}<br>`
      : '';
    const note = i.facts.length ? factNote(facts, sources, i.facts[0], i.factDate) : '';
    return `<div><dt>${esc(i.title)}</dt><dd>${when}${esc(i.detail)}${note}${i.link ? ` <a href="${esc(i.link.href)}">${esc(i.link.text)}</a>.` : ''}</dd></div>`;
  }).join('')}</dl>
  <p class="hint">Dates are worked out from what you entered and the rules in force on your dates. If a month has no matching day, the earlier date is shown.</p>`;
  if (asked) showResult(out);
}

form.addEventListener('submit', (e) => { e.preventDefault(); run(true); });
save.addEventListener('change', () => { if (!save.checked) { store.remove(KEY); clear.hidden = true; } });
clear.addEventListener('click', () => {
  store.remove(KEY);
  for (const id of ids) $<HTMLInputElement>(id).value = '';
  save.checked = false;
  clear.hidden = true;
  showProblems(form, []);
  out.innerHTML = '';
});
if (saved) run(false);
