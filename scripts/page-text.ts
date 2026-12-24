/**
 * The text a page is cited for. Leaves out menus and footers, and the legislation.gov.uk banner,
 * which prints a new "up to date" date and a list of pending changes to the whole Act most days.
 */
export function pageText(html: string): string {
  const main = /<div[^>]*id="viewLegSnippet"[\s\S]*?(?=<div[^>]*id="(?:printOptions|footerNav)")/.exec(html)?.[0]
    ?? /<main[\s\S]*<\/main>/.exec(html)?.[0]
    ?? html;
  return main
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
