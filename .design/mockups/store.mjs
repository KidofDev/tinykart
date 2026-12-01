// Captures des stores (S23) FR / EN : 8 plans de store/screenshots/README.md, 440×956 (×3 = 1320×2868) ou 956×440 (paysage).
import * as L from './lib.mjs';
import { summaryFrames } from './screens-a.mjs';
import { liveFrames, analyseScreens, circuitsScreens } from './screens-b.mjs';
import { partageScreens } from './screens-c.mjs';

const byId = (arr, id) => arr.find((f) => f.id === id);
const pick = (screens, id) => screens.flatMap((s) => s.frames).find((f) => f.id === id);
const SHOTS = [
  { n: 1, frame: byId(liveFrames, 'S07c'), land: true, fr: 'Ton delta en direct', en: 'Your live delta', sfr: 'Écart au meilleur tour, en gros chiffres', sen: 'Gap to your best lap, in big digits' },
  { n: 2, frame: byId(liveFrames, 'S07e'), land: true, fr: 'Chaque tour, d\'un coup d\'œil', en: 'Every lap at a glance', sfr: 'Flash plein écran à chaque meilleur tour', sen: 'Full-screen flash on every best lap' },
  { n: 3, frame: byId(summaryFrames, 'S08a'), fr: 'Ce qu\'il faut retenir', en: 'What matters, after each run', sfr: 'Résumé automatique après la session', sen: 'An automatic summary after the session' },
  { n: 4, frame: pick(analyseScreens, 'S09a'), fr: 'Analyse chaque session', en: 'Analyze every session', sfr: 'Tours, vitesse et tracé coloré', sen: 'Laps, speed and a colour-coded trace' },
  { n: 5, frame: pick(analyseScreens, 'S10a'), fr: 'Trouve où tu perds du temps', en: 'Find where you lose time', sfr: 'Deux tours superposés, écart cumulé', sen: 'Two laps overlaid, cumulative gap' },
  { n: 6, frame: pick(circuitsScreens, 'S13b'), fr: 'Tes circuits, ta progression', en: 'Your tracks, your progress', sfr: 'Record et progression par circuit', sen: 'Record and progress for each track' },
  { n: 7, frame: pick(partageScreens, 'S21a'), fr: 'Partage tes chronos', en: 'Share your times', sfr: 'Une image prête pour tes stories', sen: 'An image ready for your stories' },
  { n: 8, frame: pick(circuitsScreens, 'S14c'), fr: 'GPS 25 Hz en Bluetooth', en: '25 Hz GPS over Bluetooth', sfr: 'Boîtier KartBox, batterie et signal', sen: 'KartBox unit, battery and signal' },
];
const EN = [
  ['Écart · vs record', 'Gap · vs record'], ['▲ plus rapide', '▲ faster'], ['Maintenir pour terminer', 'Hold to finish'], ['Tour 7 · en cours', 'Lap 7 · in progress'], ['Tour 7', 'Lap 7'],
  ['Dernier', 'Last'], ['Meilleur tour', 'Best lap'], ['★ Meilleur tour · tour 7', '★ Best lap · lap 7'], ['Meilleur', 'Best'], ['Prévu', 'Predicted'], ['Vitesse', 'Speed'], ['Record battu', 'Record beaten'], ['vs record', 'vs record'],
  ['Nouveau record sur ce circuit !', 'New record on this track!'], ['vs dernière session', 'vs last session'], ['Théorique', 'Theoretical'], ['Régularité', 'Consistency'], ['Tours', 'Laps'], ['V. max', 'Top speed'],
  ['Où gagner du temps', 'Where to gain time'], ['C\'est dans le secteur 2 que tu perds le plus : 0,184 s par tour en moyenne par rapport à ton meilleur secteur.', 'Sector 2 is where you lose the most: 0.184 s per lap on average compared to your best sector.'],
  ['Réglages de la session', 'Session setup'], ['Pressions, pignon, météo, notes… enregistrés tout seuls', 'Pressures, sprocket, weather, notes… saved automatically'], ['Voir l\'analyse', 'See the analysis'], ['Terminé', 'Done'], ['Terminer', 'Finish'], ['Fin de session', 'End of session'],
  ['Dim. 29 nov. · 18 tours · piste sèche', 'Sun 29 Nov · 18 laps · dry track'], ['Vitesse du tour 3', 'Speed, lap 3'], ['Secteurs', 'Sectors'], ['Carte', 'Map'], ['Tour', 'Lap'], ['Partager', 'Share'],
  ['Comparer deux tours', 'Compare two laps'], ['Tour de référence', 'Reference lap'], ['Tour comparé', 'Compared lap'], ['Tour 3 · 0:42,318', 'Lap 3 · 0:42.318'], ['Tour 6 · 0:42,744', 'Lap 6 · 0:42.744'], ['Vitesses superposées', 'Overlaid speeds'], ['Écart cumulé', 'Cumulative gap'], ['en avance', 'ahead'], ['en retard', 'behind'], ['Écart final', 'Final gap'],
  ['Record', 'Record'], ['Sessions', 'Sessions'], ['Longueur', 'Length'], ['Progression', 'Progress'], ['Meilleur tour de chaque session, dans l\'ordre chronologique.', 'Best lap of each session, in chronological order.'], ['Sessions sur ce circuit', 'Sessions on this track'], ['Piste', 'Track'], ['Circuits', 'Tracks'], ['Réglages', 'Settings'],
  ['Image de partage', 'Share image'], ['Story 9:16', 'Story 9:16'], ['Carré 1:1', 'Square 1:1'], ['Record personnel', 'Personal best'],
  ['Boîtier KartBox', 'KartBox unit'], ['Connecté · Logiciel 1.2.0 · Protocole v1', 'Connected · Software 1.2.0 · Protocol v1'], ['▲ Connecté', '▲ Connected'], ['Batterie', 'Battery'], ['25 Hz · 18 satellites', '25 Hz · 18 satellites'], ['Fréquence', 'Rate'], ['Constellations', 'Constellations'], ['Capteur de mouvement', 'Motion sensor'], ['Accéléromètre activé', 'Accelerometer on'], ['Mise à jour 1.3.0 disponible', 'Update 1.3.0 available'], ['Déconnecter', 'Disconnect'], ['Oublier ce boîtier', 'Forget this unit'],
  ['Karting des Pins', 'Pine Kart Track'], ['Dim. 29 nov.', 'Sun 29 Nov'], ['Retour', 'Back'], ['Actions', 'Actions'], ['rapide', 'fast'], ['lent', 'slow'], ['Tour 3 (couleur = vitesse)', 'Lap 3 (colour = speed)'],
  ['Détail', 'Detail'], ['Session', 'Session'], ['Partage', 'Share'], ['km/h', 'km/h'],
];
EN.sort((a, b) => b[0].length - a[0].length);
const tr = (html) => { let h = html; for (const [a, b] of EN) h = h.split(a).join(b); return h; };
// Séparateur décimal : seulement dans le texte (entre > et <), jamais dans les attributs ni le CSS.
const trDec = (html) => html.replace(/>([^<>]+)</g, (m, t) => '>' + t.replace(/(\d),(\d)/g, '$1.$2').replace(/(\d) (\d{3}) m/g, '$1,$2 m') + '<');

