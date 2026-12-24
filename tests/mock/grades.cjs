// letter grades keep their meaning after the cut
const open=require('./base.cjs');(async()=>{const {browser,page,errors}=await open(1280);
console.log(JSON.stringify(await page.evaluate(()=>{const O=['A+','A','A-','B+','B','B-','C+','C','D'],old=[[.80,'A+'],[.74,'A'],[.70,'A-'],[.66,'B+'],[.62,'B'],[.58,'B-'],[.55,'C+'],[.52,'C']];APP.sport='NBA';
let same=0,one=0,n=0,noShift=0,up=0,dn=0;let seed=3;const R=()=>(seed=seed*16807%2147483647)/2147483647;
for(let i=0;i<20000;i++){const raw=.52+R()*.33,h=Math.round(3+R()*6)/10,hs=.35+R()*.3,df=.9+R()*.2;window.pfHit=(r,w)=>w==='L10'?{n:10,rate:h,hits:h*10}:{n:25,rate:hs,hits:12};const r={mx:{defF:df},market:'nba_pts'};
const d=Math.max(0,Math.min(1,.5+(df-1)*2.5)),g=.55*raw+.2*h+.15*hs+.1*d,a=old.find(x=>g>=x[0])?.[1]||'D',g2=.55*pcPow(raw,PC_K)+.2*h+.15*hs+.1*d,ns=old.find(x=>g2>=x[0])?.[1]||'D',b=pfGrade(r,'O',pcPow(raw,PC_K)).g,k=O.indexOf(b)-O.indexOf(a);n++;if(!k)same++;if(k<0)up++;if(k>0)dn++;if(ns===a)noShift++}
return {sameLetter:(100*same/n).toFixed(0),withoutShift:(100*noShift/n).toFixed(0),up:(100*up/n).toFixed(0),down:(100*dn/n).toFixed(0),t:[[.54,.02],[.539,.2],[.6,.019],[.63,.06]].map(([p,e])=>pfTier(p,e,'NFL').k),nhl:pfTier(.52,.03,'NHL').k}})),errors);await browser.close()})();
