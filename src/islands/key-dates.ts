import { keyDates } from '../lib/rules/key-dates.ts';
import { isIso } from '../lib/rules/dates.ts';
import { $, esc, factNote, loadFacts, longDate, store, todayIso } from './common.ts';

const { facts, sources, L } = loadFacts();
const KEY = 'lmj-key-dates';
const form = $<HTMLFormElement>('kd-form');
const out = $('kd-out');
const err = $('kd-err');
const save = $<HTMLInputElement>('kd-save');
const clear = $<HTMLButtonElement>('kd-clear');
const ids = ['kd-start', 'kd-dob', 'kd-notice', 'kd-last'];

const saved = store.get<Record<string, string>>(KEY);
if (saved) {
  for (const id of ids) if (saved[id]) $<HTMLInputElement>(id).value = saved[id];
  save.checked = true;
  clear.hidden = false;
}

function run() {
  const v: Record<string, string> = {};
  for (const id of ids) v[id] = $<HTMLInputElement>(id).value.trim();
  const given = Object.fromEntries(Object.entries(v).filter(([, x]) => isIso(x)));
  if (!given['kd-last'] && !given['kd-notice']) {
    err.textContent = 'Enter at least your last day of employment or the date you were given notice.';
    out.innerHTML = '';
    return;
  }
  err.textContent = '';
  if (save.checked) { store.set(KEY, given); clear.hidden = false; }

  const today = todayIso();
  const items = keyDates({
    startDate: given['kd-start'],
    dateOfBirth: given['kd-dob'],
    noticeDate: given['kd-notice'],
    lastDay: given['kd-last'],
    today,
  }, L);

  if (!items.length) { out.innerHTML = '<p>Add your start date to see more dates.</p>'; return; }

  out.innerHTML = `<h2>Your dates, soonest first</h2><dl class="kd">${items.map((i) => {
    const when = i.date
      ? `<strong class="num">${esc(longDate(i.date))}</strong>. ${i.daysLeft! >= 0 ? `${i.daysLeft} days from today.` : `This date has passed.`}<br>`
      : '';
    const note = i.facts.length ? factNote(facts, sources, i.facts[0], i.factDate) : '';
    return `<div><dt>${esc(i.title)}</dt><dd>${when}${esc(i.detail)}${note}${i.link ? ` <a href="${esc(i.link.href)}">${esc(i.link.text)}</a>.` : ''}</dd></div>`;
  }).join('')}</dl>
  <p class="hint">Dates are worked out from what you entered and the rules in force on your dates. If a month has no matching day, the earlier date is shown.</p>`;
}

form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
save.addEventListener('change', () => { if (!save.checked) { store.remove(KEY); clear.hidden = true; } });
clear.addEventListener('click', () => {
  store.remove(KEY);
  for (const id of ids) $<HTMLInputElement>(id).value = '';
  save.checked = false;
  clear.hidden = true;
  out.innerHTML = '';
});
if (saved) run();
