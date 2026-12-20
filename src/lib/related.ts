// Links to the other pages in the same section, shown at the end of a page.
import { getCollection } from 'astro:content';
import { DRAFT } from './data.ts';
import { SECTIONS, type SectionKey } from './sections.ts';
import { TOOL_PAGES } from './tool-pages.ts';

export type Related = { heading: string; links: { href: string; text: string }[] };

export async function relatedPages(section: SectionKey, path: string): Promise<Related | undefined> {
  if (section === 'about') return undefined;
  const pages = (await getCollection('pages'))
    .filter((p) => p.data.section === section && (DRAFT || p.data.status === 'ready'))
    .sort((a, b) => a.data.order - b.data.order)
    .map((p) => ({ href: `/${p.id}/`, text: p.data.nav }));
  const tools = Object.entries(TOOL_PAGES)
    .filter(([, t]) => (t.sections as SectionKey[]).includes(section))
    .map(([href, t]) => ({ href, text: t.nav }));
  const links = [...tools, ...pages].filter((l) => l.href !== path);
  return links.length ? { heading: SECTIONS[section].more, links } : undefined;
}
