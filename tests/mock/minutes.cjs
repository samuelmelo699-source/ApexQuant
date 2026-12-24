// silent minutes test: live projections must not change
const open=require('./base.cjs');
(async()=>{const {page,browser,errors}=await open(1280);
const r=await page.evaluate(()=>{
  const N=['minutes','points','totalRebounds','assists','threePointFieldGoalsMade'];
  const mins=[35,34,32,30,28,24,22,20,18,15,12,11,10], out={};
  const team=(T,pre,last5)=>{ for(const [k,v] of [...REG.players]) if(v.sport==='NBA'&&v.teamId===T) REG.players.delete(k);
    mins.forEach((m,i)=>{const id=pre+i; REG.players.set('NBA:'+id,{sport:'NBA',teamId:T,playerId:id,playerName:pre+' '+i,posAbbr:['PG','SG','SF','PF','C'][i%5],group:['G','G','F','F','C'][i%5],status:'verified',useScore:(i<5?3000:0)+m,useMin:m,useSt:i<5?1:0,depthRank:1,exp:1});
      const g=[];for(let k=0;k<14;k++){const mm=k<5?m+last5(i):m;g.push({date:new Date(Date.now()-(k*2+2)*864e5).toISOString(),names:N,stats:[mm,Math.round(mm*.5),Math.round(mm*.2),Math.round(mm*.15),1].map(String),sc:'112-106'})}
      REG.logs['NBA:'+id]={t:Date.now(),games:g};});
    REG.rosterSync['NBA:'+T]=new Date().toISOString();};
  team('6','a',i=>i===1?4:0); team('7','b',()=>0);
  const mk=(eid)=>{const ev={eventId:eid,sport:'NBA',state:'pre',start:new Date(Date.now()+36e5).toISOString(),awayAbbr:'DAL',homeAbbr:'DEN',awayName:'Dallas Mavericks',homeName:'Denver Nuggets',away:'DAL',home:'DEN',awayTeamId:'6',homeTeamId:'7',odds:{},awayColors:[],homeColors:[]};REG.events.set('NBA:'+eid,ev);return ev;};
  const go=(eid,a,h)=>{const ev=mk(eid),P=paramsFor(ev);P.ratings={away:{...P.ratings.away,off:a,def:0},home:{...P.ratings.home,off:h,def:0}};Object.assign(P.lines,{spread:-3.5,total:228.5,homeMl:-160,awayMl:140});const s=simulate(ev,P);s.ev??=ev;if(h){s.avgHome+=6;s.avgAway-=6;}s.players=playerMarkets(ev,s);return s;};
  for (const [nm,a,h] of [['close',0,0],['blowout',-9,9]]) { const s=go('t'+nm,a,h);
    const o={margin:+(s.avgHome-s.avgAway).toFixed(1),live:s.players.filter(r=>/^nba_(pts|reb|pra|pr|stl)$/.test(r.market)).map(r=>[r.playerId,r.market,+r.mean.toFixed(3),+(r.sd||0).toFixed(3),r.mx?+r.mx.min.toFixed(2):null])};
    if (typeof nbaMinTest==='function') { const before=JSON.stringify(s.players.map(r=>[r.mean,r.sd,r.fair,r.mx?.min])); const t0=performance.now(),T=nbaMinTest(s); o.ms=+(performance.now()-t0).toFixed(1); o.same=before===JSON.stringify(s.players.map(r=>[r.mean,r.sd,r.fair,r.mx?.min]));
      o.a=Object.fromEntries([0,1,4,5,9].map(i=>[mins[i],[s.players.find(r=>r.playerId==='a'+i&&r.market==='nba_pts')?.mx.min.toFixed(1),...(T.get('a'+i+'|nba_pts')||[]).map(x=>x.toFixed(1))]]));
      o.keys=[...new Set([...T.keys()].map(k=>k.split('|')[1]))];
      o.tot=[0,1,2,3].map(v=>{const p=[...nbaMinutesPlan(s.ev,'6',s,v).plan.values()];return p.reduce((x,y)=>x+y.min,0).toFixed(0)});
      const r1=s.players.find(r=>r.playerId==='a1'&&r.market==='nba_pts'); STORE.propBook[r1.id]={line:16.5,over:-110,under:-110,t:Date.now()}; const sb=s.players.find(r=>r.playerId==='a1'&&r.market==='nba_stl'); if(sb)STORE.propBook[sb.id]={line:.5,over:-110,under:-110,t:Date.now()};
      logPredictions([s]); const L=PRED.byK.get(r1.id); o.logged={mn:L?.mn,mt3:L?.mt3,mu:L?.mu}; o.stl=sb?PRED.byK.get(sb.id)?.mt3??'none':'no row'; const n=L?.t; logPredictions([s]); o.noChurn=PRED.byK.get(r1.id).t===n; }
    out[nm]=o; }
  return out; });
const fs=require('fs'); fs.writeFileSync(process.argv[2],JSON.stringify([r.close.live,r.blowout.live]));
for(const k in r){delete r[k].live;console.log(k,JSON.stringify(r[k]))} console.log('errors',errors.length,errors.slice(0,3));await browser.close();})();
