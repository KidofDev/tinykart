// Génère les SVG d'icône d'app et de splash (jauge montante : 7 graduations, 5 allumées).
// Usage : node .design/brand/make-icons.mjs  (les PNG sont rendus ensuite par Edge headless, voir GUIDE.md)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ON = '#5AA8FF';
const OFF = '#2B3A5E';
const BG = '#070B14';

/** Graduations de hauteur croissante, base alignée (comme un indicateur de vitesse / signal). */
function ticks(cx, cy, span, height) {
  const n = 7;
  const w = span / (n * 1.55);
  const step = (span - w) / (n - 1);
  let out = '';
  for (let i = 0; i < n; i++) {
    const h = height * (0.38 + 0.62 * (i / (n - 1)));
    const x = cx - span / 2 + i * step;
    const y = cy + height / 2 - h;
    out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(w * 0.16).toFixed(1)}" fill="${i < 5 ? ON : OFF}"/>`;
  }
  return out;
}
const svg = (vb, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="${vb}" height="${vb}">${body}</svg>\n`;
const write = (f, s) => fs.writeFileSync(path.join(here, f), s);

write('app-icon-1024.svg', svg(1024, `<rect width="1024" height="1024" fill="${BG}"/>${ticks(512, 512, 580, 440)}`));
write('adaptive-background-108.svg', svg(108, `<rect width="108" height="108" fill="${BG}"/>`));
// zone sûre Android : disque de 66 dp au centre → motif contenu dans 52 dp
write('adaptive-foreground-108.svg', svg(108, ticks(54, 54, 48, 36)));
write('splash-icon.svg', svg(512, ticks(256, 256, 290, 220)));
console.log('SVG écrits dans', here);
