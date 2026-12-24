import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Every page in the sitemap, plus the pages kept out of it.
const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
const paths = [...[...sitemap.matchAll(/<loc>https:\/\/lostmyjob\.uk([^<]*)<\/loc>/g)].map((m) => m[1]), '/404.html', '/style-guide/'];
const TOOL_PAGES = new Set(['/', '/key-dates/', '/money/runway/', '/money/redundancy-pay/']);
const schemes = ['light', 'dark'] as const;

for (const path of paths) {
  for (const scheme of schemes) {
    test(`${path} ${scheme}: WCAG 2.2 AA, requests, screenshot and narrow screen`, async ({ page, baseURL }, info) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      const requests: string[] = [];
      const subresources: string[] = [];
      page.on('request', (r) => {
        requests.push(r.url());
        // Pages fetched by Speculation Rules prefetch are expected. Scripts, styles, images, fonts and fetches are not.
        if (['script', 'stylesheet', 'image', 'font', 'fetch', 'xhr', 'media'].includes(r.resourceType())) subresources.push(r.url());
      });
      await page.goto(path, { waitUntil: 'networkidle' });

      // No third-party requests anywhere.
      const offsite = requests.filter((u) => !u.startsWith(baseURL!) && !u.startsWith('data:'));
      expect(offsite, 'third-party requests').toEqual([]);

      // Content pages are one request with no JavaScript.
      if (!TOOL_PAGES.has(path)) {
        expect(await page.locator('script[src]').count(), 'scripts on a content page').toBe(0);
        expect(subresources, 'a content page loads nothing but its HTML').toEqual([]);
      }

      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

      const name = `${path === '/' ? 'home' : path.replace(/^\/|\/$|\.html$/g, '').replace(/\//g, '-')}-${scheme}.png`;
      await expect(page).toHaveScreenshot(name, { fullPage: true });

      // Nothing scrolls sideways on the narrowest screen, with every section open.
      await page.setViewportSize({ width: 320, height: 640 });
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'pixels wider than a 320 pixel screen').toBe(0);
      info.annotations.push({ type: 'requests', description: String(requests.length) });
    });
  }
}

// Chrome preloads a link when it comes on screen on a phone, and when the pointer is over it on a computer.
test('no other website is contacted before the reader opens a link', async ({ page, baseURL, isMobile }) => {
  const own: string[] = [];
  const offsite: string[] = [];
  await page.goto('/money/debt/', { waitUntil: 'networkidle' });
  page.on('request', (r) => { if (!r.url().startsWith('data:')) (r.url().startsWith(baseURL!) ? own : offsite).push(r.url()); });
  const footer = page.getByRole('navigation', { name: 'Site' });
  await footer.scrollIntoViewIfNeeded();
  if (!isMobile) await footer.getByRole('link', { name: 'Sources' }).hover();
  await page.waitForTimeout(1000);
  if (!isMobile) await footer.getByRole('link', { name: 'Report an error' }).hover();
  await page.waitForTimeout(1000);
  expect(offsite).toEqual([]);
  // Without a preload of this site's own page, the browser does not preload at all and the test proves nothing.
  test.skip(!own.some((u) => u.endsWith('/sources/')), 'This browser does not preload links.');
});

// The calculators compare dates with today, so every test sees the same day.
const TODAY = new Date('2026-12-24T12:00:00Z');

test('runway calculator gives a result and moves to it', async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Statutory redundancy pay').fill('9387.50');
  await page.getByLabel('Cash and savings accounts').fill('3000');
  await page.getByLabel('Rent or mortgage', { exact: true }).fill('950');
  await page.getByLabel('Food and household', { exact: true }).fill('300');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  const out = page.locator('#rw-out');
  await expect(out).toBeFocused();
  await expect(out.locator('.headline')).toBeInViewport();
  await expect(out.locator('.headline')).toHaveText(/About \d+ months/);
  await expect(out).toContainText('If nothing changes, the money lasts until');
});

test('runway headline shows whole months exactly', async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Cash and savings accounts').fill('12000');
  await page.getByLabel('Rent or mortgage', { exact: true }).fill('1000');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  await expect(page.locator('#rw-out .headline')).toHaveText('About 12 months');
});

test('runway calculator puts each problem next to its field', async ({ page }) => {
  await page.goto('/money/runway/');
  await page.getByLabel('Food and household', { exact: true }).fill('300 a month');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  const last = page.getByLabel('Last day your employer pays you');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await expect(last).toHaveAttribute('aria-invalid', 'true');
  await expect(last).toHaveAccessibleDescription(/Enter the last day your employer pays you\.$/);
  await expect(page.locator('#rw-o-food-err')).toHaveText('Enter an amount in pounds, using numbers only.');
  // Fixing the answers clears the messages.
  await last.fill('2026-12-31');
  await page.getByLabel('Food and household', { exact: true }).fill('300');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  await expect(page.locator('.ferr')).toHaveCount(0);
  await expect(last).not.toHaveAttribute('aria-invalid', 'true');
  await expect(last).toHaveAccessibleDescription(/or today if that day has passed\.$/);
});

