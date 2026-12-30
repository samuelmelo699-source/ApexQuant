import {createHash} from 'node:crypto'
import {getStore} from '@netlify/blobs'
import {BOOKS,SPORTS,etDayOf,odds} from './_shared.mjs'
import {limits,evaluate,quote} from './_ue-core.mjs'
export const config={schedule:'*/2 * * * *'}
const path={NBA:'basketball/nba',NFL:'football/nfl'}
const read=(st,k)=>st.get(k,{type:'json'})
async function feed(lg,url){
 const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path[lg]+'/'+url,{signal:AbortSignal.timeout(5000)})
 if(!r.ok)throw Error('ESPN '+r.status)
 return r.json()
}
async function cached(st,lg,now){
 const all=[]
 const passive=await read(st,'ue-quotes-v1/'+SPORTS[lg])
 if(passive?.t<=now&&now-passive.t<=90000)all.push(...passive.list)
 for(const markets of ['totals','h2h,spreads,totals','h2h,totals']){
  const key=SPORTS[lg]+'/odds?bookmakers='+BOOKS+'&markets='+markets+'&oddsFormat=american'
  const v=await read(st,'oddscache/'+createHash('sha256').update(key).digest('hex').slice(0,40))
  if(v?.t<=now&&now-v.t<=90000)all.push(...JSON.parse(v.body))
 }
 return all
}
const name=t=>t.toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^la(clippers|lakers|rams|chargers)$/,'losangeles$1')
function match(x,e){
 const team=side=>e.competitions[0].competitors.find(t=>t.homeAway===side)?.team?.displayName
 return x?.home_team&&x.away_team&&team('home')&&team('away')&&Math.abs(Date.parse(x.commence_time)-Date.parse(e.date))<3600000&&
 name(x.home_team)===name(team('home'))&&name(x.away_team)===name(team('away'))
}
function best(list,e,now){
 return list.filter(x=>match(x,e)).map(x=>quote(x,now)).filter(Boolean).sort((a,b)=>b.t-a.t)[0]
}
function state(e){
 const c=e.competitions[0].competitors
 const pts=c.map(x=>/^\d+$/.test(String(x.score))?Number(x.score):NaN)
 const q=e.status.period,clock=e.status.clock
 if(pts.length!==2||!pts.every(Number.isFinite))return null
 return {pts:pts[0]+pts[1],margin:Math.abs(pts[0]-pts[1]),q,clock,score:pts.join('-')}
}
export async function scan(st,lg,day,now,api=feed){
 const key='ue-study-v1/'+lg+'/'+day
 const saved=await st.getWithMetadata(key,{type:'json'})
 const data=saved?.data||{games:{},counts:{}}
 const inc=k=>data.counts[k]=(data.counts[k]||0)+1
 const pending=Object.values(data.games).some(g=>g.rows.length&&g.final==null)
 if(day!==etDayOf(now)&&!pending)return
 if(data.next>now)return
 const board=await api(lg,'scoreboard?dates='+day.replaceAll('-',''))
 if(!Array.isArray(board.events))throw Error('Incomplete scoreboard')
 const active=[]
 for(const e of board.events){
  if(etDayOf(e.date)!==day)continue
  const s=state(e),g=data.games[e.id]
  if(!s)continue
  if(e.status.type.completed&&g&&s.pts>0&&(lg==='NFL'||s.margin>0)&&g.final==null&&g.rows.every(x=>s.pts>=x.pts))g.final=s.pts
  if(e.status.type.state!=='in'||e.status.type.completed||!(s.q>=1&&s.q<=4)||!Number.isFinite(s.clock))continue
  const min=s.q*(lg==='NBA'?12:15)-s.clock/60
  if(min>=limits[lg].start&&min<=limits[lg].end)active.push({e,s,min})
 }
 data.at=now
 data.next=active.length?0:Math.min(now+1800000,...board.events.map(e=>e.status.type.state==='in'?now+120000:Date.parse(e.date)).filter(t=>t>now),pending?now+240000:Infinity)
 if(active.length){
  let lines=await cached(st,lg,now)
  const cap=Math.min(120,Math.floor(Number(process.env['UE_STUDY_'+lg+'_CALLS'])||0))
  if(cap>0&&active.some(({e})=>!best(lines,e,now))){
   // Atomic slot reservation. No additional odds calls unless explicitly configured.
   const slot=(data.slot||0)+1
   if(slot<=cap){
    data.slot=slot
    const lock=await st.setJSON('ue-budget-v1/'+lg+'/'+day+'/'+slot,{at:now},{onlyIfNew:true})
    if(lock?.modified===true){
     inc('paidAttempts')
     try{const r=await odds(SPORTS[lg]+'/odds',{bookmakers:BOOKS,markets:'totals',oddsFormat:'american'})
      lines=lines.concat(r.data)}catch{inc('providerErrors')}
    }
   }
  }
  const before=etDayOf(Date.parse(day+'T12:00:00Z')-86400000)
  const pre=(await Promise.all([day,before].map(d=>read(st,'lines/'+lg+'/'+d)))).flat().filter(Boolean).sort((a,b)=>b.t-a.t)
  async function collect({e,s,min}){
   inc('checks')
   const g=data.games[e.id]||={id:e.id,lg,match:e.shortName,rows:[]}
   const at=Date.now()
   const q=best(lines,e,at)
   if(!q){inc('noQuote');return}
   if(g.rows.some(x=>x.t===q.t&&x.book===q.book&&x.line===q.line&&x.price===q.price)){inc('repeat');return}
   let opener=g.pre
   if(!opener)for(const v of pre){
    if(!(v.t<Date.parse(e.date)))continue
    const ev=v.list?.find(x=>match(x,e)&&v.t<Date.parse(x.commence_time))
    const pq=quote(ev,v.t,false)
    if(pq){opener=pq.line;g.preAt=v.t;break}
   }
   let d=null
   try{d=await api(lg,'summary?event='+e.id)}catch{inc('feedErrors')}
   const comp=d?.header?.competitions?.[0]
   if(!opener&&comp&&String(comp.id)===String(e.id)){
    const close=d.pickcenter?.[0]?.total?.under?.close?.line
    if(/^u\d+(\.5)?$/i.test(close)){opener=Number(close.slice(1));g.preSource='ESPN close'}
   }
   if(opener)g.pre=opener
   const raw={...s,...q,at,min,pre:opener??null}
   const scores=comp?.competitors?.map(t=>Number(t.score))||[]
   const aligned=String(comp?.id)===String(e.id)&&comp.status?.type?.state==='in'&&scores.length===2&&scores[0]+scores[1]===s.pts&&Math.abs(scores[0]-scores[1])===s.margin
   const entry=opener&&aligned&&Date.now()-q.t<=90000&&Date.now()-now<45000?evaluate(lg,raw,d):null
   if(!entry)inc(!opener?'noPre':!aligned?'unsynced':'missingInputs')
   g.rows.push(entry||raw)
   inc('quotes')
  }
  for(let i=0;i<active.length;i+=6)await Promise.all(active.slice(i,i+6).map(collect))
 }
 const result=await st.setJSON(key,data,saved?.etag?{onlyIfMatch:saved.etag}:{onlyIfNew:true})
 if(result?.modified===false)throw Error('Concurrent study update')
}
export default async function(){
 if(process.env.UE_STUDY_OFF==='1')return
 const st=getStore({name:'apexquant',consistency:'strong'}),now=Date.now()
 const days=[etDayOf(now),etDayOf(now-86400000)]
 const jobs=await Promise.allSettled(Object.keys(limits).flatMap(lg=>days.map(day=>scan(st,lg,day,now))))
 if(jobs.some(r=>r.status==='rejected'))throw Error('One or more UnderEdge study feeds failed')
}
