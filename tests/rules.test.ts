import { describe, expect, it } from 'vitest';
import { facts } from '../src/lib/data.ts';
import { makeLookup } from '../src/lib/facts-core.ts';
import { ucSavings } from '../src/lib/rules/uc-savings.ts';
import { redundancyPay } from '../src/lib/rules/redundancy-pay.ts';
import { statutoryNoticeWeeks } from '../src/lib/rules/notice.ts';
import { keyDates } from '../src/lib/rules/key-dates.ts';
import { runway, runwayHeadline, type RunwayInput } from '../src/lib/rules/runway.ts';
import { addMonths, fullYears } from '../src/lib/rules/dates.ts';
import { readPence } from '../src/islands/common.ts';
import { pageText } from '../scripts/page-text.ts';

const L = makeLookup(facts);

describe('Universal Credit savings', () => {
  // Worked examples published by Shelter and Turn2us (see docs/plan.md).
  it('£7,000 of savings cuts UC by £17.40 a month', () => {
    expect(ucSavings(700000, L)).toEqual({ band: 'reduced', reductionPence: 1740, steps: 4 });
  });
  it('£6,500 of savings cuts UC by £8.70 a month', () => {
    expect(ucSavings(650000, L).reductionPence).toBe(870);
  });
  it('part of a £250 step counts as a whole step', () => {
    expect(ucSavings(600001, L).reductionPence).toBe(435);
  });
  it('savings at or below the lower limit are ignored', () => {
    expect(ucSavings(600000, L).band).toBe('ignored');
  });
  it('savings over the upper limit mean no UC', () => {
    expect(ucSavings(1600001, L).band).toBe('over_limit');
    expect(ucSavings(1600000, L).band).toBe('reduced');
  });
});

describe('Statutory redundancy pay', () => {
  it('counts the first and last day: 1 January 2025 to 31 December 2026 is 2 years', () => {
    const r = redundancyPay({ dateOfBirth: '1990-01-01', startDate: '2025-01-01', leaveDate: '2026-12-31', weeklyPayPence: 50000 }, L);
    if (!r.eligible) throw new Error('should be eligible');
    expect(r.years).toBe(2);
    expect(r.totalPence).toBe(100000);
    expect(r.lines[0]).toMatchObject({ yearFrom: '2026-01-01', yearTo: '2026-12-31' });
  });

  it('needs 2 full years of service', () => {
    const r = redundancyPay({ dateOfBirth: '1990-01-01', startDate: '2025-03-01', leaveDate: '2026-12-31', weeklyPayPence: 50000 }, L);
    expect(r).toMatchObject({ eligible: false, years: 1 });
    expect(r.withNotice).toBeUndefined();
  });

  // Employment Rights Act 1996, section 145(5): missing legal minimum notice counts as service.
  it('shows what missing notice adds when it completes a year', () => {
    const input = { dateOfBirth: '1990-01-01', startDate: '2025-01-05', leaveDate: '2026-12-31', weeklyPayPence: 50000 };
    const r = redundancyPay(input, L);
    expect(r.eligible).toBe(false);
    expect(r.withNotice).toEqual({ serviceEnd: '2027-01-07', years: 2, weeks: 2, totalPence: 100000 });
    // Full notice was given, so nothing is added.
    expect(redundancyPay({ ...input, noticeDate: '2026-12-01' }, L).withNotice).toBeUndefined();
  });

  it('adds up to 12 weeks, and says nothing when the amount would not change', () => {
    const long = { dateOfBirth: '1990-01-01', startDate: '2014-02-01', leaveDate: '2026-12-31', weeklyPayPence: 50000 };
    expect(redundancyPay(long, L).withNotice).toMatchObject({ serviceEnd: '2027-03-25', years: 13 });
    expect(redundancyPay({ ...long, startDate: '2014-06-01' }, L).withNotice).toBeUndefined();
    expect(redundancyPay({ ...long, dateOfBirth: '1960-01-01', startDate: '1990-02-01' }, L).withNotice).toBeUndefined();
  });

  it('pays the age bands and caps weekly pay', () => {
    // Born 1 June 1980, started 1 June 2016, leaving 31 December 2026: 10 full years.
    const r = redundancyPay({ dateOfBirth: '1980-06-01', startDate: '2016-06-01', leaveDate: '2026-12-31', weeklyPayPence: 100000 }, L);
    if (!r.eligible) throw new Error('should be eligible');
    expect(r.countedYears).toBe(10);
    expect(r.cappedWeeklyPence).toBe(75100);
    // Years starting at age 41 or over: from 31 Dec 2021 onwards (age 41 on 1 June 2021).
    const high = r.lines.filter((l) => l.multiplier === 1.5).length;
    expect(high).toBe(5);
    expect(r.weeks).toBe(5 * 1.5 + 5 * 1);
    expect(r.totalPence).toBe(Math.round(12.5 * 75100));
  });

  it('counts at most 20 years and never exceeds the published maximum', () => {
    const r = redundancyPay({ dateOfBirth: '1960-01-01', startDate: '1990-01-01', leaveDate: '2026-12-31', weeklyPayPence: 200000 }, L);
    if (!r.eligible) throw new Error('should be eligible');
    expect(r.countedYears).toBe(20);
    expect(r.totalPence).toBe(Math.round(L('redundancy.max_total') * 100));
  });

  it('pays half a week for years under 22', () => {
    const r = redundancyPay({ dateOfBirth: '2003-01-01', startDate: '2023-01-01', leaveDate: '2026-12-31', weeklyPayPence: 40000 }, L);
    if (!r.eligible) throw new Error('should be eligible');
    // 4 years: aged 23 and 22 at the start of the last two, and under 22 for the first two.
    expect(r.lines.map((l) => l.multiplier)).toEqual([1, 1, 0.5, 0.5]);
  });
});