const shot = (s, lang) => {
  const cap = s[lang], sub = s['s' + lang];
  let ph = s.frame.html();
  if (lang === 'en') ph = trDec(tr(ph));
  const W = s.land ? 956 : 440, H = s.land ? 440 : 956;
  const phone = s.land ? `<div style="position:absolute;left:${(956 - 717) / 2}px;top:96px;width:844px;height:390px;transform:scale(.85);transform-origin:0 0">${ph}</div>` : `<div style="position:absolute;left:25px;top:128px">${ph}</div>`;
  return { W, H, html: `<div class="shot" data-theme="dark" style="position:relative;width:${W}px;height:${H}px;background:var(--bg);color:var(--text);overflow:hidden;font-family:var(--f-text)"><div style="position:absolute;left:28px;top:24px;right:28px"><div style="font:700 ${s.land ? 36 : 32}px/${s.land ? 40 : 36}px var(--f-num);letter-spacing:.2px">${cap}</div><div style="font:400 15px/20px var(--f-text);color:var(--textDim);margin-top:2px">${sub}</div></div>${phone}</div>` };
};
const shotsPage = (lang, { head, nav }) => `${head(lang === 'fr' ? 'Cockpit — captures stores FR' : 'Cockpit — store screenshots EN')}<body data-theme="dark">${nav(`store-${lang}.html`)}<p class="scr-meta">Plan : store/screenshots/README.md · 8 captures, légendes de store/listing (${lang === 'fr' ? 'fr-FR' : 'en-US'}). Portrait 440×956 ×3 = 1320×2868 (App Store 6,9") ; paysage 956×440 ×3 = 2868×1320. ${lang === 'en' ? 'Interface traduite pour la maquette.' : ''}</p><div class="pair" style="gap:24px">${SHOTS.map((s) => `<figure class="fig" id="store-${lang}-${s.n}">${shot(s, lang).html}<figcaption>store-${lang}-${s.n} · ${s.frame.id} · ${s.land ? 'paysage' : 'portrait'}</figcaption></figure>`).join('')}</div></body></html>`;

export const storePages = (ctx) => ['fr', 'en'].map((lang) => ({ file: `store-${lang}.html`, html: shotsPage(lang, ctx) }));
export const storeFrames = ({ head }) => ['fr', 'en'].flatMap((lang) => SHOTS.map((s) => {
  const { W, H, html } = shot(s, lang);
  return { name: `store-${lang}-${s.n}`, w: W, h: H, dpr: 3, state: `Store ${lang.toUpperCase()} ${s.n} · ${s[lang]}`, file: `store-${lang}.html#store-${lang}-${s.n}`, html: `${head('store', '../')}<body style="margin:0;padding:0;background:transparent;width:${W}px;height:${H}px;overflow:hidden" data-theme="dark">${html}</body></html>` };
}));
