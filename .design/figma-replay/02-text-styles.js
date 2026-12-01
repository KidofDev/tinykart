// use_figma — 02 : 12 styles de texte `type/*`. Testé le 2026-12-01. Idempotent.
// Noms de styles de police vérifiés : Inter « Semi Bold », Barlow Condensed « SemiBold », JetBrains Mono « Medium ».
const T={display:['Barlow Condensed','Bold',36,40,0.2,0],title:['Inter','Bold',22,28,-0.2,0],headline:['Inter','Semi Bold',17,22,0,0],body:['Inter','Regular',16,22,0,0],bodyStrong:['Inter','Semi Bold',16,22,0,0],label:['Inter','Semi Bold',12,16,1.4,1],caption:['Inter','Regular',13,18,0,0],mono:['JetBrains Mono','Medium',13,18,0,0],numericXL:['Barlow Condensed','Bold',112,116,0,0],numericL:['Barlow Condensed','SemiBold',56,60,0,0],numericM:['Barlow Condensed','SemiBold',32,36,0,0],numericS:['Barlow Condensed','SemiBold',20,24,0,0]};
const ids={};
if(figma.getLocalTextStyles().length) return {skip:true};
for(const k in T){const [f,s,sz,lh,ls,up]=T[k]; await figma.loadFontAsync({family:f,style:s});
 const st=figma.createTextStyle(); st.name='type/'+k; st.fontName={family:f,style:s}; st.fontSize=sz; st.lineHeight={unit:'PIXELS',value:lh}; st.letterSpacing={unit:'PIXELS',value:ls}; if(up) st.textCase='UPPER'; ids[k]=st.id;}
return ids;
