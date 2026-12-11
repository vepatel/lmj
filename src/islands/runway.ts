import { runway, MAX_MONTHS, type Outgoing, type RunwayInput, type RunwayResult, type Scenario } from '../lib/rules/runway.ts';
import { ucSavings } from '../lib/rules/uc-savings.ts';
import { isIso } from '../lib/rules/dates.ts';
import { $, esc, factNote, gbp, loadFacts, longDate, store, toPence } from './common.ts';
import { maybe } from '../lib/facts-core.ts';

const { facts, sources, L } = loadFacts();
const KEY = 'lmj-runway';
const form = $<HTMLFormElement>('rw-form');
const out = $('rw-out');
const err = $('rw-err');
const save = $<HTMLInputElement>('rw-save');
const clear = $<HTMLButtonElement>('rw-clear');
const fields = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].filter((f) => f.id && f.id !== 'rw-save');

function snapshot(): Record<string, string | boolean> {
  const s: Record<string, string | boolean> = {};
  for (const f of fields) {
    if (f instanceof HTMLInputElement && (f.type === 'checkbox' || f.type === 'radio')) s[f.id] = f.checked;
    else s[f.id] = f.value;
  }
  return s;
}

function restore(s: Record<string, string | boolean>) {
  for (const f of fields) {
    if (!(f.id in s)) continue;
    if (f instanceof HTMLInputElement && (f.type === 'checkbox' || f.type === 'radio')) f.checked = Boolean(s[f.id]);
    else f.value = String(s[f.id]);
  }
}

const val = (id: string) => ($<HTMLInputElement>(id)?.value ?? '').trim();
const pence = (id: string) => toPence(val(id));
const checked = (id: string) => Boolean($<HTMLInputElement>(id)?.checked);
const radio = (name: string) => (form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '');

function readInput(): RunwayInput | string {
  const lastDay = val('rw-last');
  if (!isIso(lastDay)) return 'Enter the last day your employer pays you.';
  const outgoings: Outgoing[] = [...form.querySelectorAll<HTMLElement>('[data-out]')].map((row) => {
    const id = row.dataset.out!;
    return { id, label: row.dataset.label!, pence: pence('rw-o-' + id), essential: checked('rw-e-' + id) };
  });
  if (!outgoings.some((o) => o.pence > 0)) return 'Enter at least one monthly outgoing, such as rent or food.';
  const jobStart = val('rw-job-start');
  const age = Number(val('rw-age'));
  return {
    lastDay,
    lumpSumsPence: ['rw-statutory', 'rw-extra', 'rw-pilon', 'rw-holiday', 'rw-final'].reduce((s, id) => s + pence(id), 0),
    savingsPence: pence('rw-savings') + pence('rw-savings-other'),
    partnerSavingsPence: pence('rw-partner-savings'),
    couple: checked('rw-couple'),
    monthlyIncomePence: pence('rw-partner-pay') + pence('rw-other-income'),
    outgoings,
    jsa: (radio('jsa') || 'unsure') as RunwayInput['jsa'],
    age: Number.isFinite(age) && age > 0 ? age : undefined,
    ucMonthlyPence: pence('rw-uc'),
    housing: (radio('housing') || 'other') as RunwayInput['housing'],
    job: isIso(jobStart) && pence('rw-job-pay') > 0 ? { startDate: jobStart, monthlyPence: pence('rw-job-pay') } : undefined,
  };
}

function headline(r: RunwayResult): string {
  if (!r.runsOut) return `More than ${MAX_MONTHS / 12} years`;
  const m = Math.floor(r.monthsLasting);
  if (m < 1) return 'Under 1 month';
  return `About ${m} ${m === 1 ? 'month' : 'months'}`;
}

function sentence(r: RunwayResult): string {
  if (!r.runsOut) return `If nothing changes, the money lasts beyond the ${MAX_MONTHS} months this tool projects.`;
  return `If nothing changes, the money lasts until ${longDate(r.runsOut)}.`;
}

let lastResult: { input: RunwayInput; main: RunwayResult } | null = null;

