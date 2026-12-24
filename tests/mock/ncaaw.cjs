// NCAAW tab: pregame line, checklist, near misses
const open=require('./base.cjs');
const W=+process.argv[2]||1280, SUB=process.argv[3]||'live';
const now=Date.now(), iso=t=>new Date(t).toISOString();
const team=(id,abbr,name,conf,color)=>({id,abbreviation:abbr,displayName:name,shortDisplayName:name.split(' ').slice(0,-1).join(' ')||name,conferenceId:conf,color,alternateColor:'ffffff',logo:''});
const T={uc:team('41','UCONN','UConn Huskies',4,'0c2340'),bu:team('2086','BUT','Butler Bulldogs',4,'13294b'),sc:team('2579','SC','South Carolina Gamecocks',23,'73000a'),
 ms:team('344','MSST','Mississippi State Bulldogs',23,'5d1725'),lsu:team('99','LSU','LSU Tigers',23,'461d7c'),ark:team('8','ARK','Arkansas Razorbacks',23,'9d2235'),
 iowa:team('2294','IOWA','Iowa Hawkeyes',7,'ffcd00'),neb:team('158','NEB','Nebraska Cornhuskers',7,'e41c38'),tx:team('251','TEX','Texas Longhorns',23,'bf5700'),ok:team('201','OU','Oklahoma Sooners',23,'841617')};
const comp=(id,h,a,hs,as,state,period,clock,odds,start)=>({id,date:iso(start),status:{period,displayClock:clock,type:{state,completed:state==='post',shortDetail:state}},
 competitions:[{date:iso(start),neutralSite:false,odds:odds?[odds]:[],competitors:[{homeAway:'home',team:h,score:String(hs),linescores:[]},{homeAway:'away',team:a,score:String(as),linescores:[]}]}]});
const board={events:[
 comp('9001',T.uc,T.bu,64,44,'in',3,'1:30',null,now-80*60e3),
 comp('9002',T.iowa,T.neb,22,20,'in',2,'0:30',null,now-45*60e3),
 comp('9003',T.sc,T.ms,58,48,'in',3,'5:00',null,now-70*60e3),
 comp('9004',T.lsu,T.ark,0,0,'pre',0,'0:00',{details:'LSU -8.5',overUnder:148.5,homeTeamOdds:{moneyLine:-380,spreadOdds:-110,favorite:true},awayTeamOdds:{moneyLine:290,spreadOdds:-110},overOdds:-110,underOdds:-110},now+100*60e3),
 comp('9006',team('2737','WIN','Winthrop Eagles',47,'872434'),team('2429','CHAR','Charlotte 49ers',62,'046a38'),0,0,'pre',0,'0:00',null,now+150*60e3),
 comp('9005',T.tx,T.ok,0,0,'pre',0,'0:00',{details:'TEX -3.5',overUnder:150.5,homeTeamOdds:{moneyLine:-170,spreadOdds:-110,favorite:true},awayTeamOdds:{moneyLine:140,spreadOdds:-110},overOdds:-110,underOdds:-110},now+110*60e3)]};
