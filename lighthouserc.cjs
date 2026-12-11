// Lighthouse CI budgets. Run after npm run build: npx lhci autorun
// Pages come from the sitemap, so noindex pages (404, style guide) are left out.
const { readFileSync } = require('node:fs');

const PORT = 4340;
const sitemap = readFileSync('dist/sitemap.xml', 'utf8');
const urls = [...sitemap.matchAll(/<loc>https:\/\/lostmyjob\.uk([^<]*)<\/loc>/g)].map((m) => `http://localhost:${PORT}${m[1]}`);

module.exports = {
  ci: {
    collect: {
      // Serves dist/ with Brotli, as Cloudflare does, so transfer sizes match production.
      startServerCommand: `node scripts/serve.ts ${PORT}`,
      startServerReadyPattern: 'serving dist',
      url: urls,
      numberOfRuns: 1,
      settings: { chromeFlags: '--headless=new --no-sandbox' },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 1000 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0 }],
        'resource-summary:third-party:count': ['error', { maxNumericValue: 0 }],
        'resource-summary:script:size': ['error', { maxNumericValue: 15360 }],
        'resource-summary:font:count': ['error', { maxNumericValue: 0 }],
        'resource-summary:image:count': ['error', { maxNumericValue: 0 }],
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['warn', { minScore: 0.95 }],
        // Canonical URLs point at lostmyjob.uk, so the local SEO score is lower than in production.
        'categories:seo': ['warn', { minScore: 0.9 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
