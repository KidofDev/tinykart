#!/usr/bin/env node
/**
 * i18n checks (qa). No dependency, run from anywhere:
 *   node scripts/check-i18n.mjs            # exit 1 on any error
 *   node scripts/check-i18n.mjs --json     # machine-readable report
 *
 * 1. Same keys in FR and EN for every namespace (app/src/i18n/locales/<lang>/<ns>.json),
 *    same {{interpolation}} variables in both languages, no empty value.
 * 2. Every literal key used in code (`t('ns:key')`, `t('key')` resolved against the
 *    namespaces of the file's `useTranslation(...)`, `i18n.t('ns:key')`) exists in FR.
 *    Dynamic keys (template literals) are listed as "unchecked", not errors.
 * 3. Hard-coded visible strings in JSX: text children and visible props (`label`, `title`,
 *    `accessibilityLabel`, `accessibilityHint`, `placeholder`, `subtitle`) holding a literal
 *    with letters. A short allowlist covers language names, units and symbols.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'app', 'src');
const LOCALES = join(SRC, 'i18n', 'locales');
const LANGS = ['fr', 'en'];
const JSON_OUT = process.argv.includes('--json');

/** Literals allowed in JSX: language names (shown in their own language), units, symbols. */
const ALLOW = new Set(['Français', 'English', 'km/h', 'mph', 'bar', '°C', 'Hz', 'GPS', 'KartBox']);
const VISIBLE_PROPS = [
  'label',
  'title',
  'subtitle',
  'accessibilityLabel',
  'accessibilityHint',
  'placeholder',
];

const errors = [];
const warnings = [];
const rel = (p) => relative(ROOT, p).split(sep).join('/');

// ---------- 1. locale files ----------
function flatten(obj, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out.set(key, v);
  }
  return out;
}
const vars = (s) =>
  typeof s === 'string'
    ? [...s.matchAll(/\{\{\s*([\w.]+)\s*(?:,[^}]*)?\}\}/g)].map((m) => m[1]).sort()
    : [];

const namespaces = readdirSync(join(LOCALES, 'fr'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));
const dict = {}; // lang -> ns -> Map
for (const lang of LANGS) {
  dict[lang] = {};
  for (const ns of namespaces) {
    const file = join(LOCALES, lang, `${ns}.json`);
    try {
      dict[lang][ns] = flatten(JSON.parse(readFileSync(file, 'utf8')));
    } catch (e) {
      errors.push(`${rel(file)}: unreadable (${e.message})`);
      dict[lang][ns] = new Map();
    }
  }
}
for (const lang of LANGS) {
  const extra = readdirSync(join(LOCALES, lang)).filter(
    (f) => f.endsWith('.json') && !namespaces.includes(f.replace(/\.json$/, '')),
  );
  for (const f of extra) errors.push(`locales/${lang}/${f}: namespace missing in fr`);
}
let keyCount = 0;
for (const ns of namespaces) {
  const fr = dict.fr[ns];
  const en = dict.en[ns];
  keyCount += fr.size;
  for (const k of fr.keys()) if (!en.has(k)) errors.push(`[${ns}] "${k}" missing in en`);
  for (const k of en.keys()) if (!fr.has(k)) errors.push(`[${ns}] "${k}" missing in fr`);
  for (const [k, v] of fr) {
    if (typeof v === 'string' && v.trim() === '') errors.push(`[${ns}] "${k}" empty in fr`);
    const e = en.get(k);
    if (typeof e === 'string' && e.trim() === '') errors.push(`[${ns}] "${k}" empty in en`);
    if (e !== undefined && vars(v).join() !== vars(e).join()) {
      errors.push(
        `[${ns}] "${k}" interpolation differs: fr {${vars(v).join(',')}} / en {${vars(e).join(',')}}`,
      );
    }
  }
}

// ---------- source walk ----------
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === '__tests__' || name === 'node_modules' || name === 'testing') continue;
      walk(p, out);
    } else if (/\.(tsx?|jsx?)$/.test(name) && !/\.(test|spec)\.[jt]sx?$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}
const files = walk(SRC).filter((f) => !f.includes(`${sep}i18n${sep}`));
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

/** Does `key` exist in ns (plural forms accepted: key_one / key_other). */
const has = (ns, key) => {
  const m = dict.fr[ns];
  return !!m && (m.has(key) || m.has(`${key}_one`) || m.has(`${key}_other`));
};

