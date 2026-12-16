#!/usr/bin/env node
/**
 * Zero-dependency build script using Node 22's built-in stripTypeScriptTypes.
 * Compiles src/**\/*.ts -> dist/src/**\/*.js with browser-ready ES module specifiers
 * and emits dist/index.html and dist/src/styles/theme.css.
 */
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

export function buildProject() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const files = walk(SRC_DIR);
  let tsCount = 0;

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    if (file.endsWith('.ts')) {
      const source = fs.readFileSync(file, 'utf8');
      const stripped = stripTypeScriptTypes(source, { mode: 'strip' });
      // Rewrite relative .ts import/export specifiers to .js for browser ESM
      const jsCode = stripped.replace(
        /(from\s+['"]\.\.?\/[^'"]+)\.ts(['"])/g,
        '$1.js$2',
      );
      const outPath = path.join(DIST_DIR, rel.replace(/\.ts$/, '.js'));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, jsCode, 'utf8');
      tsCount += 1;
    } else {
      const outPath = path.join(DIST_DIR, rel);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.copyFileSync(file, outPath);
    }
  }

  // Transform index.html entry script from /src/main.ts -> ./src/main.js
  const indexHtml = fs
    .readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    .replace(/src="\/src\/main\.ts"/g, 'src="./src/main.js"');
  fs.writeFileSync(path.join(DIST_DIR, 'index.html'), indexHtml, 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');

  return { tsCount };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { tsCount } = buildProject();
  console.log(`[build] Compiled ${tsCount} TypeScript modules into dist/`);
}
