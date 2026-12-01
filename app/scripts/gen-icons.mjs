import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../.design/icons') + '/';
const out = path.resolve(here, '../src/design/icons.ts');
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.svg'))
  .sort();
// keep the historical order (first the product pictograms) then the rest alphabetically
const order = [
  'chrono',
  'flag',
  'track',
  'sector',
  'box',
  'bluetooth',
  'gps',
  'battery',
  'settings',
  'gear',
  'share',
  'export',
  'import',
  'kart',
  'weather',
  'tyre',
  'trophy',
  'map',
  'chart',
  'speed',
  'play',
  'pause',
  'stop',
  'plus',
  'minus',
  'chevronLeft',
  'chevronRight',
  'chevronUp',
  'chevronDown',
  'close',
  'check',
  'warning',
  'info',
  'trash',
  'edit',
  'voice',
  'arrowUp',
  'arrowDown',
];
const names = files.map((f) => f.replace('.svg', ''));
const sorted = [
  ...order.filter((n) => names.includes(n)),
  ...names.filter((n) => !order.includes(n)).sort(),
];
const missing = order.filter((n) => !names.includes(n));
if (missing.length) console.log('NOT in .design/icons (kept out):', missing.join(' '));

const q = (d) => `'${d.replace(/'/g, "\\'")}'`;
const body = sorted
  .map((n) => {
    const svg = fs.readFileSync(dir + n + '.svg', 'utf8');
    const stroke = [];
    const fill = [];
    for (const m of svg.matchAll(/<path\b([^>]*)\/>/g)) {
      const attrs = m[1];
      const d = /\bd="([^"]*)"/.exec(attrs)?.[1];
      if (!d) continue;
      if (/fill="currentColor"/.test(attrs) && /stroke="none"/.test(attrs)) fill.push(d);
      else stroke.push(d);
    }
    const other = svg.match(/<(circle|rect|line|polygon|polyline|ellipse)\b/g);
    if (other) throw new Error(n + ' has non-path elements: ' + other.join());
    const parts = [];
    if (stroke.length) parts.push(`stroke: [${stroke.map(q).join(', ')}]`);
    if (fill.length) parts.push(`fill: [${fill.map(q).join(', ')}]`);
    return `  ${n}: { ${parts.join(', ')} },`;
  })
  .join('\n');

const src = `/**
 * Chrono Karting pictograms — « Cockpit » set, generated from \`.design/icons/*.svg\` (24 × 24
 * grid, 1.75 pt stroke, square caps and mitred joins, filled only where the SVG says so).
 * \`stroke\` paths are outlined, \`fill\` paths are filled with the same colour.
 * Regenerate after editing the SVGs: \`node app/scripts/gen-icons.mjs\`.
 */
export interface IconDef {
  stroke?: readonly string[];
  fill?: readonly string[];
}

export const icons = {
${body}
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;
export const iconNames = Object.keys(icons) as IconName[];
`;
fs.writeFileSync(out, src);
console.log('written', sorted.length, 'icons');
