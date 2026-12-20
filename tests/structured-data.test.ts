import { describe, expect, it } from 'vitest';
import { questionsFrom, scriptJson, toText } from '../src/lib/structured-data.ts';

const body = `<div class="answer"><p class="label">Short answer</p><p>Yes, after <span class="fig">2 years</span><sup class="ref" id="m1">[<a href="#ref-1">1</a>]</sup>.</p></div>
<section class="steps"><h2 id="steps-h">What to do now</h2><ol><li>Step.</li></ol></section>
<h2 id="a">Can I claim &amp; when?</h2><p>Within 6 months.</p><ul><li>One.</li><li>Two.</li></ul>
<h2>Not a question</h2><p>Ignored.</p>
<section class="notyou"><h2>If this doesn&#39;t fit you</h2><p>Ignored.</p></section>`;

describe('structured data', () => {
  it('takes the title, the short answer and question headings from the page', () => {
    expect(questionsFrom('Will I get it?', body)).toEqual([
      { question: 'Will I get it?', answer: 'Yes, after 2 years.' },
      { question: 'Can I claim & when?', answer: 'Within 6 months. One. Two.' },
    ]);
  });
  it('separates list items and leaves out headings that only link elsewhere', () => {
    expect(questionsFrom('x', '<h2>How much?</h2><ul><li>half a week under 22</li><li>1 week from 22</li></ul><p>Capped.</p><h2>Is it taxed?</h2><p>See tax.</p>')).toEqual([
      { question: 'How much?', answer: 'half a week under 22; 1 week from 22. Capped.' },
    ]);
  });
  it('leaves out the title when it is not a question', () => {
    expect(questionsFrom('Privacy', body)).toHaveLength(1);
  });
  it('drops citation numbers and forms, and decodes entities', () => {
    expect(toText('<p>Pay is \u00a3751<sup class="ref">[<a href="#ref-2">2</a>]</sup> a week&#39;s cap.</p><form><label>Name</label></form>')).toBe("Pay is \u00a3751 a week's cap.");
  });
  it('cannot close its own script element', () => {
    expect(scriptJson({ a: '</script>' })).not.toContain('<');
  });
});
