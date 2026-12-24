// Weekly source check. Run: node scripts/watch-sources.ts [--issues]
// GOV.UK pages: asks the GOV.UK Content API for public_updated_at and compares it with last_checked.
// Other pages: hashes the text of the main part of the page and compares it with the hash from the last run.
//
// What gets an issue (with --issues), unless an open issue already has that title:
// - changed: the GOV.UK page was updated after last_checked, or the page text changed.
// - gone: the page answers 404 or 410.
// - unreachable: the site blocked the check (for example 403) or did not answer, for
//   UNREACHABLE_WEEKS runs in a row. Some sites block automated requests, so a single
//   miss only goes in the run summary.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sources, facts } from '../src/lib/data.ts';
import { createIssue, ensureLabels, openIssueTitles, summary } from './github.ts';
import { pageText } from './page-text.ts';

const STATE = 'data/source-hashes.json';
const UNREACHABLE_WEEKS = 4;
const UA = 'Mozilla/5.0 (compatible; source-check)';

// Raise this when pageText changes, so the next run records new hashes instead of reporting every page.
const METHOD = 2;

type State = Record<string, { hash?: string; url?: string; method?: number; misses?: number }>;
// Older runs stored a plain hash string per source.
const raw: Record<string, unknown> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const stored: State = Object.fromEntries(
  Object.entries(raw).map(([id, v]) => [id, typeof v === 'string' ? { hash: v } : (v as State[string])]),
);
const next: State = structuredClone(stored);

type Finding = { id: string; url: string; kind: 'changed' | 'gone' | 'unreachable'; detail: string };
const findings: Finding[] = [];
const missedThisWeek: { id: string; detail: string; weeks: number }[] = [];

async function get(url: string): Promise<Response> {
  try {
    return await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  } catch {
    // One retry for a dropped connection or a timeout.
    await new Promise((r) => setTimeout(r, 5_000));
    return fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  }
}

async function govukUpdated(url: string): Promise<string | null> {
  const path = new URL(url).pathname;
  for (const p of [path, '/' + path.split('/')[1]]) {
    const r = await get('https://www.gov.uk/api/content' + p);
    if (r.ok) return ((await r.json()) as { public_updated_at?: string }).public_updated_at?.slice(0, 10) ?? null;
  }
  return null;
}

const textHash = (html: string) => createHash('sha256').update(pageText(html)).digest('hex');

function missed(id: string, url: string, detail: string) {
  const weeks = (stored[id]?.misses ?? 0) + 1;
  next[id] = { ...next[id], misses: weeks };
  missedThisWeek.push({ id, detail, weeks });
  if (weeks >= UNREACHABLE_WEEKS) {
    findings.push({ id, url, kind: 'unreachable', detail: `${detail} The check has failed ${weeks} weeks in a row.` });
  }
}

// Sources marked watch: manual block automated checks. The monthly helpline issue lists them instead.
const manual = sources.filter((s) => s.watch === 'manual');

for (const s of sources) {
  if (s.watch === 'manual') continue;
  try {
    if (new URL(s.url).hostname === 'www.gov.uk' && !s.url.includes('/government/')) {
      const updated = await govukUpdated(s.url);
      if (updated && s.last_checked && updated > s.last_checked) {
        findings.push({ id: s.id, url: s.url, kind: 'changed', detail: `GOV.UK public_updated_at is ${updated}, after last_checked ${s.last_checked}.` });
      }
      continue;
    }
    const r = await get(s.url);
    if (r.status === 404 || r.status === 410) {
      findings.push({ id: s.id, url: s.url, kind: 'gone', detail: `The page answers HTTP ${r.status}.` });
      continue;
    }
    if (!r.ok) { missed(s.id, s.url, `The site answered HTTP ${r.status}.`); continue; }
    const h = textHash(await r.text());
    // A new address or a new way of hashing starts a new baseline.
    const before = stored[s.id];
    if (before?.hash && before.method === METHOD && before.url === s.url && before.hash !== h) {
      findings.push({ id: s.id, url: s.url, kind: 'changed', detail: 'The page text changed since the last check.' });
    }
    next[s.id] = { hash: h, url: s.url, method: METHOD, misses: 0 };
  } catch (e) {
    missed(s.id, s.url, `The site did not answer (${e instanceof Error ? e.message : String(e)}).`);
  }
}

writeFileSync(STATE, JSON.stringify(next, null, 2) + '\n');

for (const f of findings) console.log(`${f.kind.padEnd(12)} ${f.id}  ${f.detail}`);
for (const m of missedThisWeek) if (m.weeks < UNREACHABLE_WEEKS) console.log(`not reached  ${m.id}  ${m.detail} (week ${m.weeks} of ${UNREACHABLE_WEEKS})`);
const checked = sources.length - manual.length;
console.log(`watch-sources: ${checked} sources checked, ${findings.length} need a look, ${missedThisWeek.length} not reached this week, ${manual.length} left to the monthly hand check.`);

summary(`## Weekly source check\n\n${checked} sources checked. ${findings.length} need a look. ${manual.length} sources block automated checks and are in the monthly helpline issue.\n`);
if (findings.length) summary(findings.map((f) => `- **${f.kind}** \`${f.id}\`: ${f.detail}`).join('\n') + '\n');
if (missedThisWeek.length) {
  summary(`### Not reached this week\n\nSome sites block automated checks. An issue opens after ${UNREACHABLE_WEEKS} weeks in a row.\n\n` +
    missedThisWeek.map((m) => `- \`${m.id}\`: ${m.detail} Week ${m.weeks}.`).join('\n') + '\n');
}

if (process.argv.includes('--issues') && findings.length) {
  ensureLabels();
  const open = openIssueTitles();
  let failed = 0;
  for (const f of findings) {
    const title = `Source ${f.kind}: ${f.id}`;
    if (open.has(title)) continue;
    const usedBy = facts.filter((x) => x.source === f.id).map((x) => `- \`${x.key}\``).join('\n') || '- none';
    const body = `**URL:** ${f.url}\n**What happened:** ${f.detail}\n\n**Facts that cite this source:**\n${usedBy}\n\nOpen the source, compare it with each fact and statement that cites it, and update \`data/facts.yaml\` and \`data/sources.yaml\`. The owner merges anything that touches legal or money facts.`;
    if (!createIssue(title, body, 'source-changed')) failed++;
  }
  // A job that could not file its issues should fail, so the problem shows in Actions.
  if (failed) process.exit(1);
}
