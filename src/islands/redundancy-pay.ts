import { redundancyPay } from '../lib/rules/redundancy-pay.ts';
import { isIso } from '../lib/rules/dates.ts';
import { $, esc, factNote, gbp, loadFacts, longDate, pickFact, showProblems, showResult, toPence, unreadable } from './common.ts';

const { facts, sources, L } = loadFacts();
const form = $<HTMLFormElement>('rp-form');
const out = $('rp-out');

form?.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = (id: string) => ($<HTMLInputElement>(id).value || '').trim();
  const dob = v('rp-dob'), start = v('rp-start'), leave = v('rp-leave');
  const pay = toPence(v('rp-pay'));

  const problems = unreadable(form);
  if (!isIso(dob)) problems.push(['rp-dob', 'Enter your date of birth.']);
  if (!isIso(start)) problems.push(['rp-start', 'Enter the date you started.']);
  if (!isIso(leave)) problems.push(['rp-leave', 'Enter your last day of employment.']);
  if (isIso(dob) && isIso(start) && dob >= start) problems.push(['rp-dob', 'This is after the date you started. Check both dates.']);
  if (isIso(start) && isIso(leave) && leave <= start) problems.push(['rp-leave', 'This must be after the date you started. Check both dates.']);
  if (pay === 0) problems.push(['rp-pay', 'Enter your weekly pay before tax, for example 520.']);
  if (showProblems(form, problems)) { out.innerHTML = ''; return; }
  show(dob, start, leave, pay);
  showResult(out);
});

function show(dob: string, start: string, leave: string, pay: number) {
  let r;
  try {
    r = redundancyPay({ dateOfBirth: dob, startDate: start, leaveDate: leave, weeklyPayPence: pay }, L);
  } catch {
    out.innerHTML = `<div class="box"><p>The weekly pay cap for a last day of ${esc(longDate(leave))} is not yet checked on this site. <a href="https://www.gov.uk/calculate-your-redundancy-pay">GOV.UK has its own calculator</a>.</p></div>`;
    return;
  }

  const n = r.withNotice;
  const noticeHtml = n ? `<p>If you were paid instead of working your notice, or got less notice than the law requires, the missing notice counts as service. That makes ${n.years} full years, and ${gbp(n.totalPence)}. <a href="#notice-counts">How missing notice counts</a>.</p>` : '';

  if (!r.eligible) {
    out.innerHTML = `<div class="box"><p class="label">Short answer</p><p class="lead"><strong>${r.withNotice ? 'You may get statutory redundancy pay.' : 'You do not get statutory redundancy pay.'}</strong></p>
      <p>You have ${r.years} full ${r.years === 1 ? 'year' : 'years'} of service. Statutory redundancy pay needs ${r.requiredYears} years.${factNote(facts, sources, 'redundancy.qualifying_service_years')}</p>
      ${noticeHtml}
      <p>Your contract may still give you redundancy pay. Check your contract or staff handbook.</p></div>`;
    return;
  }

  const rows = r.lines
    .map((l) => `<tr><td>${esc(longDate(l.yearFrom))} to ${esc(longDate(l.yearTo))}</td><td>${l.ageAtStart}</td><td>${l.multiplier}</td></tr>`)
    .join('');
  const capped = r.weeklyPayPence > r.cappedWeeklyPence;
  // The cap is set by an order each year. Past its review date the next one is not on this site yet.
  const cap = pickFact(facts, 'redundancy.weekly_pay_cap', leave);
  const nextCapNote = cap && !cap.effective_to && cap.review_by && leave > cap.review_by
    ? ` This site does not have a cap for a last day after ${longDate(cap.review_by)} yet. If the cap changes, so does this amount.` : '';
  out.innerHTML = `<div class="box">
    <p class="label">Short answer</p>
    <p class="headline num">${gbp(r.totalPence)}</p>
    <p>That is ${r.weeks} weeks of pay at ${gbp(r.cappedWeeklyPence)} a week, for ${r.countedYears} ${r.countedYears === 1 ? 'year' : 'years'} of service.</p>
    ${capped ? `<p>Your weekly pay is above the cap of ${gbp(r.capPence)}, so the cap is used.${factNote(facts, sources, 'redundancy.weekly_pay_cap', leave)}${nextCapNote}</p>` : ''}
    ${noticeHtml}
    <details><summary>Show how this was worked out</summary>
      <p>Each full year of service is counted back from your last day, up to ${r.countedYears < r.years ? 'the limit of ' + r.countedYears + ' years' : r.countedYears + ' years'}.${factNote(facts, sources, 'redundancy.max_years_counted')} The weeks for each year depend on your age at the start of that year.${factNote(facts, sources, 'redundancy.age_band_upper')}</p>
      <div class="scroll"><table><thead><tr><th scope="col">Year of service</th><th scope="col">Age at start</th><th scope="col">Weeks</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p>Total weeks: ${r.weeks}. Weekly pay used: ${gbp(r.cappedWeeklyPence)}. ${r.weeks} &times; ${gbp(r.cappedWeeklyPence)} = ${gbp(r.totalPence)}.</p>
    </details>
    <p>This is the legal minimum. Your contract may give you more.</p>
    <div class="btns"><a class="btn btn2" href="/money/runway/#statutory=${r.totalPence}">Add this to the runway calculator</a></div>
  </div>`;
}
