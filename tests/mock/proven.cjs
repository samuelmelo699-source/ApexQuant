// Proven filter + Citizen Locks card and images in Prop Finder and Parlay Pieces
const open=require('./base.cjs');
(async()=>{for(const W of (process.env.WS||'1280,390').split(',').map(Number)){const {browser,page,errors,odds}=await open(W);
await page.waitForTimeout(1500);
await page.evaluate(()=>{
 APP.sport='NBA';const now=Date.now();STORE.pf={...(STORE.pf||{}),sub:'dvp',v3:1,priced:true,top10:true};
 const T=[['18','NYK','New York Knicks'],['2','BOS','Boston Celtics'],['13','LAL','Los Angeles Lakers'],['7','DEN','Denver Nuggets']];
 const mk=(id,a,h)=>{const ev={eventId:id,sport:'NBA',state:'pre',start:new Date(now+(id==='g1'?2:3)*60e3).toISOString(),awayTeamId:a[0],homeTeamId:h[0],awayAbbr:a[1],homeAbbr:h[1],awayName:a[2],homeName:h[2],awayColors:['1d428a'],homeColors:['008348'],odds:{}};REG.events.set('NBA:'+id,ev);
  const rows=[];for(const t of [a,h])['PG','SG','SF','PF','C'].forEach((p,i)=>{for(const n of [0,1]){const pid=t[1]+p+n;REG.players.set(`NBA|${t[0]}|${pid}`,{sport:'NBA',playerId:pid,playerName:`${n?'Backup':'Star'} ${t[1]}${p}`,teamId:t[0],group:p[p.length-1],posAbbr:p,status:'verified',useScore:30-n*15});
   for(const [m,mu,l] of [['nba_pts',22,20.5],['nba_reb',6,5.5],['nba_ast',7,6.5],['nba_3pm',2.4,2.5],['nba_pra',35,33.5]]){const r={id:`NBA:${id}:${pid}:${m}`,eventId:id,game:`${a[1]} @ ${h[1]}`,name:`${n?'Backup':'Star'} ${t[1]}${p}`,playerId:pid,team:t[1],slot:(n?'B':'S')+(i+1),market:m,label:{nba_pts:'Points',nba_reb:'Rebounds',nba_ast:'Assists',nba_3pm:'3-pointers',nba_pra:'Pts + Reb + Ast'}[m],mean:mu-n*mu/2,sd:Math.max(1,mu*.3),dist:'normal',fair:l,status:'verified'};rows.push(r);if(!n)STORE.propBook[r.id]={line:l,over:-115,under:-105,auto:true,t:now};}}});
  APP.simCache.set('NBA:'+id,{ev,players:rows,P:{lines:{}},avgHome:118,avgAway:114,gate:{players:true},at:now});};
 mk('g1',T[0],T[1]);mk('g2',T[2],T[3]);
 window.refreshAllSims=()=>{};window.dvpNbaPos=(id)=>/(PG|SG|SF|PF|C)\d$/.exec(id)?.[1]||'PG';
 window.dvpAllowed=(sp,pos,win,f)=>{const o={};let sd=(pos||'x').charCodeAt(0)*7+(String(f).length)*13;const rnd=()=>(sd=(sd*9301+49297)%233280)/233280;for(let i=1;i<=30;i++)o[String(i)]={v:5+rnd()*20,g:22};return o;};
 MS.checked.NBA=true;window.openDvp=()=>renderDvp();window.msLoad=()=>{};
 document.querySelector('#viewNav [data-view="props"]').click();});
await page.waitForTimeout(700);


await page.evaluate(()=>{const g=[27,19,28,22,17,30,21,25,18,26,23,29,20,24];window.logAll=(s,p,m)=>{const q={nba_pts:1,nba_reb:.28,nba_ast:.3,nba_3pm:.1,nba_pra:1.55}[m]||1;return g.map((v,i)=>({v:Math.round(v*q),opp:['MIA','CHI','ATL','PHI'][i%4],home:i%2,min:34,date:new Date(Date.now()-(i+1)*2*864e5).toISOString()}))};
 window.pfDayOK=()=>true;for(let i=1;i<=30;i++)REG.auto[teamKey('NBA',String(i))]={pf:108+i%12,pa:121-i%13,defPts:4-(i%13)*.6,offPts:0,adj:true};window.pfThin=()=>false;
 window.pbLegs=(sim)=>({legs:sim.players.filter(r=>/^S/.test(r.slot)&&/pts|reb|ast|pra/.test(r.market)).map((r,i)=>({r,ou:'o',line:Math.floor(r.mean*(.66+i%4*.04))+.5,price:[-245,-310,-275,-220][i%4],book:['FanDuel','DraftKings','Caesars'][i%3],get p(){const q=probAtLine(this.r,this.line);return q.over/(q.over+q.under)},cons:[.7,.74,.71,.67][i%4],alt:true}))});
 STORE.pf={...STORE.pf,sub:'pieces',proven:false};});

await page.evaluate(()=>{const c=(w,n,g,who)=>({w,n,g,hit:+(w/n).toFixed(3),books:.52,who,team:'X'});
 PV.d={from:'2026-12-14',ok:true,p:.63,days:{},now:{'P:NBA|NYKPG0':c(69,87,13,'a'),'P:NBA|BOSC0':c(24,30,8,'b'),'P:NBA|LALSG0':c(32,40,9,'c'),'P:NBA|DENPF1':c(20,26,8,'bench')}};PV.at=Date.now();
 for(const s of APP.simCache.values())for(const r of s.players)if(/^S/.test(r.slot)&&(r.playerId==='NYKPG0'&&r.market==='nba_pts'||r.playerId==='BOSC0'&&r.market==='nba_reb')){r.mean*=1.35}
 document.querySelectorAll('#boot,.boot,.splash').forEach(e=>e.remove());});
const go=async(sub,proven)=>{await page.evaluate(([sub,proven])=>{STORE.pf={...STORE.pf,sub,proven,top10:false};renderChrome();renderPropFinder(true)},[sub,proven]);await page.waitForTimeout(700);
 return page.evaluate(()=>({cards:document.querySelectorAll('.pf-row,.pc').length,tags:[...document.querySelectorAll('.pf-proven,.pc-pick i.pv')].map(x=>(x.closest('.pf-row,.pc').querySelector('.pf-name,.pc-who b')?.innerText||'').trim()+' | '+(x.closest('.pf-row,.pc').querySelector('.pf-pill,.pc-pick')?.innerText||'').replace(/\n/g,' ')+' | '+x.innerText),sw:document.documentElement.scrollWidth}))};
for(const [s,p] of [['props',false],['props',true],['pieces',false],['pieces',true]])console.log(W,s,p,JSON.stringify(await go(s,p)));
if(process.env.ORDER){await go('pieces',false);console.log(await page.evaluate(()=>PP.list.map(x=>`${x.r.label} ${x.ou} ${x.line} proj ${x.r.mean.toFixed(1)} raw ${Math.round(x.cush*100)}% swing ${x.r.sd.toFixed(1)} beat ${ppBeat(x).toFixed(2)}`)));}
for(const [sub,sel,n] of [['props','.pf-row','card'],['pieces','.pc','piece']]){await go(sub,true);
await page.evaluate(sel=>{document.getElementById('SHOT')?.remove();const w=document.createElement('div');w.id='SHOT';w.style.cssText='position:absolute;left:0;top:0;width:374px;z-index:2147483647;background:#050608;padding:8px';w.append(document.querySelector(sel).cloneNode(true));document.documentElement.append(w)},sel);await page.waitForTimeout(500);
await page.locator('#SHOT').screenshot({path:`/tmp/pv_${n}_${W}.png`});await page.evaluate(()=>document.getElementById('SHOT').remove());}
await page.evaluate(()=>{const d='2026-12-24';PVR.sum={'2026-12-22':{NBA:{n:1,w:1,l:0,v:0,u:.4}},'2026-12-23':{NBA:{n:29,w:17,l:1,v:3,u:4.73}}};PVR.days['2026-12-23']=[...Array(17).fill(1),0].map((y,i)=>({id:'x'+i,sport:'NBA',eid:'e'+i%6,name:'P'+i,game:'A @ B',ou:'o',line:5.5,lab:'Points',price:-280,y,act:7,start:'2026-12-24T00:00:00Z'}));PVR.day='2026-12-23';window.serverJSON=async()=>({});const w=document.createElement('div');w.id='SHOT';w.style.cssText='position:absolute;left:0;top:0;width:'+(innerWidth>700?900:390)+'px;z-index:2147483647;background:#050608;padding:8px';w.innerHTML=pvrHtml();document.documentElement.append(w)});await page.waitForTimeout(300);
for(const on of [0,1]){await page.evaluate(on=>{STORE.pf.pvrU=!!on;document.querySelector('#SHOT').innerHTML=pvrHtml()},on);await page.waitForTimeout(200);console.log('locks',on,await page.evaluate(()=>[document.querySelector('#SHOT').innerText.replace(/\n/g,' '),document.querySelector('#SHOT').scrollWidth<=document.querySelector('#SHOT').clientWidth]));await page.locator('#SHOT').screenshot({path:`/tmp/locks${on}_${W}.png`});}
await page.evaluate(()=>{pvrClick({dataset:{pvr:'units'}})});console.log('toggle saves',await page.evaluate(()=>STORE.pf.pvrU));
if(W===390){const u=await page.evaluate(async()=>{let c;const o=document.createElement.bind(document);document.createElement=(t)=>{const e=o(t);if(t==='canvas')c=e;return e};window.shotImg=async()=>null;try{await pvrImage('2026-12-23')}catch(e){}return c?.toDataURL('image/png')});require('fs').writeFileSync('/tmp/IMGOUT.png',Buffer.from(u.split(',')[1],'base64'))}
console.log(W,errors);await browser.close();}})();