describe('Statutory notice', () => {
  it('1 week from 1 month to 2 years', () => {
    expect(statutoryNoticeWeeks('2025-06-01', '2026-12-01', L)).toBe(1);
  });
  it('1 week per full year from 2 years', () => {
    expect(statutoryNoticeWeeks('2019-11-01', '2026-12-01', L)).toBe(7);
  });
  it('12 weeks at most', () => {
    expect(statutoryNoticeWeeks('2000-01-01', '2026-12-01', L)).toBe(12);
  });
  it('none under 1 month', () => {
    expect(statutoryNoticeWeeks('2026-11-15', '2026-12-01', L)).toBe(0);
  });
});

describe('Key dates', () => {
  it('uses 6 months less 1 day for a last day on or after 1 October 2026', () => {
    const items = keyDates({ lastDay: '2026-12-15', today: '2026-12-10' }, L);
    expect(items.find((i) => i.id === 'tribunal')?.date).toBe('2027-06-14');
  });
  it('takes the earlier date when the month has no matching day', () => {
    // 31 December plus 6 months has no 31 June, so it clamps to 30 June, less 1 day.
    const items = keyDates({ lastDay: '2026-12-31', today: '2026-12-10' }, L);
    expect(items.find((i) => i.id === 'tribunal')?.date).toBe('2027-06-29');
  });
  it('uses 3 months less 1 day before 1 October 2026', () => {
    const items = keyDates({ lastDay: '2026-09-15', today: '2026-09-01' }, L);
    expect(items.find((i) => i.id === 'tribunal')?.date).toBe('2026-12-14');
  });
  it('picks the unfair dismissal qualifying period by leaving date', () => {
    const before = keyDates({ startDate: '2026-01-01', lastDay: '2026-11-30', today: '2026-12-10' }, L);
    const after = keyDates({ startDate: '2026-01-01', lastDay: '2027-01-31', today: '2026-12-10' }, L);
    expect(before.find((i) => i.id === 'unfair-dismissal')?.title).toMatch(/do not have/);
    expect(after.find((i) => i.id === 'unfair-dismissal')?.title).toMatch(/You have/);
  });

  const ud = (startDate: string, lastDay: string, noticeDate?: string) =>
    keyDates({ startDate, lastDay, noticeDate, today: '2026-12-19' }, L).find((i) => i.id === 'unfair-dismissal')!;

  it('counts the first and last day of service', () => {
    // 1 August 2026 to 31 January 2027 is exactly 6 months (Employment Rights Act 1996, section 211).
    expect(ud('2026-08-01', '2027-01-31', '2027-01-01').title).toMatch(/^You have the service/);
    expect(ud('2026-08-02', '2027-01-31', '2027-01-01').title).toMatch(/^You do not have/);
  });
  it('counts a month of service as complete only when a month with no matching day has ended', () => {
    // Started 31 August 2026: 6 months are complete on 28 February 2027, the last day of that month.
    expect(ud('2026-08-31', '2027-02-27', '2027-02-01').title).toMatch(/^You do not have/);
    expect(ud('2026-08-31', '2027-02-28', '2027-02-01').title).toMatch(/^You have the service/);
    expect(ud('2026-08-29', '2027-02-27', '2027-02-01').title).toMatch(/^You do not have/);
    expect(ud('2026-08-28', '2027-02-27', '2027-02-01').title).toMatch(/^You have the service/);
    // Started 29 February 2024: 2 years are complete on 28 February 2026.
    const pay = (leaveDate: string) => redundancyPay({ dateOfBirth: '1990-01-01', startDate: '2024-02-29', leaveDate, noticeDate: '2026-01-05', weeklyPayPence: 50000 }, L);
    expect(pay('2026-02-27').eligible).toBe(false);
    expect(pay('2026-02-28').eligible).toBe(true);
    // One month for statutory notice: 31 January to 28 February.
    expect(statutoryNoticeWeeks('2027-01-31', '2027-02-27', L)).toBe(0);
    expect(statutoryNoticeWeeks('2027-01-31', '2027-02-28', L)).toBe(1);
  });
  it('sends late December dismissals without notice to Acas and the page about 1 January 2027', () => {
    const i = ud('2026-01-05', '2026-12-28');
    expect(i.title).toMatch(/^Check with Acas/);
    // Acas: the job legally ends when the notice should have ended, except usually for gross misconduct.
    expect(i.detail).toMatch(/can move the date your job legally ends/);
    expect(i.detail).toMatch(/does not usually apply to gross misconduct/);
    expect(i.link?.href).toBe('/changes/2027-01-01/');
  });
  // GOV.UK gives time off to look for work in its redundancy guide, so the tool only confirms the service.
  it('ties paid time off to look for work to redundancy', () => {
    const find = (startDate: string) => keyDates({ startDate, lastDay: '2027-01-29', today: '2027-01-01' }, L).find((x) => x.id === 'job-hunting')!;
    expect(find('2020-01-06').title).toBe('You have the service for paid time off to look for work');
    expect(find('2020-01-06').detail).toMatch(/^If you are being made redundant, you can ask for it\./);
    expect(find('2026-01-06').title).toMatch(/^You do not have the service/);
  });
  it('does not raise the notice point when full notice was given, or long before the change', () => {
    expect(ud('2026-01-05', '2026-12-28', '2026-12-01').title).toMatch(/^You do not have/);
    expect(ud('2026-01-05', '2026-12-10').title).toMatch(/^You do not have/);
  });
  it('does not say a recent starter may have enough service', () => {
    expect(ud('2026-10-01', '2026-12-28').title).toMatch(/^You do not have/);
  });
  it('matches the redundancy pay calculator on service and the time to claim', () => {
    const item = (startDate: string, lastDay: string) => keyDates({ startDate, lastDay, today: '2026-12-20' }, L).find((i) => i.id === 'redundancy-pay')!;
    expect(item('2025-01-01', '2026-12-31').title).toMatch(/^You qualify/);
    expect(item('2025-01-01', '2026-12-31').detail).toMatch(/2 full years.*claim in writing by 29 June 2027/);
    expect(item('2025-01-05', '2026-12-31').title).toMatch(/^Check with Acas/);
    expect(item('2025-06-01', '2026-12-31').detail).toMatch(/1 full year of service/);
    expect(item('2025-06-01', '2026-12-31').detail).not.toMatch(/claim in writing/);
  });
  it('counts notice on the day a year is completed, and writes 1 week', () => {
    expect(statutoryNoticeWeeks('2025-01-01', '2026-12-31', L)).toBe(2);
    expect(keyDates({ startDate: '2026-01-01', noticeDate: '2026-12-01', today: '2026-12-20' }, L).find((i) => i.id === 'notice')!.title).toBe('Statutory minimum notice: 1 week');
  });
  it('runs the tribunal limit from the day the job ended, without added notice', () => {
    const t = keyDates({ startDate: '2026-01-05', lastDay: '2026-12-28', today: '2026-12-19' }, L).find((i) => i.id === 'tribunal');
    expect(t?.date).toBe('2027-06-27');
  });
});

