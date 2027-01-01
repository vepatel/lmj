// Runs after astro build. Writes:
//  - a Markdown copy of every page next to it (/money/runway/ -> /money/runway.md, / -> /index.md)
//  - llms-full.txt, every page in one Markdown file
//  - _headers, with the Content-Security-Policy hashes of the inline styles and speculation rules
//  - a size report against the 14 KB compressed budget for content pages
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import TurndownService from 'turndown';

const DIST = 'dist';
const SITE = 'https://lostmyjob.uk';

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, ext) : ext.test(f) ? [p] : [];
  });
}

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
td.remove(['script', 'style', 'form', 'noscript', 'button']);
// Reference markers as plain [n].
td.addRule('refmarker', {
  filter: (node) => node.nodeName === 'SUP' && (node as HTMLElement).className === 'ref',
  replacement: (_c, node) => '[' + ((node as HTMLElement).textContent ?? '').replace(/[\[\]]/g, '') + ']',
});
td.addRule('absolute-links', {
  filter: (node) => node.nodeName === 'A' && !!(node as HTMLElement).getAttribute('href'),
  replacement: (content, node) => {
    let href = (node as HTMLElement).getAttribute('href')!;
    if (href.startsWith('#')) return content;
    if (href.startsWith('/')) href = SITE + href;
    return content === href ? `<${href}>` : `[${content}](${href})`;
  },
});
// Rules added later are tried first, so these win over the general link rule.
td.addRule('backlinks', {
  filter: (node) => node.nodeName === 'A' && (node as HTMLElement).className === 'back',
  replacement: () => '',
});
td.addRule('link-blocks', {
  filter: (node) => node.nodeName === 'A' && (node as HTMLElement).className === 'block',
  replacement: (_c, node) => {
    const el = node as HTMLElement;
    const name = el.querySelector('strong')?.textContent ?? '';
    return `\n- [${name}](${SITE}${el.getAttribute('href')}): ${(el.textContent ?? '').slice(name.length).trim()}\n`;
  },
});
td.addRule('labels', {
  filter: (node) => node.nodeName === 'P' && (node as HTMLElement).className === 'label',
  replacement: (content) => `\n\n**${content}**\n\n`,
});
// data-md="skip" leaves screen-only parts out. Any other value replaces the element, for example a form.
td.addRule('data-md', {
  filter: (node) => !!(node as HTMLElement).getAttribute?.('data-md'),
  replacement: (_c, node) => {
    const text = (node as HTMLElement).getAttribute('data-md')!;
    return text === 'skip' ? '' : `\n\n${text}\n\n`;
  },
});

const styleHashes = new Set<string>();
const scriptHashes = new Set<string>();
let attrStyles = false;
const sha = (s: string) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

type Page = { path: string; title: string; md: string; gz: number; js: boolean };
const pages: Page[] = [];

