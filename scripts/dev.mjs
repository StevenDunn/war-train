#!/usr/bin/env node
/**
 * Local dev server for War Train. Serves dist/ on port 5173 (or PORT env).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { buildProject } from './build.mjs';

const PORT = Number(process.env.PORT ?? 5173);
const DIST_DIR = path.join(process.cwd(), 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const { tsCount } = buildProject();
console.log(`[dev] Built ${tsCount} TypeScript modules into dist/`);

const server = http.createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0];
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[dev] War Train running at http://localhost:${PORT}`);
});