describe('Key dates that need care', () => {
  const find = (id: string, input: Parameters<typeof keyDates>[0]) => keyDates(input, L).find((i) => i.id === id)!;

  it('says what can still apply once the tribunal limit has passed', () => {
    const passed = find('tribunal', { lastDay: '2026-08-15', today: '2026-12-24' });
    expect(passed.date).toBe('2026-11-14');
    expect(passed.detail).not.toMatch(/Contact Acas for early conciliation/);
    expect(passed.detail).toMatch(/If you contacted Acas in time, your limit is later/);
    expect(find('tribunal', { lastDay: '2026-12-15', today: '2026-12-24' }).detail).toMatch(/on or before this date/);
    // The last day of the limit has not passed.
    expect(find('tribunal', { lastDay: '2026-08-15', today: '2026-11-14' }).detail).toMatch(/on or before this date/);
  });
  it('says when notice was shorter than the legal minimum', () => {
    const input = { startDate: '2019-03-04', noticeDate: '2026-12-18', today: '2026-12-24' };
    expect(find('notice', { ...input, lastDay: '2027-01-15' })).toMatchObject({ date: '2027-02-05', link: { href: '/money/notice-and-holiday-pay/' } });
    expect(find('notice', { ...input, lastDay: '2027-01-15' }).detail).toMatch(/less than the minimum/);
    expect(find('notice', { ...input, lastDay: '2027-02-05' }).link).toBeUndefined();
  });
  it('gives no notice date in the first month of a job', () => {
    const i = find('notice', { startDate: '2026-12-01', noticeDate: '2026-12-18', today: '2026-12-24' });
    expect(i).toMatchObject({ kind: 'status', title: 'You do not have the service for statutory notice' });
    expect(i.date).toBeUndefined();
  });
});