const tstat=(fg,tp,ft,oreb,dreb,to,pf)=>[{name:'fieldGoalsMade-fieldGoalsAttempted',displayValue:fg},{name:'threePointFieldGoalsMade-threePointFieldGoalsAttempted',displayValue:tp},{name:'freeThrowsMade-freeThrowsAttempted',displayValue:ft},{name:'offensiveRebounds',displayValue:String(oreb)},{name:'defensiveRebounds',displayValue:String(dreb)},{name:'totalRebounds',displayValue:String(oreb+dreb)},{name:'turnovers',displayValue:String(to)},{name:'fouls',displayValue:String(pf)}];
const players=(tid,list)=>({team:{id:tid},statistics:[{labels:['MIN','FG','3PT','FT','OREB','DREB','REB','AST','STL','BLK','TO','PF','PTS'],athletes:list.map(([id,n,pos,st,pts,reb,pf,fga,blk])=>({athlete:{id,displayName:n,shortName:n,position:{abbreviation:pos}},starter:st,stats:['30',`${Math.round(fga*0.45)}-${fga}`,'1-3','2-2','1',String(reb-1),String(reb),'2','1',String(blk),'2',String(pf),String(pts)]}))}]});
const fouls=(tid,per,n)=>Array.from({length:n},()=>({period:{number:per},team:{id:tid},type:{text:'Personal Foul'},text:'foul'}));
const sums={
 '9001':{boxscore:{teams:[{team:{id:'41'},statistics:tstat('26-55','6-18','6-8',8,24,9,10)},{team:{id:'2086'},statistics:tstat('17-52','4-16','6-9',9,20,14,12)}]},plays:[],pickcenter:[{overUnder:136.5,details:'UCONN -14.5'}]},
 '9002':{boxscore:{teams:[{team:{id:'2294'},statistics:tstat('9-35','2-14','2-3',6,14,6,7)},{team:{id:'158'},statistics:tstat('8-33','1-12','3-4',7,13,5,8)}]},plays:[...fouls('2294',2,3),...fouls('158',2,4)],pickcenter:[{overUnder:150.5}]},
 '9003':{boxscore:{teams:[{team:{id:'2579'},statistics:tstat('22-50','5-14','9-12',10,22,10,11)},{team:{id:'344'},statistics:tstat('18-46','6-17','6-8',6,18,9,13)}]},
   players:[players('2579',[['1','Paopao','G',true,14,3,2,11,0],['2','Fulwiley','G',true,10,2,1,9,0],['3','Feagin','C',true,8,9,2,7,2]]),players('344',[['9','Carter','G',true,18,4,2,13,0]])],
   plays:[{period:{number:1},homeScore:20,awayScore:6},{period:{number:2},homeScore:44,awayScore:20},{period:{number:2},homeScore:46,awayScore:26},{period:{number:3},homeScore:58,awayScore:48}],pickcenter:[{overUnder:141.5,details:'SC -22.5'}]}};
