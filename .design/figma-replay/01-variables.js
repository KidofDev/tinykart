// use_figma — 01 : collections de variables (Starter = 1 mode par collection).
// Testé le 2026-12-01 sur le fichier RT8VgqRaLRkKTuwSSRK24E : 8 collections, 150 variables.
// Idempotent : ne fait rien si le fichier a déjà des collections.
const hex = h => { h=h.replace('#',''); const n=i=>parseInt(h.substr(i,2),16)/255; return {r:n(0),g:n(2),b:n(4),a:h.length>6?n(6):1}; };
if ((await figma.variables.getLocalVariableCollectionsAsync()).length) return {skip:'exist'};
const ids = {}; const collections={};
function mk(name, modeName){ const c=figma.variables.createVariableCollection(name); c.renameMode(c.modes[0].modeId, modeName); collections[name]=c.id; return c; }
const dark = {bg:'#070B14',surface:'#0F1626',surfaceAlt:'#17203A',border:'#26324F',text:'#EEF3FF',textDim:'#9FB0D0',textFaint:'#7083A8',accent:'#5AA8FF',onAccent:'#04112B',accentSoft:'#5AA8FF29',faster:'#34D399',slower:'#FF6B5E',personalBest:'#C29BFF',warning:'#FFC44D',danger:'#FF7070',signalGood:'#34D399',signalFair:'#FFC44D',signalPoor:'#FF7070',pressed:'#FFFFFF14',scrim:'#000000B3',
 'speedScale/1':'#5A6CE0','speedScale/2':'#3C8EE0','speedScale/3':'#1FB0C8','speedScale/4':'#2FC98E','speedScale/5':'#8FDC45','speedScale/6':'#E6E33A','speedScale/7':'#FFF6B0',
 'sectors/1':'#56B4E9','sectors/2':'#F0E442','sectors/3':'#E08CC0','sectors/4':'#2BC4A0','sectors/5':'#B9A7FF','sectors/6':'#E8EAED'};
const light = {bg:'#EEF2FA',surface:'#FFFFFF',surfaceAlt:'#E2E8F5',border:'#C5CFE4',text:'#0A1226',textDim:'#4A5878',textFaint:'#6A7898',accent:'#0E5AA7',onAccent:'#FFFFFF',accentSoft:'#0E5AA71F',faster:'#08713F',slower:'#C2261D',personalBest:'#6A3BD0',warning:'#8A5300',danger:'#B3261E',signalGood:'#08713F',signalFair:'#8A5300',signalPoor:'#B3261E',pressed:'#0A122614',scrim:'#0A122699',
 'speedScale/1':'#3A2D96','speedScale/2':'#2A4CAE','speedScale/3':'#0D6AA3','speedScale/4':'#08806E','speedScale/5':'#3B8A24','speedScale/6':'#7A8C00','speedScale/7':'#A58A00',
 'sectors/1':'#0072B2','sectors/2':'#7A6A00','sectors/3':'#A8507E','sectors/4':'#007A5A','sectors/5':'#5B47C8','sectors/6':'#4A4F57'};
const scopeFor = k => (['bg','surface','surfaceAlt','scrim','pressed','accentSoft'].includes(k)) ? ['FRAME_FILL','SHAPE_FILL'] : k==='border' ? ['STROKE_COLOR'] : (k.startsWith('text')||k==='onAccent') ? ['TEXT_FILL','SHAPE_FILL'] : ['ALL_FILLS','STROKE_COLOR'];
for (const [cname,mode,tbl] of [['Couleurs Sombre','Sombre',dark],['Couleurs Clair','Clair',light]]){
  const c=mk(cname,mode); const m=c.modes[0].modeId;
  for(const k in tbl){const v=figma.variables.createVariable('color/'+k,c,'COLOR'); v.scopes=scopeFor(k); v.setValueForMode(m,hex(tbl[k])); v.setVariableCodeSyntax('WEB','var(--'+k.replace('/','-')+')'); ids[cname+':color/'+k]=v.id;}
}
const live = mk('Live','Toujours sombre'); const mv=live.modes[0].modeId;
const lv={neutral:'#070B14',faster:'#0B7140',slower:'#A11F1A',text:'#FFFFFF',textDim:'#E6EBF0',personalBest:'#D9C2FF',accent:'#B3D6FF','flash/faster':'#0F7F46','flash/slower':'#C62A22','flash/best':'#7446D6','flash/neutral':'#1C7EA8','glass/fill':'#FFFFFF1A','glass/border':'#FFFFFF38','tick/on':'#FFFFFF','tick/off':'#FFFFFF33'};
for(const k in lv){const v=figma.variables.createVariable('live/'+k,live,'COLOR'); v.scopes=['ALL_FILLS','STROKE_COLOR']; v.setValueForMode(mv,hex(lv[k])); ids['Live:live/'+k]=v.id;}
function nums(cname,prefix,obj,scopes){const c=mk(cname,'Valeur');const m=c.modes[0].modeId;for(const k in obj){const v=figma.variables.createVariable(prefix+'/'+k,c,'FLOAT');v.scopes=scopes;v.setValueForMode(m,obj[k]);ids[cname+':'+prefix+'/'+k]=v.id;}}
nums('Espacements','space',{'0':0,'1':4,'2':8,'3':12,'4':16,'5':20,'6':24,'8':32,'10':40,'11':44,'12':48,'16':64},['GAP','WIDTH_HEIGHT']);
nums('Rayons','radius',{xs:2,sm:6,md:12,lg:20,pill:999},['CORNER_RADIUS']);
nums('Mouvement','motion',{instant:0,fast:150,standard:250,emphasis:400,live:450,'gauge-tick':100,'gauge-stagger':12},[]);
const typo={display:[36,40,0.2],title:[22,28,-0.2],headline:[17,22,0],body:[16,22,0],bodyStrong:[16,22,0],label:[12,16,1.4],caption:[13,18,0],mono:[13,18,0],numericXL:[112,116,0],numericL:[56,60,0],numericM:[32,36,0],numericS:[20,24,0]};
const tc=mk('Typo','Valeur');const tm=tc.modes[0].modeId;
for(const k in typo){[['size','FONT_SIZE'],['line','LINE_HEIGHT'],['tracking','LETTER_SPACING']].forEach(([p,s],i)=>{const v=figma.variables.createVariable('type/'+k+'/'+p,tc,'FLOAT');v.scopes=[s];v.setValueForMode(tm,typo[k][i]);ids['Typo:type/'+k+'/'+p]=v.id;});}
const sh={'1/blur':6,'1/y':2,'1/opacity':0.18,'2/blur':14,'2/y':6,'2/opacity':0.24,'3/blur':24,'3/y':12,'3/opacity':0.32};
const sc=mk('Ombres','Valeur');for(const k in sh){const v=figma.variables.createVariable('shadow/'+k,sc,'FLOAT');v.scopes=[];v.setValueForMode(sc.modes[0].modeId,sh[k]);ids['Ombres:shadow/'+k]=v.id;}
return {collections, total:Object.keys(ids).length};
