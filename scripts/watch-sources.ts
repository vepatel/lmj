// Weekly source check. Run: node scripts/watch-sources.ts [--issues]
// GOV.UK pages: asks the GOV.UK Content API for public_updated_at and compares it with last_checked.
// Other pages: hashes the visible text and compares it with data/source-hashes.json.
// With --issues, opens one GitHub issue per changed or broken source, unless an open issue already has that title.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { sources, facts } from '../src/lib/data.ts';

const HASHES = 'data/source-hashes.json';
const stored: Record<string, string> = existsSync(HASHES) ? JSON.parse(readFileSync(HASHES, 'utf8')) : {};
const next: Record<string, string> = { ...stored };
const UA = 'Mozilla/5.0 (compatible; source-check)';

type Finding = { id: string; url: string; kind: 'changed' | 'broken'; detail: string };
const findings: Finding[] = [];

async function govukUpdated(url: string): Promise<string | null> {
  const path = new URL(url).pathname;
  const tries = [path, '/' + path.split('/')[1]];
  for (const p of tries) {
    const r = await fetch('https://www.gov.uk/api/content' + p, { headers: { 'User-Agent': UA } });
    if (r.ok) {
      const j = (await r.json()) as { public_updated_at?: string };
      return j.public_updated_at?.slice(0, 10) ?? null;
    }
  }
  return null;
}

function textHash(html: string): string {
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return createHash('sha256').update(text).digest('hex');
}

for (const s of sources) {
  try {
    if (new URL(s.url).hostname === 'www.gov.uk' && !s.url.includes('/government/')) {
      const updated = await govukUpdated(s.url);
      if (updated && s.last_checked && updated > s.last_checked) {
        findings.push({ id: s.id, url: s.url, kind: 'changed', detail: `GOV.UK public_updated_at is ${updated}, after last_checked ${s.last_checked}.` });
      }
      continue;
    }
    const r = await fetch(s.url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    if (!r.ok) {
      findings.push({ id: s.id, url: s.url, kind: 'broken', detail: `HTTP ${r.status}.` });
      continue;
    }
    const h = textHash(await r.text());
    if (stored[s.id] && stored[s.id] !== h) findings.push({ id: s.id, url: s.url, kind: 'changed', detail: 'The page text changed since the last stored hash.' });
    next[s.id] = h;
  } catch (e) {
    findings.push({ id: s.id, url: s.url, kind: 'broken', detail: String(e) });
  }
}

writeFileSync(HASHES, JSON.stringify(next, null, 2) + '\n');

function openTitles(): Set<string> {
  const r = spawnSync('gh', ['issue', 'list', '--state', 'open', '--limit', '200', '--json', 'title', '--jq', '.[].title'], { encoding: 'utf8' });
  return new Set((r.stdout || '').split('\n').filter(Boolean));
}

for (const f of findings) console.log(`${f.kind.padEnd(8)} ${f.id}  ${f.detail}`);
console.log(`watch-sources: ${sources.length} sources, ${findings.length} need a look.`);

if (process.argv.includes('--issues') && findings.length) {
  const open = openTitles();
  for (const f of findings) {
    const title = `Source ${f.kind}: ${f.id}`;
    if (open.has(title)) continue;
    const usedBy = facts.filter((x) => x.source === f.id).map((x) => `- \`${x.key}\``).join('\n') || '- none';
    const body = `**URL:** ${f.url}\n**What happened:** ${f.detail}\n\n**Facts that cite this source:**\n${usedBy}\n\nOpen the source, compare it with each fact and statement that cites it, and update \`data/facts.yaml\` and \`data/sources.yaml\`. The owner merges anything that touches legal or money facts.`;
    spawnSync('gh', ['issue', 'create', '--title', title, '--body', body, '--label', 'source-changed'], { stdio: 'inherit' });
  }
}
