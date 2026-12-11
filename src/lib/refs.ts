// Citation numbering for .astro pages (MDX pages are numbered by remark-refs at compile time).
// Numbers are given on first use. The layout renders the page body before it reads the list.
export class Refs {
  order: string[] = [];
  backlinks: Record<string, string[]> = {};
  private m = 0;

  constructor(private prefix = 'a') {}

  mark(ids: string[]): { n: string; mid: string } {
    const nums = ids.map((id) => {
      let i = this.order.indexOf(id);
      if (i < 0) { this.order.push(id); i = this.order.length - 1; }
      return i + 1;
    });
    const mid = `${this.prefix}${++this.m}`;
    for (const n of new Set(nums)) (this.backlinks[n] ??= []).push(mid);
    return { n: [...new Set(nums)].join(','), mid };
  }
}