describe('Amounts typed into a form', () => {
  it('reads pounds and pence, with or without the sign and commas', () => {
    expect(['950', '£1,234.56', ' 1 200 ', '.50', '950.', ''].map(readPence)).toEqual([95000, 123456, 120000, 50, 95000, 0]);
  });
  it('does not read other text as nothing', () => {
    expect(['950pcm', '-20', '1.2.3', 'about 300', '£'].map(readPence)).toEqual([null, null, null, null, 0]);
  });
});

describe('Weekly source check', () => {
  it('ignores the legislation.gov.uk banner and menus, and still sees a change to the section', () => {
    const page = (date: string, law: string) => `<div id="header">Menu</div><div id="statusWarning">up to date on or before ${date}</div><div id="viewLegContents"><div class="x" id="viewLegSnippet"><p>${law}</p></div></div><div id="printOptions">Print</div><div id="footerNav">Footer</div>`;
    expect(pageText(page('14 December 2026', 'six months'))).toBe('six months');
    expect(pageText(page('23 December 2026', 'six months'))).toBe(pageText(page('14 December 2026', 'six months')));
    expect(pageText(page('23 December 2026', 'three months'))).not.toBe('six months');
  });
  it('reads only the main part of other pages', () => {
    expect(pageText('<nav>Menu</nav><main id="x"><h1>Title</h1><script>1</script><p>Text</p></main><footer>Foot</footer>')).toBe('Title Text');
    expect(pageText('<p>No main part</p>')).toBe('No main part');
  });
});