test('runway calculator takes JSA off Universal Credit and waits for the first payment', async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Cash and savings accounts').fill('5000');
  await expect(page.getByLabel('Your partner’s savings')).toBeHidden();
  await page.getByLabel('I would claim benefits as a couple').check();
  await expect(page.getByLabel('Your partner’s savings')).toBeVisible();
  await page.getByLabel('Rent or mortgage', { exact: true }).fill('1000');
  await page.getByRole('radio', { name: 'Yes' }).check();
  await page.getByLabel('Universal Credit each month').fill('600');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  const out = page.locator('#rw-out');
  await expect(out).toContainText('New Style JSA is taken off it.');
  await expect(out).toContainText('5 February 2027: First Universal Credit payment');
  // March: £423 of JSA, and £600 less February's JSA of £382.
  await expect(out.getByRole('row', { name: /^March/ })).toContainText('£641');
});

test('saved numbers load without moving the page', async ({ page }) => {
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Rent or mortgage', { exact: true }).fill('1000');
  await page.getByLabel('Save my numbers on this device').check();
  // A fresh visit, because a reload also restores the reader's own scroll position.
  await page.goto('/about/');
  await page.goto('/money/runway/');
  await expect(page.locator('#rw-out .headline')).toHaveCount(1);
  await expect(page.locator('#rw-out')).not.toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('redundancy pay calculator uses the weekly cap', async ({ page }) => {
  await page.goto('/money/redundancy-pay/');
  await page.getByLabel('Date of birth').fill('1980-06-01');
  await page.getByLabel('Date you started this job').fill('2016-06-01');
  await page.getByLabel('Your last day of employment').fill('2026-12-31');
  await page.getByLabel('Weekly pay before tax').fill('1000');
  await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
  await expect(page.locator('#rp-out .headline')).toHaveText('£9,387.50');
});

test('redundancy pay calculator counts the last day and missing notice', async ({ page }) => {
  await page.goto('/money/redundancy-pay/');
  await page.getByLabel('Date of birth').fill('1990-01-01');
  await page.getByLabel('Your last day of employment').fill('2026-12-31');
  await page.getByLabel('Weekly pay before tax').fill('500');
  await page.getByLabel('Date you started this job').fill('2025-01-01');
  await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
  await expect(page.locator('#rp-out .headline')).toHaveText('£1,000');
  await page.getByLabel('Date you started this job').fill('2025-01-05');
  await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
  await expect(page.locator('#rp-out')).toContainText('You may get statutory redundancy pay');
  await expect(page.locator('#rp-out')).toContainText('£1,000');
});

test('redundancy pay calculator says when the next cap is not known', async ({ page }) => {
  await page.goto('/money/redundancy-pay/');
  await page.getByLabel('Date of birth').fill('1980-06-01');
  await page.getByLabel('Date you started this job').fill('2016-06-01');
  await page.getByLabel('Weekly pay before tax').fill('1000');
  await page.getByLabel('Your last day of employment').fill('2027-04-05');
  await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
  await expect(page.locator('#rp-out')).toBeFocused();
  await expect(page.locator('#rp-out')).not.toContainText('does not have a cap');
  await page.getByLabel('Your last day of employment').fill('2027-04-06');
  await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
  await expect(page.locator('#rp-out')).toContainText('This site does not have a cap for a last day after 5 April 2027 yet.');
});

test('key dates asks about dates in the wrong order', async ({ page }) => {
  await page.goto('/key-dates/');
  await page.getByLabel('Your last day of employment').fill('2024-01-15');
  await page.getByLabel('Date you were given notice').fill('2024-02-15');
  await page.getByLabel('Date you started this job').fill('2026-03-04');
  await page.getByRole('button', { name: 'Show my dates' }).click();
  await expect(page.locator('#kd-notice-err')).toHaveText('This is after your last day. Check both dates.');
  await expect(page.locator('#kd-start-err')).toHaveText('This is after your last day. Check both dates.');
  await expect(page.getByLabel('Date you were given notice')).toBeFocused();
  await expect(page.locator('#kd-out dl')).toHaveCount(0);
});

test('key dates drops a date of birth saved by an older version', async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/key-dates/');
  await page.evaluate(() => localStorage.setItem('lmj-key-dates', JSON.stringify({ 'kd-dob': '1980-01-01', 'kd-last': '2026-06-25' })));
  await page.goto('/about/');
  await page.goto('/key-dates/');
  expect(await page.evaluate(() => localStorage.getItem('lmj-key-dates'))).toBe('{"kd-last":"2026-06-25"}');
  // The limit was 3 months less 1 day for this job, so it has passed.
  await expect(page.locator('#kd-out')).toContainText('24 September 2026. This date has passed.');
  await page.getByLabel('Your last day of employment').fill('2026-09-25');
  await page.getByRole('button', { name: 'Show my dates' }).click();
  await expect(page.locator('#kd-out')).toContainText('24 December 2026. This is today.');
  await page.getByLabel('Your last day of employment').fill('2026-09-26');
  await page.getByRole('button', { name: 'Show my dates' }).click();
  await expect(page.locator('#kd-out')).toContainText('25 December 2026. 1 day from today.');
});

test('key dates shows the tribunal deadline', async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await page.goto('/key-dates/');
  await page.getByLabel('Your last day of employment').fill('2026-12-15');
  await page.getByRole('button', { name: 'Show my dates' }).click();
  await expect(page.locator('#kd-out')).toContainText('14 June 2027');
  await expect(page.locator('#kd-out')).toContainText('172 days from today.');
  await expect(page.locator('#kd-out h2')).toBeInViewport();
});

