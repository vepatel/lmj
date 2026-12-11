// Build gate for facts and sources. Run: node scripts/check-facts.ts [--draft]
// Fails the build when:
//  - a fact or source is malformed, or a fact cites a source that does not exist
//  - a page cites a fact or source that does not exist
//  - a ready page uses a fact or source that is not verified (in --draft these are warnings)
//  - a page uses a fact with no current entry (past its effective_to)
//  - a figure appears as plain text in a page instead of through <Fact>
//  - a rule or calculator hard-codes a figure that lives in facts.yaml
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import { facts, sources, sourceById } from '../src/lib/data.ts';
import { pickFact } from '../src/lib/facts-core.ts';

const draft = process.argv.includes('--draft');
const errors: string[] = [];
const warnings: string[] = [];
const today = new Date().toISOString().slice(0, 10);

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, ext) : ext.test(f) ? [p] : [];
  });
}

// 1. The data files themselves
const STATUSES = ['verified', 'to_verify', 'disputed'];
const isDate = (v: unknown) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(v));
for (const f of facts) {
  const where = `facts.yaml ${f.key}`;
  if (!f.key || f.value === undefined || !f.unit) errors.push(`${where}: needs key, value and unit`);
  if (!STATUSES.includes(f.status)) errors.push(`${where}: status must be one of ${STATUSES.join(', ')}`);
  if (!sourceById.has(f.source)) errors.push(`${where}: source ${f.source} is not in sources.yaml`);
  if (!isDate(f.effective_from) || !isDate(f.effective_to)) errors.push(`${where}: effective dates must be YYYY-MM-DD or null`);
  if (f.status === 'verified' && !f.last_checked) errors.push(`${where}: verified facts need last_checked`);
  if (f.status === 'verified' && sourceById.get(f.source)?.status !== 'verified') errors.push(`${where}: verified fact cites an unchecked source`);
}
const seen = new Set<string>();
for (const s of sources) {
  if (seen.has(s.id)) errors.push(`sources.yaml: duplicate id ${s.id}`);
  seen.add(s.id);
  if (!/^https:\/\//.test(s.url)) errors.push(`sources.yaml ${s.id}: url must be https`);
  if (s.status === 'verified' && !s.last_checked) errors.push(`sources.yaml ${s.id}: verified sources need last_checked`);
}

// Helplines listed for the monthly check must point at real facts.
const services = parse(readFileSync('data/services.yaml', 'utf8')) as { id: string; number: string; hours: string | null }[];
for (const s of services) {
  for (const k of [s.number, s.hours].filter(Boolean) as string[]) {
    if (!facts.some((f) => f.key === k)) errors.push(`services.yaml ${s.id}: unknown fact ${k}`);
  }
}

// 2. Pages
const pagesDir = 'src/content/pages';
const astroPages = files('src/pages', /\.astro$/);
const pageFiles = [...files(pagesDir, /\.mdx$/), ...astroPages];
const FACT = /<Fact\b([^>]*)\/?>/g;
const CITE = /<Cite\b[^>]*\bs=["'{]([^"'}]+)["'}]/g;
const attr = (s: string, name: string) => new RegExp(`\\b${name}=["']([^"']+)["']`).exec(s)?.[1];

