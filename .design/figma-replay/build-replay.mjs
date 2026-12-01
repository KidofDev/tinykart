// Génère 04-icons.js, 06a-app-icon.js et 06b-guide.js (icônes embarquées, frames d'icône d'app, page Guide tirée de GUIDE.md).
// Usage : node .design/figma-replay/build-replay.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const design = path.join(here, '..');

// ---------- 04 : icônes
const icons = {};
for (const f of fs.readdirSync(path.join(design, 'icons')).filter((x) => x.endsWith('.svg')).sort()) {
  icons[f.replace('.svg', '')] = fs
    .readFileSync(path.join(design, 'icons', f), 'utf8')
    .replace(/^.*?stroke-linejoin="miter">/s, '')
    .replace('</svg>', '')
    .trim();
}
const iconsJs = `// use_figma — 04 : ${Object.keys(icons).length} icônes (composants icon/*), trait lié à color/text. GÉNÉRÉ par build-replay.mjs.
// Testé le 2026-12-01 (38 composants). Prérequis : 01 joué.
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Icônes'));
const page=figma.currentPage;
if(page.children.length) return {skip:'page non vide'};
const I=${JSON.stringify(icons)};
const vs=await figma.variables.getLocalVariablesAsync('COLOR');
const col=(await figma.variables.getLocalVariableCollectionsAsync()).find(c=>c.name==='Couleurs Sombre');
const textVar=vs.find(v=>v.variableCollectionId===col.id&&v.name==='color/text');
const names=Object.keys(I); const ids={}; let i=0;
for(const n of names){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#EEF3FF" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter">'+I[n].replace(/currentColor/g,'#EEF3FF')+'</svg>';
  const node=figma.createNodeFromSvg(svg);
  const comp=figma.createComponent(); comp.name='icon/'+n; comp.resize(24,24); comp.fills=[];
  for(const ch of [...node.children]) comp.appendChild(ch); node.remove();
  const bind=(x)=>{ if('fills' in x && x.fills!==figma.mixed && x.fills.length){ x.fills=x.fills.map(f=>f.type==='SOLID'?figma.variables.setBoundVariableForPaint(f,'color',textVar):f);} if('strokes' in x && x.strokes.length){ x.strokes=x.strokes.map(s=>s.type==='SOLID'?figma.variables.setBoundVariableForPaint(s,'color',textVar):s);} if('children' in x) x.children.forEach(bind); };
  comp.children.forEach(bind);
  comp.x=40+(i%8)*72; comp.y=40+Math.floor(i/8)*72; page.appendChild(comp); ids[n]=comp.id; i++;
}
return {count:names.length, ids};
`;
fs.writeFileSync(path.join(here, '04-icons.js'), iconsJs);

// ---------- 06 : icône d'app + Guide
const tickRects = (cx, cy, span, height) => {
  const n = 9;
  const w = span / (n * 1.7);
  const step = (span - w) / (n - 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const mid = i === 4;
    const h = mid ? height : height * 0.46;
    out.push({ x: +(cx - span / 2 + i * step).toFixed(1), y: +(cy - h / 2).toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1), r: +(w * 0.16).toFixed(1), c: mid ? '#EEF3FF' : i > 4 ? '#5AA8FF' : '#2B3A5E' });
  }
  return out;
};
const guide = fs.readFileSync(path.join(design, 'GUIDE.md'), 'utf8');
const sections = [];
let cur = null;
for (const line of guide.split('\n')) {
  const m = /^## \d+\. (.+)$/.exec(line);
  if (m) { cur = { h: m[1], t: [] }; sections.push(cur); continue; }
  if (cur && line.trim() && !line.startsWith('|---')) cur.t.push(line.replace(/\*\*/g, '').replace(/`/g, ''));
}
const guideData = sections.map((s) => [s.h, s.t.join('\n').slice(0, 1800)]);
const hexFn = "const hex=h=>({r:parseInt(h.substr(1,2),16)/255,g:parseInt(h.substr(3,2),16)/255,b:parseInt(h.substr(5,2),16)/255});";
const appJs = `// use_figma — 06a : frames d'icône d'app / splash (page « Design system »). GÉNÉRÉ par build-replay.mjs.
// NON TESTÉ : l'appel a été refusé par la limite Starter le 2026-12-01.
${hexFn}
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Design system'));
const frame=(name,size,bg,tks,x,y)=>{const f=figma.createFrame();f.name=name;f.resize(size,size);f.x=x;f.y=y;f.fills=bg?[{type:'SOLID',color:hex(bg)}]:[];f.clipsContent=true;for(const t of tks){const r=figma.createRectangle();r.x=t.x;r.y=t.y;r.resize(t.w,t.h);r.cornerRadius=t.r;r.fills=[{type:'SOLID',color:hex(t.c)}];f.appendChild(r);}return f;};
const baseY=figma.currentPage.children.reduce((m,n)=>Math.max(m,n.y+n.height),0)+120;
const frames=[
 frame('Icône app iOS 1024',1024,'#070B14',${JSON.stringify(tickRects(512, 512, 580, 440))},0,baseY),
 frame('Android adaptatif — fond 108',108,'#070B14',[],1100,baseY),
 frame('Android adaptatif — premier plan 108',108,null,${JSON.stringify(tickRects(54, 54, 48, 36))},1240,baseY),
 frame('Splash 512',512,'#070B14',${JSON.stringify(tickRects(256, 256, 330, 230))},1400,baseY)];
return {frames:frames.map(f=>f.id)};
`;
const guideJs = `// use_figma — 06b : page « Guide » (texte tiré de .design/GUIDE.md). GÉNÉRÉ par build-replay.mjs.
// NON TESTÉ : refusé par la limite Starter le 2026-12-01. Un seul changement de page par appel : celui-ci reste sur « Guide ».
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Guide'));
await figma.loadFontAsync({family:'Inter',style:'Regular'});await figma.loadFontAsync({family:'Inter',style:'Bold'});
const G=${JSON.stringify(guideData)};
let y=40; const ids=[];
const title=figma.createText(); title.fontName={family:'Inter',style:'Bold'}; title.fontSize=32; title.characters='Guide — Chrono Karting « Cockpit »'; title.x=40; title.y=y; y+=64; ids.push(title.id);
for(const [h,t] of G){const hh=figma.createText();hh.fontName={family:'Inter',style:'Bold'};hh.fontSize=20;hh.characters=h;hh.x=40;hh.y=y;y+=36;const bt=figma.createText();bt.fontName={family:'Inter',style:'Regular'};bt.fontSize=14;bt.textAutoResize='HEIGHT';bt.resize(900,20);bt.characters=t;bt.x=40;bt.y=y;y+=bt.height+32;ids.push(hh.id,bt.id);}
return {nodes:ids.length};
`;
fs.writeFileSync(path.join(here, '06a-app-icon.js'), appJs);
fs.writeFileSync(path.join(here, '06b-guide.js'), guideJs);
console.log('04-icons.js, 06a-app-icon.js et 06b-guide.js écrits');
