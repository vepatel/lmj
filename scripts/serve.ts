// A small static server for dist/ with Brotli and gzip, like Cloudflare serves it.
// Used by Lighthouse CI so the budgets are measured on compressed transfers. Run: node scripts/serve.ts [port]
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const ROOT = 'dist';
const PORT = Number(process.argv[2] || 4340);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

function resolve(url: string): string | null {
  const path = normalize(decodeURIComponent(url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  for (const p of [join(ROOT, path), join(ROOT, path, 'index.html')]) {
    try { if (statSync(p).isFile()) return p; } catch { /* try the next */ }
  }
  return null;
}

createServer((req, res) => {
  const file = resolve(req.url || '/') ?? join(ROOT, '404.html');
  const status = resolve(req.url || '/') ? 200 : 404;
  let body: Buffer = readFileSync(file);
  const headers: Record<string, string> = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' };
  const accept = String(req.headers['accept-encoding'] || '');
  if (accept.includes('br')) { body = brotliCompressSync(body); headers['Content-Encoding'] = 'br'; }
  else if (accept.includes('gzip')) { body = gzipSync(body); headers['Content-Encoding'] = 'gzip'; }
  if (file.includes(`${ROOT}/_astro`) || file.includes(`${ROOT}\\_astro`)) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  res.writeHead(status, headers);
  res.end(body);
}).listen(PORT, () => console.log(`serving dist on http://localhost:${PORT}`));
