import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const DIST = path.resolve('dist');
const PREFIX = '/stillwater/';

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (!url.pathname.startsWith(PREFIX)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const rel = url.pathname.slice(PREFIX.length) || 'index.html';
  const filePath = path.join(DIST, rel);
  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200);
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}${PREFIX}`;

const missing = [];
try {
  const htmlRes = await fetch(base);
  if (!htmlRes.ok) throw new Error(`GET ${base} -> ${htmlRes.status}`);
  const html = await htmlRes.text();

  const refs = new Set();
  for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
    const raw = m[1];
    if (
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('data:') ||
      raw.startsWith('#')
    ) {
      continue;
    }
    refs.add(new URL(raw, base).href);
  }

  for (const href of refs) {
    const r = await fetch(href);
    if (!r.ok) missing.push(`${r.status} ${href}`);
    if (href.endsWith('.webmanifest') && r.ok) {
      const manifest = await r.json();
      for (const icon of manifest.icons ?? []) {
        const iconHref = new URL(icon.src, href).href;
        const ir = await fetch(iconHref);
        if (!ir.ok) missing.push(`${ir.status} ${iconHref}`);
      }
    }
  }
} finally {
  server.close();
}

if (missing.length > 0) {
  console.error(`Subpath smoke check failed:\n${missing.join('\n')}`);
  process.exit(1);
}
console.log('Subpath smoke check passed: 0 missing assets under /stillwater/');
