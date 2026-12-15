// Monthly helpline check. Prints a checklist of every helpline, or opens it as a GitHub issue with --issue.
// Run: node scripts/helpline-issue.ts [--issue]
import { readFileSync } from 'node:fs';
import { createIssue, ensureLabels } from './github.ts';
import { parse } from 'yaml';
import { facts, getFact, sources } from '../src/lib/data.ts';
import { longDate } from '../src/lib/facts-core.ts';

type Service = { id: string; name: string; url: string; number: string; hours: string | null; nations: string[]; pages: string[] };
const services = parse(readFileSync('data/services.yaml', 'utf8')) as Service[];
const today = new Date().toISOString().slice(0, 10);

const lines = services.map((s) => {
  const num = getFact(s.number);
  const hours = s.hours ? getFact(s.hours) : null;
  return [
    `- [ ] **${s.name}** (${s.nations.join(', ')})`,
    `  - Number on the site: ${num.value}${hours ? `, ${hours.value}` : ''}`,
    `  - Last checked: ${num.last_checked ? longDate(num.last_checked) : 'never'}`,
    `  - Check at: ${s.url}`,
    `  - Shown on: ${s.pages.join(', ')}`,
  ].join('\n');
});

// Sources whose sites block automated checks: the weekly job skips them, so they are checked by hand here.
const manual = sources.filter((s) => s.watch === 'manual').map((s) => {
  const usedBy = facts.filter((f) => f.source === s.id).map((f) => `\`${f.key}\``).join(', ') || 'statements cited with this source';
  return `- [ ] **${s.publisher}**: ${s.url}\n  - Last checked: ${s.last_checked ? longDate(s.last_checked) : 'never'}\n  - Supports: ${usedBy}`;
});

const title = `Helpline check: ${longDate(today)}`;
const body = `Check each number and its opening hours on the service's own site. Update \`last_checked\` in \`data/facts.yaml\` for each one, and add a changelog entry if anything changed.\n\n${lines.join('\n')}\n` +
  (manual.length ? `\n## Sources that block automated checks\n\nThe weekly source check cannot read these sites. Open each one and confirm it still says what the site cites it for, then update \`last_checked\` in \`data/sources.yaml\`.\n\n${manual.join('\n')}\n` : '');

if (process.argv.includes('--issue')) {
  ensureLabels();
  process.exit(createIssue(title, body, 'helplines') ? 0 : 1);
} else {
  console.log(`# ${title}\n\n${body}`);
}