describe('Date helpers', () => {
  it('clamps to the end of a short month', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  });
  it('counts full years', () => {
    expect(fullYears('2000-03-01', '2026-02-28')).toBe(25);
  });
});

const base: RunwayInput = {
  lastDay: '2026-12-31',
  lumpSumsPence: 0,
  savingsPence: 0,
  partnerSavingsPence: 0,
  couple: false,
  monthlyIncomePence: 0,
  outgoings: [],
  jsa: 'no',
  ucMonthlyPence: 0,
  housing: 'rent',
};

const personas: Record<string, RunwayInput> = {
  'single renter with redundancy pay': {
    ...base,
    lumpSumsPence: 900000,
    savingsPence: 300000,
    jsa: 'yes',
    age: 34,
    outgoings: [
      { id: 'rent', label: 'Rent', pence: 95000, essential: true },
      { id: 'food', label: 'Food', pence: 30000, essential: true },
      { id: 'phone', label: 'Phone', pence: 4000, essential: false },
    ],
  },
  'homeowner couple': {
    ...base,
    couple: true,
    housing: 'own',
    lumpSumsPence: 1500000,
    savingsPence: 500000,
    partnerSavingsPence: 200000,
    monthlyIncomePence: 180000,
    ucMonthlyPence: 40000,
    jsa: 'yes',
    age: 48,
    outgoings: [
      { id: 'mortgage', label: 'Mortgage', pence: 120000, essential: true },
      { id: 'food', label: 'Food', pence: 60000, essential: true },
      { id: 'other', label: 'Other', pence: 50000, essential: false },
    ],
  },
  'zero-hours worker with no redundancy pay': {
    ...base,
    savingsPence: 80000,
    ucMonthlyPence: 60000,
    jsa: 'unsure',
    outgoings: [{ id: 'rent', label: 'Rent', pence: 70000, essential: true }],
  },
  'parent on maternity leave': {
    ...base,
    savingsPence: 400000,
    monthlyIncomePence: 70000,
    outgoings: [
      { id: 'rent', label: 'Rent', pence: 85000, essential: true },
      { id: 'childcare', label: 'Childcare', pence: 40000, essential: false },
    ],
  },
  'contractor through own company': {
    ...base,
    savingsPence: 2500000,
    outgoings: [{ id: 'all', label: 'Everything', pence: 250000, essential: true }],
    job: { startDate: '2027-05-01', monthlyPence: 350000 },
  },
};

