// use_figma — 06a : frames d'icône d'app / splash (page « Design system »). GÉNÉRÉ par build-replay.mjs.
// NON TESTÉ : l'appel a été refusé par la limite Starter le 2026-12-01.
const hex=h=>({r:parseInt(h.substr(1,2),16)/255,g:parseInt(h.substr(3,2),16)/255,b:parseInt(h.substr(5,2),16)/255});
await figma.setCurrentPageAsync(figma.root.children.find(p=>p.name==='Design system'));
const frame=(name,size,bg,tks,x,y)=>{const f=figma.createFrame();f.name=name;f.resize(size,size);f.x=x;f.y=y;f.fills=bg?[{type:'SOLID',color:hex(bg)}]:[];f.clipsContent=true;for(const t of tks){const r=figma.createRectangle();r.x=t.x;r.y=t.y;r.resize(t.w,t.h);r.cornerRadius=t.r;r.fills=[{type:'SOLID',color:hex(t.lit?'#5AA8FF':'#2B3A5E')}];f.appendChild(r);}return f;};
const baseY=figma.currentPage.children.reduce((m,n)=>Math.max(m,n.y+n.height),0)+120;
const frames=[
 frame('Icône app iOS 1024',1024,'#070B14',[{"x":222,"y":564.8,"w":53.5,"h":167.2,"r":8.6,"lit":true},{"x":309.8,"y":519.3,"w":53.5,"h":212.7,"r":8.6,"lit":true},{"x":397.5,"y":473.9,"w":53.5,"h":258.1,"r":8.6,"lit":true},{"x":485.3,"y":428.4,"w":53.5,"h":303.6,"r":8.6,"lit":true},{"x":573,"y":382.9,"w":53.5,"h":349.1,"r":8.6,"lit":true},{"x":660.8,"y":337.5,"w":53.5,"h":394.5,"r":8.6,"lit":false},{"x":748.5,"y":292,"w":53.5,"h":440,"r":8.6,"lit":false}],0,baseY),
 frame('Android adaptatif — fond 108',108,'#070B14',[],1100,baseY),
 frame('Android adaptatif — premier plan 108',108,null,[{"x":30,"y":58.3,"w":4.4,"h":13.7,"r":0.7,"lit":true},{"x":37.3,"y":54.6,"w":4.4,"h":17.4,"r":0.7,"lit":true},{"x":44.5,"y":50.9,"w":4.4,"h":21.1,"r":0.7,"lit":true},{"x":51.8,"y":47.2,"w":4.4,"h":24.8,"r":0.7,"lit":true},{"x":59.1,"y":43.4,"w":4.4,"h":28.6,"r":0.7,"lit":true},{"x":66.3,"y":39.7,"w":4.4,"h":32.3,"r":0.7,"lit":false},{"x":73.6,"y":36,"w":4.4,"h":36,"r":0.7,"lit":false}],1240,baseY),
 frame('Splash 512',512,'#070B14',[{"x":111,"y":282.4,"w":26.7,"h":83.6,"r":4.3,"lit":true},{"x":154.9,"y":259.7,"w":26.7,"h":106.3,"r":4.3,"lit":true},{"x":198.8,"y":236.9,"w":26.7,"h":129.1,"r":4.3,"lit":true},{"x":242.6,"y":214.2,"w":26.7,"h":151.8,"r":4.3,"lit":true},{"x":286.5,"y":191.5,"w":26.7,"h":174.5,"r":4.3,"lit":true},{"x":330.4,"y":168.7,"w":26.7,"h":197.3,"r":4.3,"lit":false},{"x":374.3,"y":146,"w":26.7,"h":220,"r":4.3,"lit":false}],1400,baseY)];
return {frames:frames.map(f=>f.id)};
