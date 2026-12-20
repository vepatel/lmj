// schema.org data for each page. The text comes from the rendered page, so it cannot drift from what readers see.
import type { Source } from './facts-core.ts';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '\u201c', rdquo: '\u201d', times: '\u00d7' };

export function toText(html: string): string {
  return html
    .replace(/<sup class="ref"[\s\S]*?<\/sup>/g, '')
    .replace(/<(script|style|form|noscript|svg)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<\/h3>/g, ': ')
    .replace(/<\/li>\s*<li/g, '; <li')
    .replace(/<\/li>/g, '. ')
    .replace(/<\/(p|h[1-6]|div|dt|dd)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/\s+/g, ' ')
    .replace(/\.\s*;/g, '.')
    .replace(/\.(\s*\.)+/g, '.')
    .trim();
}

export type Question = { question: string; answer: string };

/** The page title with its short answer, and every h2 that is a question with the text under it. */
export function questionsFrom(title: string, body: string): Question[] {
  const out: Question[] = [];
  const short = /<div class="answer">([\s\S]*?)<\/div>/.exec(body)?.[1].replace(/<p class="label">[\s\S]*?<\/p>/, '');
  const lead = short ? toText(short) : '';
  // An instruction for a form ("Enter what you have") is not an answer either.
  if (title.endsWith('?') && lead && !lead.startsWith('Enter ')) out.push({ question: title, answer: lead });
  for (const part of body.split(/<h2\b[^>]*>/).slice(1)) {
    const [heading, rest = ''] = part.split('</h2>');
    const question = toText(heading);
    const answer = toText(rest.split(/<section\b|<\/section>/)[0]);
    // A pointer to another page is not an answer.
    if (question.endsWith('?') && answer && !answer.startsWith('See ')) out.push({ question, answer });
  }
  return out;
}

const place = (name: string) => ({ '@type': 'Place', name });
const LICENCE = 'https://creativecommons.org/licenses/by/4.0/';

type PageInput = {
  site: string; url: string; title: string; description: string; date: string; modified: string; nations: string[];
  kind: 'home' | 'content' | 'tool' | 'info'; sources: Source[]; questions: Question[]; dataset?: boolean;
};

export function structuredData(p: PageInput) {
  const website = { '@type': 'WebSite', '@id': `${p.site}/#website`, name: 'Lost My Job', alternateName: 'lostmyjob.uk', url: `${p.site}/`, inLanguage: 'en-GB' };
  const page = {
    '@type': p.questions.length ? ['WebPage', 'FAQPage'] : 'WebPage',
    '@id': `${p.url}#page`,
    name: p.title,
    description: p.description,
    url: p.url,
    inLanguage: 'en-GB',
    dateModified: p.modified,
    lastReviewed: p.date,
    isAccessibleForFree: true,
    license: LICENCE,
    spatialCoverage: p.nations.map(place),
    isPartOf: { '@id': website['@id'] },
    ...(p.kind === 'home' ? {} : {
      breadcrumb: {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Lost My Job', item: `${p.site}/` },
          { '@type': 'ListItem', position: 2, name: p.title, item: p.url },
        ],
      },
    }),
    ...(p.sources.length ? {
      citation: p.sources.map((s) => ({ '@type': 'CreativeWork', name: s.title.replace(/\*/g, ''), url: s.url, publisher: { '@type': 'Organization', name: s.publisher } })),
    } : {}),
    ...(p.questions.length ? {
      mainEntity: p.questions.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })),
    } : {}),
  };
  const dataset = p.dataset ? [{
    '@type': 'Dataset',
    '@id': `${p.site}/facts.json#dataset`,
    name: 'Redundancy and dismissal figures for England, Wales and Scotland',
    description: 'Every figure, date and rule used on lostmyjob.uk: redundancy pay, notice, tribunal time limits, Universal Credit savings limits and New Style JSA. Each has its source, the dates it applies and the date it was checked.',
    url: p.url,
    license: LICENCE,
    isAccessibleForFree: true,
    dateModified: p.date,
    spatialCoverage: p.nations.map(place),
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${p.site}/facts.json` }],
  }] : [];
  return { '@context': 'https://schema.org', '@graph': [website, page, ...dataset] };
}

/** JSON for a script element. Escapes < so text can never close the element. */
export const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
