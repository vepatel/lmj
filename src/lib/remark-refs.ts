// Numbers citations in order of first use. Finds <Fact k="..."> and <Cite s="..."> in each MDX page,
// adds n (reference numbers) and mid (marker id) attributes, and stores the ordered source list
// and back-links in the page's frontmatter as refs, backlinks and factsUsed.
import { facts } from './data.ts';
import { pickFact } from './facts-core.ts';

type Node = { type: string; name?: string; attributes?: any[]; children?: Node[] };

function walk(node: Node, fn: (n: Node) => void) {
  fn(node);
  node.children?.forEach((c) => walk(c, fn));
}

function attr(node: Node, name: string): { present: boolean; value: unknown } {
  const a = node.attributes?.find((x) => x.type === 'mdxJsxAttribute' && x.name === name);
  return { present: !!a, value: a?.value };
}

export default function remarkRefs() {
  return (tree: Node, file: any) => {
    const order: string[] = [];
    const backlinks: Record<string, string[]> = {};
    const factsUsed: { key: string; date?: string }[] = [];
    let m = 0;

    walk(tree, (node) => {
      if (node.type !== 'mdxJsxTextElement' && node.type !== 'mdxJsxFlowElement') return;
      if (node.name !== 'Fact' && node.name !== 'Cite') return;

      let ids: string[] = [];
      if (node.name === 'Fact') {
        const key = String(attr(node, 'k').value);
        const date = attr(node, 'date').value as string | undefined;
        factsUsed.push({ key, date });
        const f = pickFact(facts, key, date);
        if (f) ids = [f.source];
      } else {
        ids = String(attr(node, 's').value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      }
      if (attr(node, 'noref').present || ids.length === 0) return;

      const nums = ids.map((id) => {
        let i = order.indexOf(id);
        if (i < 0) { order.push(id); i = order.length - 1; }
        return i + 1;
      });
      const mid = `m${++m}`;
      for (const n of new Set(nums)) (backlinks[n] ??= []).push(mid);
      node.attributes!.push(
        { type: 'mdxJsxAttribute', name: 'n', value: [...new Set(nums)].join(',') },
        { type: 'mdxJsxAttribute', name: 'mid', value: mid },
      );
    });

    file.data.astro ??= {};
    file.data.astro.frontmatter ??= {};
    Object.assign(file.data.astro.frontmatter, { refs: order, backlinks, factsUsed });
  };
}
