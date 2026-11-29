/** FR / EN parity of the app's namespaces + every literal `ns:key` used in features exists. */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { resources } from '@/i18n';

const OWN = ['onboarding', 'live', 'sessions', 'analysis', 'tracks', 'settings', 'share'] as const;

type Tree = { [k: string]: string | Tree };

function keys(o: Tree, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`),
  );
}

function has(o: Tree, key: string): boolean {
  let cur: string | Tree | undefined = o;
  for (const part of key.split('.')) {
    if (!cur || typeof cur === 'string') return false;
    cur = cur[part];
  }
  if (typeof cur === 'string') return true;
  // plural forms
  const last = key.split('.').pop()!;
  const parent = key.split('.').slice(0, -1).join('.');
  let p: string | Tree | undefined = o;
  for (const part of parent ? parent.split('.') : [])
    p = typeof p === 'object' ? p[part] : undefined;
  return typeof p === 'object' && (`${last}_one` in p || `${last}_other` in p);
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('i18n', () => {
  it.each(OWN)('namespace %s has the same keys in fr and en', (ns) => {
    const fr = keys(resources.fr[ns] as unknown as Tree).sort();
    const en = keys(resources.en[ns] as unknown as Tree).sort();
    expect(fr.length).toBeGreaterThan(0);
    expect(en).toEqual(fr);
  });

  it('every literal ns:key used by the app exists in fr and en', () => {
    const root = path.resolve(__dirname, '..', '..');
    const files = [...walk(path.join(root, 'features')), ...walk(path.join(root, 'app'))];
    const missing: string[] = [];
    const re = /\bt\(\s*'([a-z]+):([A-Za-z0-9_.]+)'/g;
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      // unprefixed keys resolve against the first namespace given to useTranslation
      const nsDecl = /useTranslation\(\s*\[?\s*'([a-z]+)'/.exec(src)?.[1];
      if (nsDecl) {
        for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'/g)) {
          const key = m[1]!;
          for (const lang of ['fr', 'en'] as const) {
            const bundle = (resources[lang] as Record<string, unknown>)[nsDecl] as Tree | undefined;
            if (!bundle || !has(bundle, key))
              missing.push(`${lang}:${nsDecl}:${key} (${path.basename(f)})`);
          }
        }
      }
      for (const m of src.matchAll(re)) {
        const [, ns, key] = m as unknown as [string, string, string];
        for (const lang of ['fr', 'en'] as const) {
          const bundle = (resources[lang] as Record<string, unknown>)[ns] as Tree | undefined;
          if (!bundle || !has(bundle, key))
            missing.push(`${lang}:${ns}:${key} (${path.basename(f)})`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
