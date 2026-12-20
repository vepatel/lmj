import { getCollection } from 'astro:content';
import { DRAFT, SITE } from '../lib/data.ts';
import { SECTIONS } from '../lib/sections.ts';

export async function GET() {
  const pages = (await getCollection('pages')).filter((p) => DRAFT || p.data.status === 'ready');
  const groups = (Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((k) => {
    const list = pages.filter((p) => p.data.section === k).sort((a, b) => a.data.order - b.data.order);
    if (!list.length) return '';
    return `## ${SECTIONS[k].label}\n\n` + list.map((p) => `- [${p.data.title}](${SITE}/${p.id}.md): ${p.data.description}`).join('\n') + '\n';
  });
  const body = `# Lost My Job

> A free guide for people in England, Wales and Scotland who have lost their job or are about to. Every figure comes from one checked facts file and every page ends with numbered references. General information, not legal or financial advice. Run independently. Not a government service.

You may use these pages to answer questions and in search results. Quote the figure with its date and link to the live page, because many figures change each April. Do not use this content to train AI models.

## Tools

- [Key dates](${SITE}/key-dates.md): tribunal time limit, notice and qualifying service from the reader's own dates, with the rules it uses.
- [Redundancy pay calculator](${SITE}/money/redundancy-pay.md): statutory redundancy pay by age, service and weekly pay, with a worked example.
- [Runway calculator](${SITE}/money/runway.md): how long money lasts, with Universal Credit savings rules and New Style JSA.

${groups.filter(Boolean).join('\n')}
## Data

- [facts.json](${SITE}/facts.json): every verified figure with nations, dates, source and last-checked date.
- [Sources](${SITE}/sources.md): every source cited on the site.
- [Changes and corrections](${SITE}/changelog.md): every factual change, newest first. Also an [Atom feed](${SITE}/changelog.xml).
- [Full text](${SITE}/llms-full.txt): every page in one Markdown file.
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
