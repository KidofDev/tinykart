// Assemble index.html : injecte tokens.css et les icônes (.design/icons/*.svg).
// Usage : node .design/system/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const icons = {};
for (const f of fs.readdirSync(path.join(here, '../icons')).filter((x) => x.endsWith('.svg')).sort()) {
  icons[f.replace('.svg', '')] = fs
    .readFileSync(path.join(here, '../icons', f), 'utf8')
    .replace(/^.*?stroke-linejoin="miter">/s, '')
    .replace('</svg>', '')
    .trim();
}
let html = fs.readFileSync(path.join(here, 'index.src.html'), 'utf8');
html = html
  .replace('/*TOKENS*/', () => fs.readFileSync(path.join(here, 'tokens.css'), 'utf8'))
  .replace('/*ICONS*/{}', () => JSON.stringify(icons));
fs.writeFileSync(path.join(here, 'index.html'), html);
console.log('index.html', html.length, 'octets,', Object.keys(icons).length, 'icônes');
