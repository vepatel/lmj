import { getCollection } from 'astro:content';
import { DRAFT, SITE } from '../lib/data.ts';

const TOOL_PAGES: [string, string][] = [
  ['/', '2026-12-10'],
  ['/key-dates/', '2026-12-10'],
  ['/money/runway/', '2026-12-10'],
  ['/sources/', '2026-12-10'],
  ['/changelog/', '2026-12-10'],
];

export async function GET() {
  const pages = (await getCollection('pages')).filter((p) => DRAFT || p.data.status === 'ready');
  const urls = [
    ...TOOL_PAGES,
    ...pages.map((p) => [`/${p.id}/`, p.data.last_checked] as [string, string]),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc><lastmod>${d}</lastmod></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