let readyCount = 0;
let draftCount = 0;
for (const file of pageFiles) {
  const rel = relative('.', file).replace(/\\/g, '/');
  const text = readFileSync(file, 'utf8');
  let status = 'ready';
  let body = text;
  if (file.endsWith('.mdx')) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!m) { errors.push(`${rel}: missing frontmatter`); continue; }
    const fm = parse(m[1]) ?? {};
    for (const k of ['title', 'description', 'applies_to', 'last_checked', 'review_by', 'sources', 'status']) {
      if (fm[k] === undefined) errors.push(`${rel}: frontmatter needs ${k}`);
    }
    status = fm.status;
    body = text.slice(m[0].length);
    for (const id of fm.sources ?? []) if (!sourceById.has(id)) errors.push(`${rel}: frontmatter source ${id} does not exist`);
    const cited = [...body.matchAll(CITE)].length + [...body.matchAll(FACT)].length + (fm.sources?.length ?? 0);
    if (fm.kind !== 'info' && cited === 0) errors.push(`${rel}: a content page needs at least one source`);
    if (String(fm.review_by) < today) warnings.push(`${rel}: past review_by (${fm.review_by}), shows the out-of-date banner`);
    for (const id of fm.sources ?? []) {
      if (status === 'ready' && sourceById.get(id)?.status !== 'verified') {
        (draft ? warnings : errors).push(`${rel}: ready page lists unchecked source ${id}`);
      }
    }
  }
  if (status === 'draft') draftCount++; else readyCount++;

  // Problems on a draft page are warnings: draft pages are left out of the real build.
  const gate = status === 'ready' && !draft ? errors : warnings;

  for (const m of body.matchAll(FACT)) {
    const key = attr(m[1], 'k');
    const date = attr(m[1], 'date');
    if (!key) continue;
    if (!facts.some((f) => f.key === key)) { errors.push(`${rel}: unknown fact ${key}`); continue; }
    const f = pickFact(facts, key, date);
    if (!f) { errors.push(`${rel}: no entry of ${key} for ${date ?? 'today'}`); continue; }
    if (!date && f.effective_to && f.effective_to < today) errors.push(`${rel}: ${key} ended on ${f.effective_to} but is still used`);
    if (f.status !== 'verified') gate.push(`${rel}: uses ${f.status} fact ${key}`);
  }
  for (const m of body.matchAll(CITE)) {
    for (const id of m[1].split(',').map((s) => s.trim())) {
      if (id.startsWith('c.')) continue; // expression, checked at render
      const s = sourceById.get(id);
      if (!s) errors.push(`${rel}: unknown source ${id}`);
      else if (s.status !== 'verified') gate.push(`${rel}: cites unchecked source ${id}`);
    }
  }

  // Plain-text figures: pound amounts in page prose must come through <Fact>.
  if (file.endsWith('.mdx')) {
    const prose = body.replace(FACT, '').replace(/<[^>]+>/g, '').replace(/\]\([^)]*\)/g, ']');
    for (const m of prose.matchAll(/£\s?\d[\d,.]*/g)) errors.push(`${rel}: hard-coded figure "${m[0]}". Use <Fact>.`);
    for (const m of prose.matchAll(/\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g)) {
      errors.push(`${rel}: hard-coded date "${m[0]}". Use <Fact>.`);
    }
  }
}

// 3. Rules and calculators must read every figure from facts, never hard-code one.
// 100 is left out because code multiplies by 100 to convert pounds to pence and to make percentages.
const numeric = [...new Set(facts.map((f) => f.value).filter((v): v is number => typeof v === 'number' && v >= 13 && v !== 100))];
for (const file of [...files('src/lib/rules', /\.ts$/), ...files('src/islands', /\.ts$/)]) {
  const rel = relative('.', file).replace(/\\/g, '/');
  const code = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/'[^']*'|`[^`]*`/g, "''");
  for (const n of numeric) {
    if (new RegExp(`(?<![\\w.])${String(n).replace('.', '\\.')}(?![\\w.])`).test(code)) {
      errors.push(`${rel}: the number ${n} is a fact in facts.yaml. Read it through the facts lookup.`);
    }
  }
}

for (const w of warnings) console.warn('warn  ' + w);
for (const e of errors) console.error('error ' + e);
const verified = facts.filter((f) => f.status === 'verified').length;
console.log(`check:facts ${errors.length ? 'failed' : 'passed'}: ${verified} of ${facts.length} facts verified, ${readyCount} ready and ${draftCount} draft pages, ${errors.length} errors, ${warnings.length} warnings${draft ? ' (draft mode)' : ''}.`);
process.exit(errors.length ? 1 : 0);
