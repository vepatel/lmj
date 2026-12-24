// Pages written as .astro files, which have no frontmatter. One place for their dates and names,
// so the page, the sitemap and the links between pages cannot disagree.
import { changelog, sources } from './data.ts';
import type { SectionKey } from './sections.ts';

type ToolPage = { nav: string; sections: SectionKey[]; lastChecked: string; reviewBy: string; updated?: string };
const newest = (dates: (string | null)[]) => dates.filter((d): d is string => !!d).sort().at(-1)!;

export const TOOL_PAGES: Record<string, ToolPage> = {
  '/': { nav: 'Home', sections: [], lastChecked: '2026-12-19', reviewBy: '2027-04-05', updated: '2026-12-24' },
  '/key-dates/': { nav: 'Key dates', sections: ['start', 'rights'], lastChecked: '2026-12-20', reviewBy: '2027-01-31', updated: '2026-12-24' },
  '/money/runway/': { nav: 'Runway calculator', sections: ['start', 'money'], lastChecked: '2026-12-19', reviewBy: '2027-04-05', updated: '2026-12-24' },
  '/sources/': { nav: 'Sources', sections: [], lastChecked: newest(sources.map((s) => s.last_checked)), reviewBy: '2027-04-05' },
  '/changelog/': { nav: 'Changes and corrections', sections: [], lastChecked: changelog[0].date, reviewBy: '2027-04-05' },
};
