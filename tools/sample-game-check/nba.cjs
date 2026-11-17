const g=require('./ext.cjs');
const code=['mulberry32','hashStr','clamp','SB_GUIDE','gaussR','num','statFrom','SB_PERIODS','sbSplitUnits','sbNbaRotation','sbNbaFive','sbNbaScript','sbNbaCredit'].map(n=>g(n)).join('\n');
const isSoc=()=>false, tipFor=()=>null, firstShotStats=()=>({cnt:{}});
eval(code.replace(/const (\w+) *=/g,'var $1 ='));
const P=(id,slot,min,pts,reb,ast,tpm,stl,blk)=>({id,name:id,slot,min,pts,reb,ast,tpm,stl,blk});
const mkT=pre=>{const L=[P(pre+'PG','S1',35,24,4.5,8,2.8,1.2,0.3),P(pre+'SG','S2',33,18,3.5,3.5,2.6,1.0,0.3),P(pre+'SF','S3',32,15,6,2.8,1.8,1.0,0.6),P(pre+'PF','S4',30,13,7.5,2.5,1.2,0.7,0.8),P(pre+'C','S5',29,14,11,2.2,0.3,0.7,1.6),
 P(pre+'B1','B1',24,10,3,2.5,1.4,0.7,0.2),P(pre+'B2','B2',20,8,4,1.5,0.8,0.5,0.4),P(pre+'B3','B3',20,7,3.5,1.8,1,0.6,0.3),P(pre+'B4','B4',17,5,3.5,1,0.4,0.4,0.6)];
 const st=L.slice(0,5),five=st.slice().sort((x,y)=>y.ast-x.ast),pg=five.shift();five.sort((x,y)=>x.reb-y.reb);const T={starters:[pg,...five],bench:L.slice(5),all:L};T.rot=sbNbaRotation(T,SB_PERIODS('NBA'));return T};
const T={a:mkT('a_'),h:mkT('h_')},ev={sport:'NBA',eventId:'x'};
const N=3000,tot={};let poss=0;
for(let i=0;i<N;i++){const sc=sbNbaScript(ev,{},112,114,i*7919+3,T);poss+=sc.N/2;const box={};for(const x of sc.plays)if(x.side==='a'&&x.kind!=='tip')sbNbaCredit(box,x);else if(x.side==='h'&&x.kind!=='tip'){/*defense credits*/const b2={};sbNbaCredit(b2,x);for(const[id,b]of Object.entries(b2))if(id.startsWith('a_')){box[id]=box[id]||{};for(const k in b)box[id][k]=(box[id][k]||0)+b[k]}}
 for(const[id,b]of Object.entries(box)){if(!id.startsWith('a_'))continue;const t=tot[id]||(tot[id]={pts:0,reb:0,ast:0,tpm:0,stl:0,blk:0,fga:0});for(const k in t)t[k]+=b[k]||0}}
console.log('poss/team',(poss/N).toFixed(1));
const sum={pts:0,reb:0,ast:0,tpm:0,stl:0,blk:0},psum={...sum};
for(const p of T.a.all){const t=tot[p.id]||{};const f=k=>((t[k]||0)/N).toFixed(1);console.log(p.id.padEnd(6),['pts','reb','ast','tpm','stl','blk'].map(k=>k+' '+f(k)+'/'+p[k]).join('  '),'fga',f('fga'));for(const k in sum){sum[k]+=(t[k]||0)/N;psum[k]+=p[k]}}
console.log('TEAM sim',Object.entries(sum).map(([k,v])=>k+' '+v.toFixed(1)).join(' '),'\nTEAM proj',Object.entries(psum).map(([k,v])=>k+' '+v.toFixed(1)).join(' '));
