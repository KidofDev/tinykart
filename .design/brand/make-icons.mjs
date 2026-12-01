// Génère les SVG d'icône d'app et de splash (jauge delta centrée sur zéro).
// Usage : node .design/brand/make-icons.mjs  (les PNG sont rendus ensuite par Edge headless, voir GUIDE.md)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ON = '#5AA8FF';
const OFF = '#2B3A5E';
const BG = '#070B14';

/** Jauge delta centrée sur zéro : 9 graduations, la centrale (ligne d'arrivée / zéro) plus haute et blanche,
 *  4 allumées à droite (plus rapide) en accent, 4 éteintes à gauche. Distincte d'un indicateur de réseau. */
const CENTER = '#EEF3FF';
function ticks(cx, cy, span, height) {
  const n = 9;
  const w = span / (n * 1.7);
  const step = (span - w) / (n - 1);
  let out = '';
  for (let i = 0; i < n; i++) {
    const mid = i === 4;
    const h = mid ? height : height * 0.46;
    const x = cx - span / 2 + i * step;
    out += `<rect x="${x.toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(w * 0.16).toFixed(1)}" fill="${mid ? CENTER : i > 4 ? ON : OFF}"/>`;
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
// splash : motif seul sur le fond de l'écran (le fond est posé par app.json) ; un mot-symbole serait illisible à ~96 pt
write('splash-icon.svg', svg(512, ticks(256, 256, 330, 230)));
console.log('SVG écrits dans', here);
