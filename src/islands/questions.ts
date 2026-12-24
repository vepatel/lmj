// Opening questions on the home page. Optional. Answers only change what this page shows.
// They are saved on this device only if the reader ticks "save", with a clear button.
import { $, esc, store } from './common.ts';

const KEY = 'lmj-answers';
const form = $<HTMLFormElement>('oq-form');
const out = $('oq-out');
const save = $<HTMLInputElement>('oq-save');
const clear = $<HTMLButtonElement>('oq-clear');
const published = new Set<string>(JSON.parse(form.dataset.pages || '[]'));

type Answers = Record<string, string>;
const NAMES = ['nation', 'stage', 'contract', 'employer', 'parent', 'union', 'visa'];

function read(): Answers {
  const a: Answers = {};
  for (const n of NAMES) {
    const v = form.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value;
    if (v) a[n] = v;
  }
  return a;
}

function link(href: string, text: string, part = ''): string {
  return published.has(href) ? `<a href="${href}${part}">${esc(text)}</a>` : '';
}

function notes(a: Answers): string[] {
  const n: string[] = [];
  if (a.union === 'member') n.push(`Talk to your union rep before any meeting and before you sign anything. ${link('/unions/', 'Unions and reps')}`);
  if (a.nation === 'northern-ireland') n.push(`This site covers England, Wales and Scotland. The figures and deadlines here may not apply to you. ${link('/northern-ireland/', 'Where to go in Northern Ireland')}`);
  if (a.nation === 'scotland') n.push(`Breathing Space debt protection does not cover Scotland. Scotland has its own moratorium. ${link('/money/debt/', 'Debt')}`);
  if (a.stage === 'at-risk') n.push(`You are still employed, so ask how people are being chosen and about other jobs. ${link('/rights/redundancy-process/', 'The redundancy process')}`);
  if (a.stage === 'notice') n.push(`Check your notice period, your last day and your holiday pay. ${link('/money/notice-and-holiday-pay/', 'Notice and holiday pay')}`);
  if (a.stage === 'left') n.push(`The time limit for most claims runs from your last day. ${link('/key-dates/', 'Work out your key dates')}`);
  if (a.stage === 'bust') n.push(`If your employer is insolvent, you can apply to the government for redundancy pay, unpaid wages, holiday pay and notice pay. ${link('/money/redundancy-pay/', 'What you can claim and by when', '#employer-insolvent')}`);
  if (a.contract && a.contract !== 'employee') n.push(`Statutory redundancy pay is for employees. Acas can tell you which rights you have. ${link('/money/redundancy-pay/', 'Redundancy pay')}`);
  if (a.employer === 'public') n.push(`Ask your pension scheme what happens when you leave. ${link('/money/pensions/', 'Pensions')}`);
  if (a.parent === 'yes') n.push(`You may have priority for other jobs during a protected period. ${link('/parents/', 'Pregnant or a new parent')}`);
  if (a.union === 'recognised') n.push(`There is a recognised union where you work. A union may not help with a problem that started before you joined. ${link('/unions/', 'Unions and reps')}`);
  if (a.visa === 'yes') n.push('To work for a different employer on a Skilled Worker visa, you must apply to update your visa first. <a href="https://www.gov.uk/skilled-worker-visa/update-your-visa-if-you-change-job-or-employer">GOV.UK explains how</a>. This site does not cover what happens to a visa when a job ends. <a href="https://www.gov.uk/find-an-immigration-adviser">Find an immigration adviser on GOV.UK</a>');
  return n;
}

function show(a: Answers) {
  const list = notes(a);
  out.innerHTML = list.length
    ? `<h2>What applies to you</h2><ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul>`
    : '<p>Nothing extra applies from your answers. The list below covers the first steps.</p>';
}

const saved = store.get<Answers>(KEY);
if (saved) {
  // Match saved answers against the radio buttons directly, so stored text never becomes a selector.
  for (const el of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) {
    el.checked = saved[el.name] === el.value;
  }
  save.checked = true;
  clear.hidden = false;
  show(saved);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const a = read();
  if (save.checked) { store.set(KEY, a); clear.hidden = false; }
  show(a);
});
save.addEventListener('change', () => {
  if (save.checked) { store.set(KEY, read()); clear.hidden = false; }
  else { store.remove(KEY); clear.hidden = true; }
});
clear.addEventListener('click', () => {
  store.remove(KEY);
  form.reset();
  clear.hidden = true;
  out.innerHTML = '';
});
