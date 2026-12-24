// HTML for citation markers and reference entries. Shared by components, the sources page and tests.
import type { Source } from './facts-core.ts';
import { longDate } from './facts-core.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function markerHtml(n: string, mid?: string): string {
  const links = n.split(',').map((x) => `<a href="#ref-${x}">${x}</a>`).join(', ');
  return `<sup class="ref"${mid ? ` id="${mid}"` : ''}>[${links}]</sup>`;
}

/** Title in quotes, or in italics for Acts and orders written as *Act*, section n. */
function titleHtml(t: string): string {
  if (t.startsWith('*')) return esc(t).replace(/\*([^*]+)\*/g, '<i>$1</i>');
  return `&ldquo;${esc(t)}${/[?!.]$/.test(t) ? '' : '.'}&rdquo;`;
}

/** The address with a place to break after each slash, so a year or section number stays in one piece. */
function urlHtml(url: string): string {
  return esc(url).replace(/([^/:])\/(?=.)/g, '$1/<wbr>');
}

/** Publisher. Title. URL. Updated date if shown. Checked date. */
export function referenceHtml(s: Source): string {
  const parts = [
    `${esc(s.publisher)}.`,
    s.title.startsWith('*') ? `${titleHtml(s.title)}.` : titleHtml(s.title),
    `<a href="${esc(s.url)}">${urlHtml(s.url)}</a>.`,
  ];
  if (s.page_updated) parts.push(`Updated ${longDate(s.page_updated)}.`);
  parts.push(s.last_checked ? `Checked ${longDate(s.last_checked)}.` : 'Not yet checked.');
  return parts.join(' ');
}