// ---------- 2. keys used in code ----------
let checkedKeys = 0;
const unchecked = [];
const stripComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));

for (const file of files) {
  const text = stripComments(readFileSync(file, 'utf8'));
  const nsDecl = [...text.matchAll(/useTranslation\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*")?\s*\)/g)];
  const fileNs = new Set();
  for (const m of nsDecl) {
    if (!m[1]) fileNs.add('common');
    else for (const n of m[1].matchAll(/['"]([\w-]+)['"]/g)) fileNs.add(n[1]);
  }
  if (fileNs.size === 0) fileNs.add('common');
  // t('..'), tr('..'), i18n.t('..') — first argument literal
  const callRe = /(?<![\w.])(?:i18n\.)?(?:t|tr)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
  for (const m of text.matchAll(callRe)) {
    const quote = m[1];
    const raw = m[2];
    const line = lineOf(text, m.index);
    if (quote === '`' && raw.includes('${')) {
      unchecked.push(`${rel(file)}:${line} ${raw}`);
      continue;
    }
    if (!/^[\w-]+(:[\w.-]+)?$|^[\w.-]+$/.test(raw)) continue; // not a key (e.g. t used otherwise)
    checkedKeys++;
    const [nsPart, keyPart] = raw.includes(':') ? raw.split(':') : [null, raw];
    const ok = nsPart ? has(nsPart, keyPart) : [...fileNs].some((n) => has(n, keyPart));
    if (!ok) {
      errors.push(
        `${rel(file)}:${line} key "${raw}" not found${nsPart ? '' : ` in [${[...fileNs].join(', ')}]`}`,
      );
    }
  }
}

// ---------- 3. hard-coded JSX strings ----------
const hasLetters = (s) => /[A-Za-zÀ-ÿ]{2,}/.test(s);
const allowed = (s) => {
  const v = s.trim();
  return !v || ALLOW.has(v) || !hasLetters(v);
};
for (const file of files.filter((f) => f.endsWith('.tsx'))) {
  // comments stripped to avoid false positives
  const code = stripComments(readFileSync(file, 'utf8'));
  // text children: >  Some words  <   (no braces inside)
  for (const m of code.matchAll(/>([^<>{}`]*)</g)) {
    const s = m[1];
    if (!hasLetters(s) || allowed(s)) continue;
    // code between a TS generic / arrow `>` and a `<`, not JSX text
    if (/[;=()]/.test(s)) continue;
    if (code[m.index - 1] === '=') continue; // arrow function return type `=> Type<`
    errors.push(`${rel(file)}:${lineOf(code, m.index)} hard-coded JSX text "${s.trim()}"`);
  }
  // visible props with a literal string
  const propRe = new RegExp(
    `\\b(${VISIBLE_PROPS.join('|')})=(?:"([^"]*)"|\\{\\s*'([^']*)'\\s*\\}|\\{\\s*"([^"]*)"\\s*\\})`,
    'g',
  );
  for (const m of code.matchAll(propRe)) {
    const s = m[2] ?? m[3] ?? m[4] ?? '';
    if (allowed(s)) continue;
    errors.push(`${rel(file)}:${lineOf(code, m.index)} hard-coded ${m[1]}="${s}"`);
  }
  // option objects { value: 'x', label: 'Literal' }
  for (const m of code.matchAll(/\blabel:\s*'([^']*)'/g)) {
    if (allowed(m[1])) continue;
    warnings.push(`${rel(file)}:${lineOf(code, m.index)} literal label: '${m[1]}' (check i18n)`);
  }
}

// ---------- report ----------
const report = {
  namespaces: namespaces.length,
  keys: keyCount,
  checkedKeys,
  unchecked: unchecked.length,
  errors,
  warnings,
};
if (JSON_OUT) {
  console.log(JSON.stringify({ ...report, uncheckedList: unchecked }, null, 2));
} else {
  console.log(
    `i18n: ${namespaces.length} namespaces, ${keyCount} keys (fr), ${checkedKeys} literal keys checked in code, ${unchecked.length} dynamic keys not checked.`,
  );
  for (const w of warnings) console.log(`  warn  ${w}`);
  for (const e of errors) console.log(`  ERROR ${e}`);
  console.log(errors.length ? `FAIL: ${errors.length} error(s)` : 'OK');
}
process.exit(errors.length ? 1 : 0);
