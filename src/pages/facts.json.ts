import { publishableFacts, getSource, SITE } from '../lib/data.ts';
import { formatFact } from '../lib/facts-core.ts';

export function GET() {
  const facts = publishableFacts().map((f) => {
    const s = getSource(f.source);
    return {
      key: f.key,
      value: f.value,
      text: formatFact(f),
      unit: f.unit,
      ...(f.display ? { display: f.display } : {}),
      nations: f.nations,
      effective_from: f.effective_from,
      effective_to: f.effective_to,
      status: f.status,
      last_checked: f.last_checked,
      source: { id: s.id, publisher: s.publisher, title: s.title.replace(/\*/g, ''), url: s.url },
    };
  });
  const body = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Lost My Job facts',
    description: 'Every figure, date and rule used on lostmyjob.uk, with its source and the date it was checked.',
    url: SITE + '/facts.json',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    spatialCoverage: ['England', 'Wales', 'Scotland'],
    dateModified: facts.map((f) => f.last_checked).filter(Boolean).sort().at(-1),
    facts,
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
