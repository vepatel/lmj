// Last build step. Checks what search engines and AI agents read in dist/, and fails the build on a problem:
// titles, descriptions, one h1, canonical and sharing tags, structured data, Markdown copies and links between pages.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://lostmyjob.uk';
const DIST = 'dist';
const problems: string[] = [];
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

const pages = walk(DIST).filter((f) => f.endsWith('index.html')).map((f) => {
  const html = readFileSync(f, 'utf8');
  return { path: f.replace(/\\/g, '/').replace(/^dist/, '').replace(/index\.html$/, ''), html, main: /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? '' };
}).filter((p) => !p.html.includes('name="robots" content="noindex"'));

const linked = new Set(pages.flatMap((p) => [...p.main.matchAll(/href="(\/[^"#?]*)/g)].map((m) => m[1]).filter((l) => l !== p.path)));
const seen = { title: new Map<string, string>(), description: new Map<string, string>() };

for (const { path, html, main } of pages) {
  const bad = (msg: string) => problems.push(`${path} ${msg}`);
  const plain = (s = '') => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const title = plain(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1]);
  const description = plain(/<meta name="description" content="([^"]*)"/.exec(html)?.[1]);
  if (title.length < 15 || title.length > 65) bad(`title is ${title.length} characters, use 15 to 65: ${title}`);
  if (description.length < 60 || description.length > 160) bad(`description is ${description.length} characters, use 60 to 160`);
  for (const [k, v] of [['title', title], ['description', description]] as const) {
    if (seen[k].has(v)) bad(`has the same ${k} as ${seen[k].get(v)}`);
    seen[k].set(v, path);
  }
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) bad('needs exactly one h1');
  if (!html.includes(`<link rel="canonical" href="${SITE}${path}">`)) bad('canonical link is missing or wrong');
  for (const tag of ['og:title', 'og:description', 'og:url', 'og:type']) if (!html.includes(`property="${tag}"`)) bad(`is missing ${tag}`);
  if (path !== '/' && !linked.has(path) && !html.includes('class="crumb')) bad('is not linked from any other page');

  const ld = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  try {
    const page = JSON.parse(ld!)['@graph'].find((n: any) => n['@id'] === `${SITE}${path}#page`);
    if (!page.dateModified || !page.spatialCoverage.length) bad('structured data needs a date and the nations');
    for (const q of page.mainEntity ?? []) {
      const answer: string = q.acceptedAnswer.text;
      if (answer.length < 20 || /<|\[\d|undefined|NaN/.test(answer)) bad(`structured answer looks wrong: "${q.name}": ${answer.slice(0, 80)}`);
    }
  } catch { bad('structured data is missing or not valid JSON'); }

  const file = join(DIST, path === '/' ? 'index.md' : path.replace(/\/$/, '.md'));
  if (!existsSync(file)) { bad('has no Markdown copy'); continue; }
  const md = readFileSync(file, 'utf8');
  if (/Back to where|undefined|\bNaN\b/.test(md)) bad('Markdown copy has screen-only text or a missing value');
  const empty = /^(#{2,3} .+)\n+(?=#{1,2} |Source: )/m.exec(md);
  if (empty) bad(`Markdown copy has a heading with nothing under it: ${empty[1]}`);
  if (/\b\d+ (weeks|days|months|years) (trial|notice)\b|\b1 (weeks|days|months|years)\b/.test(`${main.replace(/<[^>]+>/g, '')}`)) bad('has a figure that does not fit its sentence, such as "4 weeks trial"');
}

// Nothing may load another website before the reader opens a link. It would see their IP address and the page they are on.
for (const f of walk(DIST).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(f, 'utf8');
  const bad = (msg: string) => problems.push(`${f.replace(/\\/g, '/')} ${msg}`);
  for (const [, json] of html.matchAll(/<script type="speculationrules"[^>]*>([\s\S]*?)<\/script>/g)) {
    for (const rule of Object.values(JSON.parse(json)).flat() as { where?: { href_matches?: string; and?: { href_matches?: string }[] } }[]) {
      const own = [rule.where, ...(rule.where?.and ?? [])].some((w) => /^\/(?!\/)/.test(w?.href_matches ?? ''));
      if (!own) bad(`has a preload rule that can reach other websites: ${JSON.stringify(rule)}`);
    }
  }
  if (/<link[^>]+rel="(?:preconnect|dns-prefetch|prefetch|preload|prerender)"[^>]*href="(?:https?:)?\/\//.test(html)) bad('has a link tag that contacts another website');
}

for (const p of problems) console.error('output  ' + p);
console.log(`check:output ${problems.length ? 'failed' : 'passed'}: ${pages.length} pages, ${problems.length} problems.`);
process.exit(problems.length ? 1 : 0);
