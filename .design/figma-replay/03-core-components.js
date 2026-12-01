// use_figma — 03 : Bouton (15 variantes), Badge (4), Jauge segmentée (10). Testé le 2026-12-01 (+ correctifs inclus).
// Prérequis : 01 et 02 joués. Les composants sont liés à « Couleurs Sombre » (Starter : 1 mode / collection).
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Design system'));
const page=figma.currentPage;
if(page.findOne(n=>n.name==='Bouton')) return {skip:'déjà créé'};
const vs=await figma.variables.getLocalVariablesAsync('COLOR');
const col=(await figma.variables.getLocalVariableCollectionsAsync()).find(c=>c.name==='Couleurs Sombre');
const V=n=>vs.find(v=>v.variableCollectionId===col.id&&v.name==='color/'+n);
const fill=(n)=>figma.variables.setBoundVariableForPaint({type:'SOLID',color:{r:0,g:0,b:0}},'color',V(n));
await figma.loadFontAsync({family:'Inter',style:'Semi Bold'});
await figma.loadFontAsync({family:'Inter',style:'Regular'});
const ts=figma.getLocalTextStyles(); const S=n=>ts.find(s=>s.name==='type/'+n);
// ---------- Bouton
const styles={Primaire:{bg:'accent',fg:'onAccent',stroke:null},Secondaire:{bg:'surfaceAlt',fg:'text',stroke:'textFaint'},Danger:{bg:'danger',fg:'bg',stroke:null}};
const states=['Défaut','Pressé','Désactivé','Chargement','Erreur'];
const comps=[];
for(const st in styles) for(const s of states){
  const c=figma.createComponent(); c.name=`Style=${st}, État=${s}`;
  c.layoutMode='HORIZONTAL'; c.primaryAxisAlignItems='CENTER'; c.counterAxisAlignItems='CENTER'; c.itemSpacing=8; c.paddingLeft=c.paddingRight=20; c.resize(200,52); c.primaryAxisSizingMode='FIXED'; c.counterAxisSizingMode='FIXED'; c.cornerRadius=12; c.clipsContent=true;
  const cfg=styles[st]; c.fills=[fill(cfg.bg)];
  if(cfg.stroke){c.strokes=[fill(cfg.stroke)];c.strokeWeight=1;}
  const t=figma.createText(); t.textStyleId=S('bodyStrong').id; t.characters=s==='Chargement'?'En cours…':s==='Erreur'?'Réessayer':'Valider'; t.fills=[fill(cfg.fg)]; c.appendChild(t);
  if(s==='Pressé'){ const o=figma.createRectangle(); c.appendChild(o); o.layoutPositioning='ABSOLUTE'; o.x=0; o.y=0; o.resize(200,52); o.cornerRadius=12; o.fills=[fill('pressed')]; o.name='overlay-pressé'; }
  if(s==='Désactivé'){ c.opacity=0.4; }
  if(s==='Erreur'){ c.strokes=[fill('danger')]; c.strokeWeight=2; }
  comps.push(c);
}
const bset=figma.combineAsVariants(comps,page); bset.name='Bouton'; bset.description='Boutons principaux 52 pt, cible ≥ 44. États : défaut, pressé (overlay pressed), désactivé (40 %), chargement, erreur (liseré danger 2 pt).';
bset.layoutMode='NONE'; bset.children.forEach((k,i)=>{k.x=16+(i%5)*212;k.y=16+Math.floor(i/5)*64;}); bset.resize(1080,212); bset.x=0; bset.y=0;
// ---------- Badge
const badges=[['Meilleur tour','personalBest','★'],['Record','warning','▲'],['Plus rapide','faster','−'],['Plus lent','slower','+']];
const bc=[];
for(const [label,tone,g] of badges){
  const c=figma.createComponent(); c.name=`Type=${label}`; c.layoutMode='HORIZONTAL'; c.counterAxisAlignItems='CENTER'; c.itemSpacing=4; c.paddingLeft=c.paddingRight=10; c.paddingTop=c.paddingBottom=4; c.cornerRadius=999;
  c.fills=[fill('surfaceAlt')]; c.strokes=[fill(tone)]; c.strokeWeight=1;
  const t=figma.createText(); t.textStyleId=S('label').id; t.characters=g+' '+label; t.fills=[fill(tone)]; c.appendChild(t); bc.push(c);
}
const badgeSet=figma.combineAsVariants(bc,page); badgeSet.name='Badge'; badgeSet.description='Pilule : glyphe + libellé, jamais la couleur seule.';
badgeSet.layoutMode='HORIZONTAL'; badgeSet.itemSpacing=12; badgeSet.paddingLeft=badgeSet.paddingRight=badgeSet.paddingTop=badgeSet.paddingBottom=16; badgeSet.x=0; badgeSet.y=bset.height+60;
// ---------- Jauge segmentée
function gauge(name, n, on, tone){
  const c=figma.createComponent(); c.name=name; c.layoutMode='HORIZONTAL'; c.itemSpacing=2; c.counterAxisAlignItems='CENTER'; c.primaryAxisSizingMode='AUTO'; c.counterAxisSizingMode='AUTO'; c.fills=[];
  for(let i=0;i<n;i++){ const r=figma.createRectangle(); r.name='tick'+(i+1); r.resize(8,16); r.cornerRadius=2; r.fills=[fill(on(i)?tone:'surfaceAlt')]; c.appendChild(r);}
  return c;
}
const gauges=[
 gauge('Type=Delta, Valeur=Plus rapide',24,i=>i>=12&&i<17,'faster'),
 gauge('Type=Delta, Valeur=Plus lent',24,i=>i<12&&i>=8,'slower'),
 gauge('Type=Delta, Valeur=Zéro',24,()=>false,'faster'),
 gauge('Type=Batterie, Valeur=Pleine',8,()=>true,'signalGood'),
 gauge('Type=Batterie, Valeur=Moyenne',8,i=>i<4,'signalFair'),
 gauge('Type=Batterie, Valeur=Faible',8,i=>i<1,'signalPoor'),
 gauge('Type=Signal GPS, Valeur=Bon',5,()=>true,'signalGood'),
 gauge('Type=Signal GPS, Valeur=Moyen',5,i=>i<3,'signalFair'),
 gauge('Type=Signal GPS, Valeur=Faible',5,i=>i<1,'signalPoor'),
 gauge('Type=Progression, Valeur=60 %',16,i=>i<10,'accent')];
const gset=figma.combineAsVariants(gauges,page); gset.name='Jauge segmentée'; gset.description="Signature Cockpit. Allumée = couleur sémantique, éteinte = surfaceAlt. Écart 2, rayon 2. Delta : 24 graduations, 0,05 s chacune, plus rapide à droite. Sur Live : pas d'animation.";
gset.layoutMode='VERTICAL'; gset.itemSpacing=12; gset.paddingLeft=gset.paddingRight=gset.paddingTop=gset.paddingBottom=16; gset.x=0; gset.y=badgeSet.y+badgeSet.height+60;
return {ids:{bouton:bset.id,badge:badgeSet.id,jauge:gset.id}};
