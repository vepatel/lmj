// Writing-rules check. Run: node scripts/check-copy.ts
// Scans page prose, interface strings and the changelog for dashes, banned words and phrases,
// ", then", exclamation marks and sentences that start with And, But or Because.
// Exact titles of laws and services go in data/copy-allowlist.txt. A person decides edge cases.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const BANNED_WORDS = [
  'tapestry', 'landscape', 'interplay', 'intricacies', 'nuance', 'nuanced', 'multifaceted', 'dynamics', 'paradigm',
  'delve', 'delves', 'foster', 'fosters', 'garner', 'underscore', 'underscores', 'showcase', 'showcases', 'highlight', 'highlights', 'highlighting',
  'emphasise', 'emphasises', 'align', 'aligns', 'enhance', 'enhances', 'navigate', 'navigating', 'unpack',
  'pivotal', 'crucial', 'vital', 'vibrant', 'intricate', 'profound', 'compelling', 'poignant', 'evocative', 'palpable',
  'seemingly', 'arguably', 'notably', 'importantly', 'ultimately', 'fundamentally', 'inherently', 'undeniably', 'understandably',
  'legacy', 'nestled', 'boasts', 'stunning', 'breathtaking', 'bustling',
  'leverage', 'robust', 'cutting-edge', 'passionate', 'spearheaded', 'thrilled', 'journey', 'game-changer', 'world-class',
  'seamless', 'effortless', 'empower', 'empowers', 'holistic',
  'raw', 'visceral', 'primal', 'bone-deep',
  'familiar', 'usual', 'rhythm', 'routine', 'ritual',
  'something',
];
const BANNED_PHRASES = [
  'a testament to', 'serves as a reminder', 'lasting impact', 'indelible mark', 'deeply rooted', 'plays a vital role',
  'plays a pivotal role', 'plays a crucial role', 'of paramount importance', 'cannot be overstated', 'in the heart of',
  'hanging by a thread', 'the world narrowed', 'everything changed', 'cut through the noise', 'a wave of', 'the weight of',
  'chest tightens', 'breath catches', 'new chapter', 'silver lining', 'blessing in disguise', 'everything happens for a reason',
  "you've got this", "don't worry", ', then', 'not only', "isn't quite", 'hangs in', 'changes everything',
];

const allow = readFileSync('data/copy-allowlist.txt', 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, ext) : ext.test(f) ? [p] : [];
  });
}

/** Strips code, markup and URLs so only reader-facing text is left. */
function prose(file: string, text: string): string {
  let t = text;
  if (file.endsWith('.astro')) {
    // Keep only long one-line strings from the component script: those are reader-facing.
    t = t.replace(/^---[\s\S]*?\n---/, (fm) => (fm.match(/'[^'\n]{12,}'/g) ?? []).filter((s) => / /.test(s) && !/[<>=]/.test(s)).join('\n'));
    t = t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  }
  if (file.endsWith('.ts')) {
    // Only template literals and long string literals are reader-facing.
    t = (t.match(/`[^`]*`|'[^'\n]{16,}'/g) ?? [])
      .filter((s) => /[a-z]{3,} [a-z]{3,}/i.test(s.replace(/\$\{[^}]*\}/g, '')))
      .join('\n').replace(/\$\{[^}]*\}/g, ' X ');
  }
  if (file.endsWith('.yaml')) t = (t.match(/^\s*(title|body):.*$/gm) ?? []).join('\n');
  t = t.replace(/^---[\s\S]*?\n---/, (fm) => (fm.match(/^(title|description|nav):.*$/gm) ?? []).join('\n'));
  t = t.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^{}]*\}/g, ' X ')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[a-z-]+="[^"]*"/g, ' ');
  for (const a of allow) t = t.split(a).join(' ');
  return t;
}

const targets = [
  ...files('src/content/pages', /\.mdx$/),
  ...files('src/pages', /\.astro$/),
  ...files('src/layouts', /\.astro$/),
  ...files('src/components', /\.astro$/),
  ...files('src/islands', /\.ts$/),
  'src/lib/rules/key-dates.ts',
  'src/lib/rules/runway.ts',
  'data/changelog.yaml',
];

const problems: string[] = [];
for (const file of targets) {
  const rel = relative('.', file).replace(/\\/g, '/');
  const text = prose(file, readFileSync(file, 'utf8'));
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const at = `${rel} (text line ${i + 1})`;
    if (/[–—]/.test(line)) problems.push(`${at}: en or em dash. Write "to" for ranges or split the sentence.`);
    if (/\s-\s/.test(line)) problems.push(`${at}: hyphen used as a dash.`);
    if (/!(?!=)/.test(line)) problems.push(`${at}: exclamation mark.`);
    const lower = line.toLowerCase();
    for (const w of BANNED_WORDS) if (new RegExp(`\\b${w}\\b`, 'i').test(line)) problems.push(`${at}: banned word "${w}".`);
    for (const p of BANNED_PHRASES) if (lower.includes(p)) problems.push(`${at}: banned phrase "${p.trim()}".`);
    for (const m of line.matchAll(/(?:^|[.?]\s+)(And|But|Because)\b/g)) problems.push(`${at}: sentence starts with "${m[1]}".`);
  });
}

for (const p of problems) console.error('copy  ' + p);
console.log(`check:copy ${problems.length ? 'failed' : 'passed'}: ${targets.length} files, ${problems.length} problems.`);
process.exit(problems.length ? 1 : 0);
