/**
 * Charge les fichiers `.ts` du dépôt (copies « vendor » de timing-core / trace-format, uuidv7 de
 * l'app) sous Node, quelle que soit la version : `--experimental-strip-types` ne gère pas les
 * propriétés de paramètre (`constructor(private x)`) et le drapeau `--experimental-transform-types`
 * a changé de nom selon les versions. On transpile donc avec SWC (déjà en devDependency).
 *
 *   node --import ./supabase/tests/e2e/register-ts.mjs --test supabase/tests/e2e/flow.test.mjs
 */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { transformSync } from '@swc/core';

registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return nextLoad(url, context);
    const source = readFileSync(fileURLToPath(url), 'utf8');
    const { code } = transformSync(source, {
      filename: fileURLToPath(url),
      jsc: { parser: { syntax: 'typescript' }, target: 'es2022' },
      module: { type: 'es6' },
      sourceMaps: false,
      swcrc: false,
    });
    return { format: 'module', source: code, shortCircuit: true };
  },
});
