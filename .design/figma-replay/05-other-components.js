// use_figma — 05 : Champ, Tuile de stat, Carte de session, Toast, État vide, Squelette (page « Design system »).
// NON TESTÉ (écrit après le blocage Starter du 2026-12-01). Prérequis : 01, 02, 03 joués (on place les composants sous ceux de 03).
// Non couvert ici (voir .design/system/index.html pour la référence) : barre d'onglets, liste de tours, carte de circuit,
// graphes, feuille modale, barre de delta, panneaux Live.
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Design system'));
const page=figma.currentPage;
if(page.findOne(n=>n.name==='Champ')) return {skip:'déjà créé'};
const vs=await figma.variables.getLocalVariablesAsync('COLOR');
const col=(await figma.variables.getLocalVariableCollectionsAsync()).find(c=>c.name==='Couleurs Sombre');
const V=n=>vs.find(v=>v.variableCollectionId===col.id&&v.name==='color/'+n);
const fill=n=>figma.variables.setBoundVariableForPaint({type:'SOLID',color:{r:0,g:0,b:0}},'color',V(n));
await figma.loadFontAsync({family:'Inter',style:'Semi Bold'});
await figma.loadFontAsync({family:'Inter',style:'Regular'});
await figma.loadFontAsync({family:'Barlow Condensed',style:'SemiBold'});
const ts=figma.getLocalTextStyles(); const S=n=>ts.find(s=>s.name==='type/'+n);
const text=(chars,style,color)=>{const t=figma.createText();t.textStyleId=S(style).id;t.characters=chars;t.fills=[fill(color)];return t;};
const box=(name,w)=>{const c=figma.createComponent();c.name=name;c.layoutMode='VERTICAL';c.primaryAxisSizingMode='AUTO';c.counterAxisSizingMode='FIXED';c.resize(w,10);return c;};
let y=page.children.reduce((m,n)=>Math.max(m,n.y+n.height),0)+80;
const out={};
// ---------- Champ : États
const fields=[];
for(const [s,stroke,msg,msgColor,op] of [['Défaut','textFaint','Aide','textDim',1],['Focus','accent','Focus','textDim',1],['Erreur','danger','▲ Valeur requise','danger',1],['Désactivé','textFaint','Désactivé','textDim',0.4]]){
  const c=box('État='+s,260); c.itemSpacing=6; c.fills=[]; c.opacity=op;
  c.appendChild(text('Nom du circuit','label','textDim'));
  const input=figma.createFrame(); input.name='input'; input.layoutMode='HORIZONTAL'; input.counterAxisAlignItems='CENTER'; input.paddingLeft=input.paddingRight=12; input.primaryAxisSizingMode='FIXED'; input.counterAxisSizingMode='FIXED'; input.resize(260,48); input.cornerRadius=6; input.fills=[fill('surface')]; input.strokes=[fill(stroke)]; input.strokeWeight=s==='Focus'?2:1;
  input.appendChild(text(s==='Défaut'?'Ex. Karting des Pins':'Karting des P','body',s==='Défaut'?'textFaint':'text')); c.appendChild(input);
  c.appendChild(text(msg,'caption',msgColor)); fields.push(c);
}
const fset=figma.combineAsVariants(fields,page); fset.name='Champ'; fset.layoutMode='HORIZONTAL'; fset.itemSpacing=16; fset.paddingLeft=fset.paddingRight=fset.paddingTop=fset.paddingBottom=16; fset.x=0; fset.y=y; out.champ=fset.id; y+=fset.height+60;
// ---------- Tuile de stat
const tile=box('Tuile de stat',160); tile.itemSpacing=2; tile.padding=12; tile.paddingLeft=tile.paddingRight=tile.paddingTop=tile.paddingBottom=12; tile.cornerRadius=12; tile.fills=[fill('surface')]; tile.strokes=[fill('border')]; tile.strokeWeight=1;
tile.appendChild(text('Vitesse max','label','textDim')); tile.appendChild(text('96,4','numericM','text')); tile.appendChild(text('▲ +1,2 vs précédent','caption','faster'));
tile.x=0; tile.y=y; out.tuile=tile.id;
// ---------- Carte de session
const sess=box('Carte de session',340); sess.itemSpacing=8; sess.paddingLeft=sess.paddingRight=sess.paddingTop=sess.paddingBottom=12; sess.cornerRadius=12; sess.fills=[fill('surface')]; sess.strokes=[fill('border')]; sess.strokeWeight=1;
sess.appendChild(text('Karting des Pins','headline','text')); sess.appendChild(text('18 tours · piste sèche','caption','textDim')); sess.appendChild(text('Meilleur','label','textDim')); sess.appendChild(text('0:42,318','numericM','text')); sess.appendChild(text('★ Meilleur tour','label','personalBest'));
sess.x=200; sess.y=y; out.session=sess.id;
// ---------- Toast : Type
const toasts=[];
for(const [t,color,label] of [['Succès','faster','✓ Session exportée en CSV'],['Alerte','warning','▲ Signal GPS faible'],['Erreur','danger','✕ Boîtier introuvable']]){
  const c=box('Type='+t,340); c.layoutMode='HORIZONTAL'; c.counterAxisAlignItems='CENTER'; c.itemSpacing=12; c.paddingLeft=c.paddingRight=16; c.paddingTop=c.paddingBottom=12; c.cornerRadius=12; c.fills=[fill('surfaceAlt')]; c.strokes=[fill('border')]; c.strokeWeight=1;
  c.effects=[{type:'DROP_SHADOW',color:{r:0,g:0,b:0,a:0.24},offset:{x:0,y:6},radius:14,spread:0,visible:true,blendMode:'NORMAL'}];
  c.appendChild(text(label,'body',color)); toasts.push(c);
}
const tset=figma.combineAsVariants(toasts,page); tset.name='Toast'; tset.layoutMode='VERTICAL'; tset.itemSpacing=12; tset.paddingLeft=tset.paddingRight=tset.paddingTop=tset.paddingBottom=16; tset.x=600; tset.y=y; out.toast=tset.id;
// ---------- État vide
const empty=box('État vide',340); empty.itemSpacing=8; empty.counterAxisAlignItems='CENTER'; empty.paddingLeft=empty.paddingRight=16; empty.paddingTop=empty.paddingBottom=24; empty.cornerRadius=12; empty.fills=[fill('surface')]; empty.strokes=[fill('border')]; empty.strokeWeight=1;
empty.appendChild(text('Aucune session','headline','text')); empty.appendChild(text('Allumez le boîtier et roulez un tour.','caption','textDim'));
empty.x=1000; empty.y=y; out.vide=empty.id;
// ---------- Squelette
const sk=box('Squelette',340); sk.itemSpacing=8; sk.paddingLeft=sk.paddingRight=sk.paddingTop=sk.paddingBottom=12; sk.cornerRadius=12; sk.fills=[fill('surface')]; sk.strokes=[fill('border')]; sk.strokeWeight=1;
for(const w of [200,130,170]){const r=figma.createRectangle(); r.resize(w,16); r.cornerRadius=6; r.fills=[fill('surfaceAlt')]; sk.appendChild(r);}
sk.x=1400; sk.y=y; out.squelette=sk.id;
for(const n of [tile,sess,empty,sk]) page.appendChild(n);
return out;
