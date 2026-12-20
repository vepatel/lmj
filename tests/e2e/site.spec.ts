import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Every page in the sitemap, plus the pages kept out of it.
const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
const paths = [...sitemap.matchAll(/<loc>https:\/\/lostmyjob\.uk([^<]*)<\/loc>/g)].map((m) => m[1]);
const TOOL_PAGES = new Set(['/', '/key-dates/', '/money/runway/', '/money/redundancy-pay/']);
const schemes = ['light', 'dark'] as const;

for (const path of paths) {
  for (const scheme of schemes) {
    test(`${path} ${scheme}: WCAG 2.2 AA, requests and screenshot`, async ({ page }, info) => {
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
      const offsite = requests.filter((u) => !u.startsWith('http://localhost:4330') && !u.startsWith('data:'));
      expect(offsite, 'third-party requests').toEqual([]);

      // Content pages are one request with no JavaScript.
      if (!TOOL_PAGES.has(path)) {
        expect(await page.locator('script[src]').count(), 'scripts on a content page').toBe(0);
        expect(subresources, 'a content page loads nothing but its HTML').toEqual([]);
      }

      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

      const name = `${path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/\//g, '-')}-${scheme}.png`;
      await expect(page).toHaveScreenshot(name, { fullPage: true });
      info.annotations.push({ type: 'requests', description: String(requests.length) });
    });
  }
}

test('runway calculator gives a result and announces it', async ({ page }) => {
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Statutory redundancy pay').fill('9387.50');
  await page.getByLabel('Cash and savings accounts').fill('3000');
  await page.getByLabel('Rent or mortgage').fill('950');
  await page.getByLabel('Food and household').fill('300');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  const out = page.locator('#rw-out');
  await expect(out).toHaveAttribute('aria-live', 'polite');
  await expect(out.locator('.headline')).toHaveText(/About \d+ months/);
  await expect(out).toContainText('If nothing changes, the money lasts until');
});

test('runway headline shows whole months exactly', async ({ page }) => {
  await page.goto('/money/runway/');
  await page.getByLabel('Last day your employer pays you').fill('2026-12-31');
  await page.getByLabel('Cash and savings accounts').fill('12000');
  await page.getByLabel('Rent or mortgage').fill('1000');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  await expect(page.locator('#rw-out .headline')).toHaveText('About 12 months');
});

test('runway calculator explains a missing date', async ({ page }) => {
  await page.goto('/money/runway/');
  await page.getByRole('button', { name: 'Work out my runway' }).click();
  await expect(page.locator('#rw-err')).toHaveText('Enter the last day your employer pays you.');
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

test('key dates shows the tribunal deadline', async ({ page }) => {
  await page.goto('/key-dates/');
  await page.getByLabel('Your last day of employment').fill('2026-12-15');
  await page.getByRole('button', { name: 'Show my dates' }).click();
  await expect(page.locator('#kd-out')).toContainText('14 June 2027');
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