const oddsEv=(h,a,tot,ou,favName,sp)=>({home_team:h,away_team:a,commence_time:iso(now-60*60e3),bookmakers:[{key:'draftkings',title:'DraftKings',markets:[{key:'totals',outcomes:[{name:'Over',point:tot,price:-110},{name:'Under',point:tot,price:-110}]},...(sp?[{key:'spreads',outcomes:[{name:favName,point:-sp,price:-108},{name:'other',point:sp,price:-112}]}]:[])]}]});
const odds=[oddsEv('UConn Huskies','Butler Bulldogs',162.5),oddsEv('Iowa Hawkeyes','Nebraska Cornhuskers',140.5),oddsEv('South Carolina Gamecocks','Mississippi State Bulldogs',132.5,0,'South Carolina Gamecocks',10.5)];
let dayN=0;
const posts=[];const route=(u,r)=>{
 if(u.includes('/api/kalshi?'))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({list:[{a:'Charlotte 49ers',h:'Winthrop Eagles',total:127.5}]})});
 if(u.includes('/api/data/wenear')){if(r.request().method()==='POST')posts.push(r.request().postDataJSON());return r.fulfill({status:200,contentType:'application/json',body:'[]'})}

 if(u.includes('womens-college-basketball/scoreboard')){ const d=(u.match(/dates=(\d+)/)||[])[1]; const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date()).replace(/-/g,'');
   if(d && d<today){ dayN++; const ids=[...Object.values(T),team('2737','WIN','Winthrop Eagles',47,'872434'),team('2429','CHAR','Charlotte 49ers',62,'046a38')]; const ev=[]; for(let i=0;i<6;i++){const h=ids[(dayN+i)%ids.length],a=ids[(dayN+i+3)%ids.length]; const st=x=>(parseInt(x.id)%17)-8; const nz=((dayN*37+i*53)%23)-11; const hs=66+st(h)+Math.round(nz/2), as=63+st(a)-Math.round(nz/2);
     ev.push({id:`${d}${i}`,status:{period:4,type:{completed:true,state:'post'}},competitions:[{date:iso(now-86400e3),neutralSite:false,competitors:[{homeAway:'home',team:{id:h.id,abbreviation:h.abbreviation},score:String(hs),statistics:[{name:'fieldGoalsAttempted',displayValue:'60'},{name:'fieldGoalsMade',displayValue:'25'},{name:'freeThrowsAttempted',displayValue:'14'}]},{homeAway:'away',team:{id:a.id,abbreviation:a.abbreviation},score:String(as),statistics:[{name:'fieldGoalsAttempted',displayValue:'58'},{name:'fieldGoalsMade',displayValue:'23'},{name:'freeThrowsAttempted',displayValue:'12'}]}]}]});}
     return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({events:ev})}); }
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(board)}); }
 if(u.includes('womens-college-basketball/summary')){ const id=(u.match(/event=(\w+)/)||[])[1]; return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(sums[id]||{boxscore:{teams:[]}})}); }
 if(u.includes('womens-college-basketball/teams/')){ return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({events:[]})}); }
 if(!process.env.KAL&&u.includes('/api/data/lines')&&u.includes('WCBB')) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{t:now-3600e3,list:[{home_team:'Charlotte 49ers',away_team:'Winthrop Eagles',commence_time:iso(now+150*60e3),bookmakers:[{key:'draftkings',title:'DraftKings',markets:[{key:'totals',outcomes:[{name:'Over',point:128.5,price:-110},{name:'Under',point:128.5,price:-110}]},{key:'spreads',outcomes:[{name:'Charlotte 49ers',point:-4.5,price:-112},{name:'Winthrop Eagles',point:4.5,price:-108}]},{key:'h2h',outcomes:[{name:'Charlotte 49ers',price:-200},{name:'Winthrop Eagles',price:165}]}]},{key:'fanduel',title:'FanDuel',markets:[{key:'spreads',outcomes:[{name:'Charlotte 49ers',point:-4.5,price:-110},{name:'Winthrop Eagles',point:4.5,price:-110}]}]}]}]}])});
 if(u.includes('/api/odds/basketball_wncaab/odds')) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(odds)});
};
(async()=>{for(const W of [390,1440]){const {browser,page,errors,odds:od}=await open(W,{route});
await page.evaluate(()=>{SERVER.on=true;SERVER.proxy=true;document.querySelectorAll('#boot,.boot,.splash').forEach(e=>e.remove());APP.sport='CBB';STORE.we={...(STORE.we||{}),sub:'live',preAll:true};renderChrome();document.querySelector('#viewNav [data-view="wedge"]').click()});
await page.waitForTimeout(6000);
await page.evaluate(()=>{WE.nearAt=0;WE.nearDirty=true;return weSync()});
console.log(W,await page.evaluate(()=>({cards:[...document.querySelectorAll('.wc-card')].map(c=>c.innerText.replace(/\s+/g,' ').slice(0,420)),near:weSt().near.map(x=>[x.nk,x.m,x.line,x.gap,x.p,x.fg]),sw:document.documentElement.scrollWidth,ue:ueSt().lines['WNCAA:9006']})));
await page.locator('#weWrap').screenshot({path:`/tmp/we_live_${W}.png`});
await page.evaluate(()=>{weSt().sub='pre';weRender()});await page.waitForTimeout(300);
console.log(await page.evaluate(()=>[...document.querySelectorAll('.wc-card')].map(c=>c.innerText.replace(/\s+/g,' ').slice(0,330)).filter(x=>/Winthrop|WIN/.test(x))),await page.evaluate(()=>{const g=WE.games.find(x=>x.id.endsWith('9006'));return [g.pre,g.preSrc]}));
await page.locator('#weWrap').screenshot({path:`/tmp/we_pre_${W}.png`});
console.log(await page.evaluate(()=>{const x=weSt().near[0];if(!x)return 'none';WE.season.days.z={g:[[x.eid,'1','2',90,80]]};weGradeOld();return [x.y,x.fin,x.line]}),'posted',posts.length,posts[0]?.log?.length,'errors',errors);await browser.close()}})();