test('checklist ticks are saved and cleared', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-checklist] input').first().check();
  await expect(page.locator('#ck-count')).toHaveText('1 of 5 done');
  await page.reload();
  await expect(page.locator('#ck-count')).toHaveText('1 of 5 done');
  await page.getByRole('button', { name: 'Clear ticks' }).click();
  await expect(page.locator('#ck-count')).toHaveText('0 of 5 done');
});

test('opening questions show what applies', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Answer a few questions').click();
  await page.getByLabel('Yes, and I am a member').check();
  await page.getByRole('button', { name: 'Show what applies to me' }).click();
  await expect(page.locator('#oq-out')).toContainText('Talk to your union rep');
});

test('no answer to the opening questions is a dead end', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Answer a few questions').click();
  await page.getByLabel('My employer went bust').check();
  await page.getByRole('group', { name: 'Are you on a sponsored work visa?' }).getByLabel('Yes').check();
  await page.getByRole('button', { name: 'Show what applies to me' }).click();
  await expect(page.locator('#oq-out')).not.toContainText('planned');
  await expect(page.getByRole('link', { name: 'GOV.UK explains how' })).toBeVisible();
  await page.getByRole('link', { name: 'What you can claim and by when' }).click();
  await expect(page.getByRole('heading', { name: 'What if my employer has gone bust?' })).toBeInViewport();
});

// The page tests above see each tool before it is used. These check the states a reader ends up in.
const states: [name: string, path: string, act: (page: Page) => Promise<void>][] = [
  ['opening questions answered', '/', async (page) => {
    await page.getByText('Answer a few questions').click();
    for (const name of ['Scotland', 'My employer went bust', 'Contractor through my own company', 'Yes, but I am not a member']) await page.getByLabel(name).check();
    await page.getByRole('button', { name: 'Show what applies to me' }).click();
  }],
  ['key dates problem', '/key-dates/', async (page) => { await page.getByRole('button', { name: 'Show my dates' }).click(); }],
  ['key dates result', '/key-dates/', async (page) => {
    await page.getByLabel('Your last day of employment').fill('2027-01-15');
    await page.getByLabel('Date you were given notice').fill('2026-12-18');
    await page.getByLabel('Date you started this job').fill('2019-03-04');
    await page.getByRole('button', { name: 'Show my dates' }).click();
  }],
  ['redundancy pay problem', '/money/redundancy-pay/', async (page) => { await page.getByRole('button', { name: 'Work out my redundancy pay' }).click(); }],
  ['redundancy pay result', '/money/redundancy-pay/', async (page) => {
    await page.getByLabel('Date of birth').fill('1980-03-01');
    await page.getByLabel('Date you started this job').fill('2006-09-01');
    await page.getByLabel('Your last day of employment').fill('2027-06-30');
    await page.getByLabel('Weekly pay before tax').fill('820');
    await page.getByRole('button', { name: 'Work out my redundancy pay' }).click();
    await page.getByText('Show how this was worked out').click();
  }],
  ['runway problem', '/money/runway/', async (page) => { await page.getByRole('button', { name: 'Work out my runway' }).click(); }],
  ['runway result', '/money/runway/', async (page) => {
    await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
    await page.getByLabel('Statutory redundancy pay').fill('19012');
    await page.getByLabel('Rent or mortgage', { exact: true }).fill('1100');
    await page.getByLabel('Transport', { exact: true }).fill('160');
    await page.getByRole('radio', { name: 'Yes' }).check();
    await page.getByLabel('Universal Credit each month').fill('620');
    await page.getByLabel('I own it with a mortgage').check();
    await page.getByLabel('Start date').fill('2027-09-06');
    await page.getByLabel('Take-home pay each month').fill('1900');
    await page.getByRole('button', { name: 'Work out my runway' }).click();
    await page.getByText('Show how this was worked out').click();
  }],
];
for (const [name, path, act] of states) {
  for (const scheme of schemes) {
    test(`${name} ${scheme}: WCAG 2.2 AA and fits a 320 pixel screen`, async ({ page }) => {
      await page.clock.setFixedTime(TODAY);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await act(page);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    });
  }
}
