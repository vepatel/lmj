import { getCollection } from 'astro:content';
import { DRAFT, SITE } from '../lib/data.ts';
import { TOOL_PAGES } from '../lib/tool-pages.ts';


export async function GET() {
  const pages = (await getCollection('pages')).filter((p) => DRAFT || p.data.status === 'ready');
  const urls = [
    ...Object.entries(TOOL_PAGES).map(([path, t]) => [path, [t.lastChecked, t.updated ?? ''].sort().at(-1)!] as [string, string]),
    ...pages.map((p) => [`/${p.id}/`, [p.data.last_checked, p.data.updated ?? ''].sort().at(-1)!] as [string, string]),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc><lastmod>${d}</lastmod></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
