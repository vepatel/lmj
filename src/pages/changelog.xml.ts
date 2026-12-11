import { changelog, SITE } from '../lib/data.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function GET() {
  const updated = changelog[0]?.date ?? '2026-12-10';
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Lost My Job: changes and corrections</title>
  <link href="${SITE}/changelog.xml" rel="self"/>
  <link href="${SITE}/changelog/"/>
  <id>${SITE}/changelog/</id>
  <updated>${updated}T00:00:00Z</updated>
  <author><name>Lost My Job</name></author>
${changelog.map((c, i) => `  <entry>
    <title>${esc(c.title)}</title>
    <id>${SITE}/changelog/#${c.date}-${changelog.length - i}</id>
    <link href="${SITE}/changelog/"/>
    <updated>${c.date}T00:00:00Z</updated>
    <summary>${esc(c.body)}</summary>
  </entry>`).join('\n')}
</feed>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } });
}