function render(input: RunwayInput) {
  const scenarios: { id: Scenario; label: string }[] = [{ id: 'as_entered', label: 'As entered' }];
  if (input.outgoings.some((o) => !o.essential && o.pence > 0)) scenarios.push({ id: 'essentials', label: 'Essentials only' });
  if (input.job) scenarios.push({ id: 'with_job', label: 'With the new job' });
  const results = scenarios.map((s) => ({ ...s, r: runway(input, L, s.id) }));
  const main = results[0].r;
  lastResult = { input, main };

  const totalOut = input.outgoings.reduce((s, o) => s + o.pence, 0);
  const start = input.lumpSumsPence + input.savingsPence;
  const maxClose = Math.max(1, ...main.months.map((m) => m.open));

  const testSavings = start + (input.couple ? input.partnerSavingsPence : 0);
  const uc = ucSavings(testSavings, L);
  const upper = maybe(L, 'uc.savings_upper');
  const ucLine = main.ucNote === 'not_while_over_limit'
    ? `<strong>Universal Credit: not while your savings are over ${gbp((upper ?? 0) * 100)}.</strong>${factNote(facts, sources, 'uc.savings_upper')} Your lump sums count towards this test in this tool.`
    : main.ucNote === 'reduced'
      ? `<strong>Universal Credit: your savings would reduce it by ${gbp(uc.reductionPence)} a month at first.</strong>${factNote(facts, sources, 'uc.tariff_amount')} Other conditions also apply.`
      : `<strong>Universal Credit: your savings do not stop a claim.</strong>${factNote(facts, sources, 'uc.savings_lower')} Other conditions also apply.`;
  const jsaLine = input.jsa === 'yes'
    ? `New Style JSA of ${gbp(main.jsaWeeklyPence)} a week is included for up to ${maybe(L, 'jsa.max_days') ?? ''} days.${factNote(facts, sources, 'jsa.max_days')}`
    : `New Style JSA is not included. <a href="https://www.gov.uk/jobseekers-allowance">GOV.UK explains who can get it</a>.`;

  const rows = main.months.map((m) => `<tr>
      <td>${esc(longDate(m.from).replace(/^\d+ /, ''))}</td>
      <td>${gbp(m.open)}</td><td>${gbp(m.moneyIn)}</td><td>${gbp(m.moneyOut)}</td>
      <td>${gbp(m.close)}<div class="bar" data-w="${Math.max(0, Math.min(1, m.close / maxClose)).toFixed(3)}"></div></td>
    </tr>`).join('');

  const events = main.events.map((e) => `<li><strong class="num">${esc(longDate(e.date))}</strong>: ${esc(e.label)}.${e.facts[0] ? factNote(facts, sources, e.facts[0]) : ''}</li>`).join('');

  const compare = results.length > 1 ? `<h3>Side by side</h3><div class="scroll"><table><thead><tr><th scope="col">Scenario</th><th scope="col">Money lasts</th><th scope="col">Runs out</th></tr></thead><tbody>${
    results.map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(headline(x.r))}</td><td>${x.r.runsOut ? esc(longDate(x.r.runsOut)) : 'Not within ' + MAX_MONTHS + ' months'}</td></tr>`).join('')
  }</tbody></table></div>` : '';

  out.innerHTML = `
    <p class="label">Short answer</p>
    <p class="headline">${esc(headline(main))}</p>
    <p class="lead">${esc(sentence(main))}</p>
    <p class="meta">Based on ${gbp(start)} in lump sums and savings, ${gbp(input.monthlyIncomePence)} a month coming in and ${gbp(totalOut)} a month going out.</p>
    <div class="box">
      <p>${ucLine}</p>
      <p>${jsaLine}</p>
      <p><a href="https://www.gov.uk/benefits-calculators">Independent benefits calculators listed on GOV.UK</a> give an estimate of a Universal Credit award. You can add that amount above.</p>
      <div class="btns"><a class="btn btn2" href="#rw-benefits">Add benefits</a></div>
    </div>
    ${compare}
    ${events ? `<h3>What changes and when</h3><ul>${events}</ul>` : ''}
    <h3>Month by month</h3>
    <div class="scroll"><table>
      <caption class="hint">Amounts for the scenario "as entered".</caption>
      <thead><tr><th scope="col">Month</th><th scope="col">Start</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">End</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <details><summary>Show how this was worked out</summary>
      <p>Month 1 starts the day after your last paid day. Each month starts with what was left, adds money coming in and takes away your outgoings.</p>
      <p>Lump sums are added to your savings. For the Universal Credit savings test, the tool also adds your partner's savings if you claim as a couple.${factNote(facts, sources, 'uc.tariff_step')}</p>
      <p>New Style JSA is paid by the week, so each month gets the days of JSA that fall in it.</p>
      <p>A Universal Credit amount you enter is added from the first month your savings are at or under the upper limit, less the savings reduction for that month.</p>
    </details>
    <div class="btns noprint">
      <a class="btn btn2" href="#rw-form">Change my numbers</a>
      <button class="btn btn2" type="button" id="rw-print">Print</button>
      <button class="btn btn2" type="button" id="rw-csv">Download as CSV</button>
    </div>
    <p class="meta">Nothing you type leaves this device.</p>`;

  // Bar widths through the CSS object model, which the Content-Security-Policy allows.
  for (const bar of out.querySelectorAll<HTMLElement>('.bar')) bar.style.width = `${Number(bar.dataset.w) * 100}%`;
  $('rw-print').addEventListener('click', () => window.print());
  $('rw-csv').addEventListener('click', downloadCsv);
}

function downloadCsv() {
  if (!lastResult) return;
  const p = (n: number) => (n / 100).toFixed(2);
  const lines = [['Month from', 'Month to', 'Start', 'In', 'Out', 'End'].join(',')]
    .concat(lastResult.main.months.map((m) => [m.from, m.to, p(m.open), p(m.moneyIn), p(m.moneyOut), p(m.close)].join(',')));
  const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'runway.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function run() {
  const input = readInput();
  if (typeof input === 'string') { err.textContent = input; return; }
  err.textContent = '';
  if (save.checked) { store.set(KEY, snapshot()); clear.hidden = false; }
  render(input);
  out.focus();
}

// Statutory redundancy pay passed from the redundancy pay calculator in the address fragment.
const m = /statutory=(\d+)/.exec(location.hash);
const saved = store.get<Record<string, string | boolean>>(KEY);
if (saved) { restore(saved); save.checked = true; clear.hidden = false; }
if (m) { $<HTMLInputElement>('rw-statutory').value = (Number(m[1]) / 100).toFixed(2); history.replaceState(null, '', location.pathname); }

form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
save.addEventListener('change', () => {
  if (save.checked) { store.set(KEY, snapshot()); clear.hidden = false; }
  else { store.remove(KEY); clear.hidden = true; }
});
clear.addEventListener('click', () => {
  store.remove(KEY);
  form.reset();
  save.checked = false;
  clear.hidden = true;
  out.innerHTML = '';
});
$('rw-nation').addEventListener('change', () => { $('rw-ni').hidden = val('rw-nation') !== 'northern-ireland'; });
if (saved) run();
