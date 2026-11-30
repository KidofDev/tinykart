#!/usr/bin/env node
/**
 * Checks that every `id:` used by the Maestro flows exists in the app code (qa).
 *   node app/.maestro/check-testids.mjs     # exit 1 when an id is unknown
 *
 * Ids known to the app are collected from `app/src/**` (tests excluded):
 *  - kebab-case string literals ('home-start', "live-stop") — testIDs and the prefixes handed
 *    to components;
 *  - template literals (`sessions-card-${id}` → /^sessions-card-.+$/);
 *  - templates that start with a prop (`${testID}-allow`) are combined with every literal
 *    (onboarding-location → onboarding-location-allow).
 * A flow id may be a Maestro regex (`sessions-card-.*`): it passes when a sample string built
 * from it matches a known template, or when it matches a known literal.
 * Platform ids (android:id/…, com.android.…) are ignored.
 *
 * Also checks basic flow syntax: `appId` header, `---` separator, no tab, every file referenced
 * by `runFlow`/`runScript` exists.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src');
const APP_ID = 'io.github.kidofdev.chronokart';
const rel = (p) =>
  relative(join(HERE, '..', '..'), p)
    .split(sep)
    .join('/');

function walk(dir, filter, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === '__tests__' || name === 'testing') continue;
      walk(p, filter, out);
    } else if (filter(name)) out.push(p);
  }
  return out;
}

// ---------- ids from the code ----------
const literals = new Set();
const templates = []; // { source, re }
const propTemplates = []; // suffix patterns appended to a literal
const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tplToRegex = (body) =>
  body
    .split(/\$\{[^}]*\}/)
    .map(escape)
    .join('.+');

const srcFiles = walk(
  SRC,
  (n) => /\.(tsx?|jsx?)$/.test(n) && !/\.(test|spec)\.[jt]sx?$/.test(n) && !n.endsWith('.d.ts'),
);
for (const f of srcFiles) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/(['"])([a-z][a-z0-9-]*)\1/g)) {
    if (ID_RE.test(m[2])) literals.add(m[2]);
  }
  for (const m of text.matchAll(/`([^`]*)`/g)) {
    const body = m[1];
    if (!body.includes('${')) {
      if (ID_RE.test(body)) literals.add(body);
      continue;
    }
    if (/^\$\{[^}]*\}-/.test(body)) {
      // `${testID}-allow`, `${prefix}-${l.n}`
      const rest = body.replace(/^\$\{[^}]*\}/, '');
      if (/^-[a-z0-9-]*(\$\{[^}]*\}[a-z0-9-]*)*$/.test(rest)) propTemplates.push(tplToRegex(rest));
    } else if (/^[a-z][a-z0-9]*-[a-z0-9-]*\$\{/.test(body) && /^[a-z0-9${}\-.\w]*$/.test(body)) {
      templates.push({ source: body, re: new RegExp(`^${tplToRegex(body)}$`) });
    }
  }
}

function known(id) {
  if (literals.has(id)) return true;
  if (templates.some((t) => t.re.test(id))) return true;
  for (const suffix of propTemplates) {
    const re = new RegExp(`^(.+)${suffix}$`);
    const m = id.match(re);
    if (m && (literals.has(m[1]) || known(m[1]))) return true;
  }
  return false;
}

/** A flow id written as a regex: build samples and test them. */
function knownPattern(id) {
  if (!/[.*+?[\]()|\\]/.test(id)) return known(id);
  const samples = [
    id.replace(/\.\*|\.\+/g, 'x1'),
    id.replace(/\.\*|\.\+/g, '1'),
    id.replace(/\.\*|\.\+/g, 'abc-123'),
  ];
  if (samples.some((s) => known(s))) return true;
  try {
    const re = new RegExp(`^${id}$`);
    return [...literals].some((l) => re.test(l));
  } catch {
    return false;
  }
}

// ---------- flows ----------
const flows = walk(HERE, (n) => /\.ya?ml$/.test(n));
const errors = [];

// Full YAML parse when js-yaml is resolvable (transitive dependency, not guaranteed).
let yaml = null;
try {
  yaml = (await import('js-yaml')).default;
} catch {
  console.log('  note: js-yaml not found, YAML checked by the light rules only');
}
if (yaml) {
  for (const f of flows) {
    try {
      const docs = yaml.loadAll(readFileSync(f, 'utf8'));
      if (/(^|[\\/])config\.ya?ml$/.test(f)) continue;
      if (docs.length !== 2 || typeof docs[0] !== 'object' || !Array.isArray(docs[1])) {
        errors.push(`${rel(f)}: expected a header mapping, '---', then a list of commands`);
      }
    } catch (e) {
      errors.push(`${rel(f)}: invalid YAML (${e.message.split('\n')[0]})`);
    }
  }
}
let idCount = 0;
const usedIds = new Set();
for (const f of flows) {
  const text = readFileSync(f, 'utf8');
  const name = rel(f);
  if (text.includes('\t')) errors.push(`${name}: tab character (YAML needs spaces)`);
  const isConfig = /(^|[\\/])config\.ya?ml$/.test(f);
  if (!isConfig) {
    const header = text.split(/^---\s*$/m);
    if (header.length < 2) errors.push(`${name}: missing '---' between header and commands`);
    else if (!new RegExp(`^appId:\\s*${escape(APP_ID)}\\s*$`, 'm').test(header[0])) {
      errors.push(`${name}: header must declare appId: ${APP_ID}`);
    }
  }
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/^\s*#/.test(line)) return;
    const m = line.match(/^\s*(?:-\s*)?id:\s*["']?([^"'#]+?)["']?\s*(?:#.*)?$/);
    if (m) {
      const id = m[1].trim();
      if (/^(android|com\.android|com\.google)[.:]/.test(id)) return;
      idCount++;
      usedIds.add(id);
      if (!knownPattern(id)) errors.push(`${name}:${i + 1} unknown testID "${id}"`);
    }
    const ref = line.match(
      /^\s*(?:-\s*)?(?:runFlow|runScript|file):\s*["']?([\w./-]+\.(?:ya?ml|js))["']?/,
    );
    if (ref && !existsSync(join(dirname(f), ref[1]))) {
      errors.push(`${name}:${i + 1} referenced file not found: ${ref[1]}`);
    }
  });
}

console.log(
  `testIDs: ${flows.length} Maestro files, ${idCount} id selectors (${usedIds.size} distinct), ` +
    `${literals.size} literals + ${templates.length} templates found in app/src.`,
);
for (const e of errors) console.log(`  ERROR ${e}`);
console.log(errors.length ? `FAIL: ${errors.length} error(s)` : 'OK');
process.exit(errors.length ? 1 : 0);
