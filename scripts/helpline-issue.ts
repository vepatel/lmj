// Monthly helpline check. Prints a checklist of every helpline, or opens it as a GitHub issue with --issue.
// Run: node scripts/helpline-issue.ts [--issue]
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { getFact } from '../src/lib/data.ts';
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

const title = `Helpline check: ${longDate(today)}`;
const body = `Check each number and its opening hours on the service's own site. Update \`last_checked\` in \`data/facts.yaml\` for each one, and add a changelog entry if anything changed.\n\n${lines.join('\n')}\n`;

if (process.argv.includes('--issue')) {
  const r = spawnSync('gh', ['issue', 'create', '--title', title, '--body', body, '--label', 'helplines'], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
} else {
  console.log(`# ${title}\n\n${body}`);
}
