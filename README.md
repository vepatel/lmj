# lostmyjob.uk

A free guide for people in England, Wales and Scotland who have lost their job or are about to. Static Astro site, served by Cloudflare Workers static assets with no Worker code.

## Run it locally

Needs Node.js 22 or later.

```
npm install
npm run build
npm run preview    # http://localhost:4321
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Astro dev server. Draft mode: unverified facts show with an "unverified" mark. |
| `npm run build` | The real build: facts gate, copy check, Astro build, Markdown copies, agent files, CSP hashes, internal link check and the 14 KB budget. Draft pages are left out. |
| `npm run build:draft` | Same, but includes draft pages with a banner. |
| `npm run local` | Draft build, then preview on port 4321. |
| `npm test` | Unit tests for the rules (Universal Credit savings, redundancy pay, notice, key dates, runway personas). |
| `npm run test:e2e` | Playwright on the built site: WCAG 2.2 AA (axe), requests, calculator flows, screenshots in light and dark. Set `PW_CHANNEL=chrome` to use an installed browser. |
| `npm run lhci` | Lighthouse CI budgets on `dist/` served with Brotli. Set `CHROME_PATH` locally. |
| `npm run check:facts` | Facts and sources gate, plus the scan for hard-coded figures. |
| `npm run check:copy` | Writing-rules check. |

## How facts work

- `data/facts.yaml` holds every figure, date and rule. `data/sources.yaml` holds every source. `data/services.yaml` lists the helplines for the monthly check.
- A fact is published only with `status: verified`, after its source has been opened and `last_checked` recorded.
- Pages print figures through `<Fact k="...">` and cite statements with `<Cite s="...">`. References are numbered in order of first use.
- Pages have `status: ready` or `status: draft`. Draft pages are only built in draft mode.

## Crawlers and AI

Search engines and AI assistants may crawl, index, quote and link to the site. AI training is not permitted: `robots.txt` sets `ai-train=no` and blocks crawlers that only collect training data.

## GitHub Actions

- `ci.yml`: commit email check, unit tests, build, Playwright, Lighthouse.
- `deploy.yml`: preview version and comment on pull requests, production deploy and IndexNow on `main`. Needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
- `weekly-sources.yml`: GOV.UK Content API and page-hash check, one issue per changed source.
- `monthly-helplines.yml`: an issue listing every helpline to check by hand.

## Licensing

- Code, scripts and workflows: MIT (`LICENSE`).
- Content in `src/content/` and data in `data/`: CC BY 4.0 (`LICENSE-CONTENT`).
- Contains public sector information licensed under the Open Government Licence v3.0.
- The name "Lost My Job" and the domain are not licensed.
- Copies may be out of date. The current version is at https://lostmyjob.uk.