/** Static chunk dependencies of a built module script, so the browser fetches them in parallel instead of a waterfall. */
function moduleDeps(entryHref: string, seen = new Set<string>()): string[] {
  const file = join(DIST, entryHref);
  let code = '';
  try { code = readFileSync(file, 'utf8'); } catch { return []; }
  for (const m of code.matchAll(/\b(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) {
    const dep = `/_astro/${m[1]}`;
    if (!seen.has(dep)) { seen.add(dep); moduleDeps(dep, seen); }
  }
  return [...seen];
}

for (const file of files(DIST, /^index\.html$/)) {
  let html = readFileSync(file, 'utf8');
  const deps = [...new Set([...html.matchAll(/<script type="module" src="(\/_astro\/[^"]+\.js)">/g)].flatMap((m) => moduleDeps(m[1])))];
  if (deps.length) {
    const links = deps.map((d) => `<link rel="modulepreload" href="${d}">`).join('');
    html = html.replace('</head>', `${links}</head>`);
    writeFileSync(file, html);
  }
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) styleHashes.add(sha(m[1]));
  for (const m of html.matchAll(/<script type="speculationrules"[^>]*>([\s\S]*?)<\/script>/g)) scriptHashes.add(sha(m[1]));
  for (const m of html.matchAll(/style="([^"]*)"/g)) { styleHashes.add(sha(m[1])); attrStyles = true; }

  const rel = relative(DIST, dirname(file)).replace(/\\/g, '/');
  const path = rel ? `/${rel}/` : '/';
  const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]+>/g, '') ?? '';
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const main = (/<main[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? '')
    .replace(/<p class="crumb[^"]*">[\s\S]*?<\/p>/, '')
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '');
  const body = td.turndown(main)
    .replace(/[ \t]+$/gm, '')
    .replace(/^- +/gm, '- ')
    .replace(/^(\d+)\. +/gm, '$1. ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const ld = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  const about = ld ? JSON.parse(ld)['@graph'].find((n: any) => n['@id'].endsWith('#page')) : {};
  const nations = (about.spatialCoverage ?? []).map((n: any) => n.name).join(', ');
  const md = `---\ntitle: ${JSON.stringify(about.name ?? title)}\nurl: ${SITE}${path}\nlast_checked: ${about.lastReviewed}\napplies_to: ${nations}\ndescription: ${JSON.stringify(desc.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'))}\nlicence: CC BY 4.0\n---\n\n# ${title}\n\n${body}\n\nSource: ${SITE}${path}. General information for England, Wales and Scotland, not legal or financial advice.\n`;
  const mdFile = path === '/' ? join(DIST, 'index.md') : join(DIST, rel + '.md');
  mkdirSync(dirname(mdFile), { recursive: true });
  writeFileSync(mdFile, md);
  if (rel !== '404' && rel !== 'style-guide') pages.push({ path, title, md, gz: gzipSync(html).length, js: /<script type="module"/.test(html) });
}

// Internal link check: every same-site link must point at a built file.
const broken: string[] = [];
const exists = (p: string) => {
  const clean = decodeURIComponent(p.split('#')[0].split('?')[0]);
  if (clean === '' ) return true;
  const target = join(DIST, clean);
  try { return statSync(target).isFile() || statSync(join(target, 'index.html')).isFile(); } catch { return false; }
};
for (const file of files(DIST, /\.html$/)) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    if (!exists(m[1])) broken.push(`${relative(DIST, file).replace(/\\/g, '/')} -> ${m[1]}`);
  }
}

// llms-full.txt
pages.sort((a, b) => a.path.localeCompare(b.path));
writeFileSync(join(DIST, 'llms-full.txt'),
  `# Lost My Job: full text\n\n> Every page of ${SITE} in Markdown. Many figures change each April: check the live page before quoting.\n\n` +
  pages.map((p) => p.md).join('\n\n---\n\n'));

// _headers with CSP hashes
const headers = readFileSync(join(DIST, '_headers'), 'utf8')
  .replace('__STYLE_HASHES__', [...styleHashes].join(' ') + (attrStyles ? " 'unsafe-hashes'" : ''))
  .replace('__SCRIPT_HASHES__', [...scriptHashes].join(' '));
writeFileSync(join(DIST, '_headers'), headers);

// Budget report
const BUDGET = 14 * 1024;
let over = 0;
for (const p of pages) {
  const flag = !p.js && p.gz > BUDGET ? '  OVER 14 KB' : '';
  if (flag) over++;
  console.log(`${(p.gz / 1024).toFixed(1).padStart(5)} KB gz  ${p.js ? 'js ' : '   '} ${p.path}${flag}`);
}
console.log(`gen-agent-files: ${pages.length} pages, Markdown copies and llms-full.txt written, ${styleHashes.size} style hashes in _headers.`);
for (const b of broken) console.error('broken link ' + b);
console.log(`link check: ${broken.length} broken internal links.`);
if (over) console.error(`${over} content pages over the 14 KB budget.`);
if (over || broken.length) process.exit(1);
