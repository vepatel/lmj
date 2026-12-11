// Tells IndexNow search engines about every URL in the sitemap after a production deploy.
// Run: node scripts/indexnow.ts (after npm run build)
import { readFileSync, readdirSync } from 'node:fs';

const HOST = 'lostmyjob.uk';
const keyFile = readdirSync('public').find((f) => /^[a-f0-9]{32}\.txt$/.test(f));
if (!keyFile) { console.error('No IndexNow key file in public/.'); process.exit(1); }
const key = keyFile.replace('.txt', '');
const urls = [...readFileSync('dist/sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList: urls }),
});
console.log(`IndexNow: ${urls.length} URLs, HTTP ${r.status}.`);