describe('Runway personas', () => {
  for (const [name, input] of Object.entries(personas)) {
    it(name, () => {
      const r = runway(input, L, input.job ? 'with_job' : 'as_entered');
      expect({ runsOut: r.runsOut, ucNote: r.ucNote, events: r.events.map((e) => `${e.date} ${e.id}`), first: r.months[0] }).toMatchSnapshot();
    });
  }

  // £1,000 a month going out and nothing coming in, so savings of £6,000 last 6 months.
  const lasting = (savingsPence: number, lastDay = '2026-12-31') =>
    runway({ ...base, lastDay, savingsPence, outgoings: [{ id: 'all', label: 'All', pence: 100000, essential: true }] }, L);

  it('shows whole months exactly, whatever the start date', () => {
    for (const lastDay of ['2026-12-31', '2027-01-15', '2027-02-28', '2028-01-30']) {
      for (let m = 1; m <= 30; m++) {
        expect(runwayHeadline(lasting(m * 100000, lastDay)), `${m} months from ${lastDay}`).toBe(`About ${m} ${m === 1 ? 'month' : 'months'}`);
      }
    }
  });
  it('rounds part months to the nearest month, and an exact half down', () => {
    const shown = (savings: number) => runwayHeadline(lasting(savings));
    expect(shown(290000)).toBe('About 3 months');
    expect(shown(240000)).toBe('About 2 months');
    expect(shown(250000)).toBe('About 2 months');
    expect(shown(250100)).toBe('About 3 months');
  });
  it('covers less than a month, and money that does not run out', () => {
    expect(runwayHeadline(lasting(0))).toBe('Under 1 month');
    expect(runwayHeadline(lasting(99900))).toBe('Under 1 month');
    expect(runwayHeadline(runway({ ...base, savingsPence: 100000, monthlyIncomePence: 100000, outgoings: [{ id: 'all', label: 'All', pence: 100000, essential: true }] }, L))).toBe('At least 3 years');
    expect(runwayHeadline(lasting(3600000))).toBe('At least 3 years');
    expect(runwayHeadline(lasting(3500000))).toBe('About 35 months');
  });
  it('counts money coming in, so the last month is judged on what is left to pay', () => {
    const r = runway({ ...base, savingsPence: 300000, monthlyIncomePence: 50000, outgoings: [{ id: 'all', label: 'All', pence: 100000, essential: true }] }, L);
    expect(r.monthsLasting).toBe(6);
  });

  const out = (pence: number) => [{ id: 'all', label: 'All', pence, essential: true }];

  // GOV.UK: Universal Credit is reduced by an amount equal to the other benefit's payment.
  it('takes New Style JSA off Universal Credit, and never pays both in full', () => {
    const input = { ...base, savingsPence: 500000, outgoings: out(100000), ucMonthlyPence: 60000, age: 40 };
    const ucOnly = runway(input, L);
    const both = runway({ ...input, jsa: 'yes' }, L);
    // March 2027: JSA of 31 days, and Universal Credit less February's JSA of 28 days.
    const march = both.months[2];
    expect(march.jsa).toBe(Math.round((9555 / 7) * 31));
    expect(march.uc).toBe(60000 - Math.round((9555 / 7) * 28));
    expect(ucOnly.months[2].uc).toBe(60000);
    // JSA larger than Universal Credit leaves no Universal Credit.
    expect(runway({ ...input, jsa: 'yes', ucMonthlyPence: 20000 }, L).months[2].uc).toBe(0);
  });

  // GOV.UK: around 5 weeks to the first Universal Credit payment, and up to 7 days for JSA to start.
  it('waits for the first payments', () => {
    const r = runway({ ...base, savingsPence: 500000, outgoings: out(100000), ucMonthlyPence: 60000, jsa: 'yes', age: 40 }, L);
    expect(r.months[0].uc).toBe(0);
    expect(r.months[1].uc).toBeGreaterThan(0);
    expect(r.months[0].jsa).toBe(Math.round((9555 / 7) * 24));
    expect(r.events.map((e) => `${e.date} ${e.id}`)).toEqual(['2027-02-05 uc-first', '2027-07-09 jsa-ends']);
    const total = r.months.reduce((s, m) => s + m.jsa, 0);
    expect(Math.abs(total - 26 * 9555)).toBeLessThan(10);
  });
  // GOV.UK: Support for Mortgage Interest can start after 3 months of Universal Credit in a row.
  it('dates the first payment and the mortgage loan from the first month with Universal Credit to pay', () => {
    const owner: RunwayInput = { ...base, housing: 'own', savingsPence: 500000, outgoings: out(100000), ucMonthlyPence: 60000 };
    expect(runway(owner, L).events.map((e) => `${e.date} ${e.id}`)).toEqual(['2027-02-05 uc-first', '2027-04-01 smi']);
    // Savings at the upper limit and New Style JSA leave no Universal Credit until JSA ends in August 2027.
    const r = runway({ ...owner, lastDay: '2027-01-31', today: '2027-01-01', savingsPence: 1600000, outgoings: out(150000), ucMonthlyPence: 42490, jsa: 'yes', age: 30 }, L);
    expect(r.months.slice(0, 8).every((m) => m.uc === 0)).toBe(true);
    expect(r.months[8].uc).toBeGreaterThan(0);
    expect(r.events.map((e) => `${e.date} ${e.id}`)).toEqual(['2027-08-09 jsa-ends', '2027-10-06 uc-first', '2027-11-01 below-lower', '2027-12-01 smi']);
    // No Universal Credit at all means no payment date and no loan date.
    const none = runway({ ...owner, ucMonthlyPence: 20000, jsa: 'yes', age: 40 }, L);
    expect(none.events.some((e) => e.id === 'uc-first' || e.id === 'smi')).toBe(none.months.some((m) => m.uc > 0));
  });
  it('starts the wait when savings fall to the upper limit', () => {
    const r = runway({ ...base, savingsPence: 1750000, outgoings: out(100000), ucMonthlyPence: 60000 }, L);
    expect(r.months.slice(0, 5).map((m) => m.uc > 0)).toEqual([false, false, false, true, true]);
    expect(r.months[2].ucBand).toBe('reduced');
  });
  it('has no wait for benefits already in payment', () => {
    const input: RunwayInput = { ...base, lastDay: '2026-09-30', today: '2026-12-24', savingsPence: 500000, outgoings: out(100000), ucMonthlyPence: 60000, jsa: 'yes', age: 40, benefitsInPayment: true };
    const r = runway(input, L);
    expect(r.months[0].uc).toBe(60000 - r.months[0].jsa);
    // 182 days from 8 October 2026, not from today.
    expect(r.events.find((e) => e.id === 'jsa-ends')?.date).toBe('2027-04-08');
    expect(r.events.some((e) => e.id === 'uc-first')).toBe(false);
  });

  // GOV.UK: no New Style JSA at 16 hours a week or more, and 55p off Universal Credit for each £1 earned.
  it('stops JSA and tapers Universal Credit when the new job starts', () => {
    const input: RunwayInput = { ...base, savingsPence: 500000, outgoings: out(100000), ucMonthlyPence: 120000, jsa: 'yes', age: 40, job: { startDate: '2027-03-01', monthlyPence: 100000 } };
    const r = runway(input, L, 'with_job');
    expect(r.months[1].jsa).toBeGreaterThan(0);
    expect(r.months[2].jsa).toBe(0);
    // April: Universal Credit less 55% of March's pay, with no JSA to take off.
    expect(r.months[3].uc).toBe(120000 - 55000);
    expect(r.months[3].moneyIn).toBe(100000 + 65000);
    // The other scenarios do not include the job.
    expect(runway(input, L).months[3].uc).toBeGreaterThan(65000);
  });

  it('counts from today once the last paid day has passed', () => {
    const input = { ...base, lastDay: '2026-09-30', savingsPence: 600000, outgoings: out(100000) };
    expect(runway({ ...input, today: '2026-12-24' }, L)).toMatchObject({ start: '2026-12-24', monthsLasting: 6 });
    expect(runway({ ...input, lastDay: '2027-01-31', today: '2026-12-24' }, L).start).toBe('2027-02-01');
  });

  it('essentials only lasts at least as long', () => {
    const p = personas['single renter with redundancy pay'];
    const a = runway(p, L, 'as_entered');
    const b = runway(p, L, 'essentials');
    expect((b.runsOut ?? '9999') >= (a.runsOut ?? '9999')).toBe(true);
  });
});
