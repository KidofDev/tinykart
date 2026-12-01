#!/usr/bin/env node
// Copie générée de `packages/timing-core` et `packages/trace-format` dans `_shared/vendor/`.
//
// Pourquoi : `supabase functions deploy --use-api` embarque bien des imports hors de
// `supabase/functions`, mais Deno exige des extensions explicites (`./types.ts`) alors que
// les paquets de l'app importent sans extension (`./types`). On copie donc les sources en
// réécrivant les imports relatifs, plutôt que d'activer `--unstable-sloppy-imports`.
//
//   node supabase/functions/_shared/sync-vendor.mjs           écrit la copie
//   node supabase/functions/_shared/sync-vendor.mjs --check   échoue si la copie a dérivé (CI)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..', '..');
const check = process.argv.includes('--check');

const PACKAGES = [
  { name: 'timing-core', src: join(root, 'packages', 'timing-core', 'src') },
  { name: 'trace-format', src: join(root, 'packages', 'trace-format', 'src') },
];

const BANNER = (pkg) =>
  `// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/${pkg}/src — ne pas modifier.\n`;

/** `from './x'` → `from './x.ts'` (les imports de paquets nus ne sont pas touchés). */
export function rewriteImports(source) {
  return source.replace(
    /(\bfrom\s+|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"]*?)\2/g,
    (m, pre, quote, spec) =>
      /\.(ts|js|json)$/.test(spec) ? m : `${pre}${quote}${spec}.ts${quote}`,
  );
}

function expected() {
  const files = new Map();
  for (const pkg of PACKAGES) {
    for (const entry of readdirSync(pkg.src, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.ts')) continue;
      const text = readFileSync(join(pkg.src, entry.name), 'utf8');
      files.set(
        join(here, 'vendor', pkg.name, entry.name),
        BANNER(pkg.name) + rewriteImports(text.replace(/\r\n/g, '\n')),
      );
    }
  }
  return files;
}

function actualFiles() {
  const found = [];
  for (const pkg of PACKAGES) {
    const dir = join(here, 'vendor', pkg.name);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) found.push(join(dir, name));
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = expected();
  if (check) {
    const problems = [];
    for (const [path, text] of want) {
      if (!existsSync(path)) problems.push(`manquant : ${path}`);
      else if (readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== text) {
        problems.push(`périmé : ${path}`);
      }
    }
    for (const path of actualFiles()) if (!want.has(path)) problems.push(`en trop : ${path}`);
    if (problems.length > 0) {
      console.error(problems.join('\n'));
      console.error('Relancer : node supabase/functions/_shared/sync-vendor.mjs');
      process.exit(1);
    }
    console.log(`vendor à jour (${want.size} fichiers)`);
  } else {
    for (const pkg of PACKAGES)
      rmSync(join(here, 'vendor', pkg.name), { recursive: true, force: true });
    for (const [path, text] of want) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
    console.log(`vendor écrit (${want.size} fichiers)`);
  }
}
