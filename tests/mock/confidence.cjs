// light % cut, tiers, and the rules that stay on the raw %
const open=require('./base.cjs');
(async()=>{const {browser,page,errors}=await open(1280);
console.log(JSON.stringify(await page.evaluate(()=>{const o={};const row=(id,mk,mean,sd)=>({id,market:mk,label:'Points',mean,sd,dist:'normal',fair:20.5});
 const P=(r,l)=>{const x=probAtLine(r,l),y=probAtLineRaw(r,l);return [x,y].map(z=>+(100*z.over/(z.over+z.under)).toFixed(1))};
 o.nba=[18.5,20.5,24.5,30.5].map(l=>P(row('NBA:e:1:nba_pts','nba_pts',23,5),l)); o.nfl=P(row('NFL:e:1:rec_yds','rec_yds',60,22),52.5); o.nhl=P(row('NHL:e:1:nhl_sog','nhl_sog',3,1),2.5); o.booksCurve=P({dist:'normal',mean:23,sd:5},20.5);
 o.uncut=[.55,.7,.9].map(p=>+pcUncut('NBA',pcPow(p,PC_K)).toFixed(4));
 o.tiers=[['NBA',.63,.06],['NBA',.62,.2],['NBA',.56,.02],['NBA',.55,.2],['NBA',.7,.05],['NFL',.63,.06],['NHL',.58,.08]].map(([s,p,e])=>s+' '+p+' '+e+' '+pfTier(p,e,s).k);
 // same picks qualify before and after: records logged raw vs logged cut
 let seed=7;const R=()=>(seed=seed*16807%2147483647)/2147483647,A=[],B=[];
 for(let i=0;i<4000;i++){const raw=.2+R()*.6,base={kind:'ou',sport:i%2?'NBA':'NFL',lab:(i%2?'NBA ':'NFL ')+'Points',market:'nba_pts',player:'p'+i,line:[1.5,8.5,18.5,24.5][i%4],pm:.42+R()*.16,oA:-110,oB:-110,y:R()<.5?1:0,act:10,eid:'e'+(i%9),start:'2026-12-20T00:00:00Z',game:'A @ B',k:'k'+i};A.push({...base,p:raw,pr:raw});B.push({...base,p:pcPow(raw,PC_K),pr:raw});}
 const cell={hit:.6,books:.5,n:200},pv={};for(const r of A)pv[pvKeyOf(r)]=cell;
 const key=L=>recapPlays(L).map(x=>x.r.k+x.pick).join(),kp=L=>recapPlays(L,pv).map(x=>x.r.k+x.pick).join(); o.cardSame=key(A)===key(B)&&key(A).length>10; o.pvSame=kp(A)===kp(B);
 const lk=L=>{const T=rcBuild(L.map(r=>({...r,start:new Date(Date.now()-864e5).toISOString()})));return JSON.stringify(T)};o.realFitSame=lk(A)===lk(B);
 STORE.rc={at:Date.now(),T:rcBuild(A.map(r=>({...r,start:new Date(Date.now()-864e5).toISOString()})))};
 const rr=row('NBA:e:1:nba_pts','nba_pts',23,5);o.realFrom70raw=+trueP('NBA','O',pcPow(.7,PC_K),rr).p.toFixed(4);o.expect=+rcP('NBA','O',.7,rr).p.toFixed(4);
 return o;})),errors.slice(0,2));await browser.close()})();
