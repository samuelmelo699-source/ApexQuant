// pull named top-level functions/consts out of index.html by brace matching
const fs=require('fs');const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'../../index.html'),'utf8');
function grab(name){
  let re=new RegExp('^(function '+name+'\\(|const '+name+' *=|var '+name+' *=)','m');const m=re.exec(src);if(!m)throw name;
  let i=m.index;
  if(m[0].startsWith('function')){let d=0,j=src.indexOf('{',i);for(;j<src.length;j++){const c=src[j];if(c==='{')d++;else if(c==='}'){d--;if(!d)break}}return src.slice(i,j+1)}
  // const: until line end with ; at depth 0
  let d=0,j=i;for(;j<src.length;j++){const c=src[j];if('{(['.includes(c))d++;else if('})]'.includes(c))d--;else if(c===';'&&d===0)break}return src.slice(i,j+1)
}
module.exports=grab;
