// Planche « maquette | après » des écrans de dev (S05-S11) : node .design/after/build-compare.mjs
// Écrit .design/after/COMPARE.html (images en chemins relatifs) ; l'ouvrir dans un navigateur.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// [titre, maquette, après] — les noms sont sans suffixe de thème
const PAIRS = [
  ['S05 Accueil · GPS bon (téléphone)', 'S05a', 'S05-accueil'],
  ['S05 Accueil · premier lancement', 'S05d', 'S05-accueil-premier-lancement'],
  ['S06 Sessions · liste', 'S06c', 'S06-sessions-liste'],
  ['S06 Sessions · vide', 'S06a', 'S06-sessions-vide'],
  ['S06 Sessions · squelette', 'S06b', 'S06-sessions-squelette'],
  ['S07 Live · attente de la ligne', 'S07a', 'S07-live-attente'],
  ['S07 Live · plus rapide', 'S07c', 'S07-live-plus-rapide'],
  ['S07 Live · flash de tour', 'S07e', 'S07-live-flash-tour'],
  ['S08 Résumé', 'S08a', 'S08-resume-fin-session'],
  ['S08 Résumé · réglages dépliés', 'S08b', 'S08-resume-reglages-deplies'],
  ['S09 Détail · Tour', 'S09a', 'S09-detail-session'],
  ['S09 Détail · Secteurs', 'S09c', 'S09-detail-secteurs'],
  ['S09 Détail · Carte', 'S09d', 'S11-carte-detail'],
  ['S09 Détail · menu d’actions', 'S09e', 'S22-feuille-actions'],
  ['S10 Comparaison', 'S10a', 'S10-comparaison-tours'],
];
const theme = process.argv[2] === 'light' ? 'light' : 'dark';
const tag = theme === 'light' ? 'clair' : 'sombre';
const has = (f) => fs.existsSync(path.join(here, f));
const cell = (src, ok) =>
  ok ? `<img src="${src}">` : `<div class="miss">absent<br>${src.split('/').pop()}</div>`;
const rows = PAIRS.map(([title, mock, after]) => {
  const m = `../mockups/png/${mock}-${theme}.png`;
  const a = `${after}-${tag}.png`;
  const live = mock.startsWith('S07');
  return `<section class="${live ? 'live' : ''}"><h3>${title}</h3><div class="pair"><figure>${cell(m, fs.existsSync(path.join(here, '..', 'mockups', 'png', `${mock}-${theme}.png`)))}<figcaption>maquette ${mock}</figcaption></figure><figure>${cell(a, has(a))}<figcaption>après ${after}</figcaption></figure></div></section>`;
}).join('\n');
fs.writeFileSync(
  path.join(here, `COMPARE${theme === 'light' ? '-light' : ''}.html`),
  `<!doctype html><meta charset="utf-8"><title>Maquette | après — ${theme}</title>
<style>body{margin:0;background:#444;font:13px system-ui;color:#fff;padding:16px}
h3{margin:0 0 6px}.pair{display:flex;gap:16px;align-items:flex-start}section{margin-bottom:28px}
figure{margin:0}img{height:640px;display:block}.live img{height:300px}figcaption{opacity:.7;margin-top:4px}
.miss{width:300px;height:200px;display:grid;place-items:center;background:#222;text-align:center}</style>
<h2>Maquettes | après (${theme})</h2>${rows}`,
);
console.log('COMPARE written');
