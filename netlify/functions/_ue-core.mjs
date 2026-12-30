import errors from './_ue-errors.mjs'
const finite=Number.isFinite
const round=x=>Math.round(1000*x)/1000
export const limits={NBA:{start:6,end:42,watch:8,pref:[14,22],buffers:[6,7,8],step:3},NFL:{start:8,end:52,watch:5.5,pref:[8,14],buffers:[2.5,3.5,4.5],step:4}}
export function quote(ev,at,live=true){
 const rows=[]
 for(const b of ev?.bookmakers||[]){
  const m=b.markets?.find(x=>x.key==='totals')
  const t=Date.parse(m?.last_update||b.last_update)
  if(!b.key||!finite(t)||t>at||live&&(at-t>90000||t<Date.parse(ev.commence_time)))continue
  for(const x of m?.outcomes||[]){
   if(x.name!=='Under'||!finite(x.price)||Math.abs(x.price)<100||!(x.point>0)||!Number.isInteger(x.point*2))continue
   if(!m.outcomes.some(y=>y.name==='Over'&&y.point===x.point))continue
   rows.push({book:b.key,line:x.point,price:x.price,t});break
  }
 }
 if(!rows.length)return null
 const unique=[...new Map(rows.sort((a,b)=>a.t-b.t).map(q=>[q.book,q])).values()]
 rows.splice(0,rows.length,...unique.sort((a,b)=>a.line-b.line))
 const line=rows[Math.floor((rows.length-1)/2)].line
 return rows.filter(x=>x.line===line).sort((a,b)=>b.price-a.price)[0]
}
function nba(d,min){
 const ps=d?.plays
 if(!ps?.length||ps[0].period?.number!==1)return null
 let fg=0,ft=0,n=0,th=0,points=0,orb=0,to=0,recent=0
 for(const p of ps){
  const a=p.pointsAttempted, s=String(p.clock?.displayValue).split(':')
  const m=12*p.period?.number-(s.length>1?+s[0]:0)-s.at(-1)/60
  if(!finite(m)||m>min+.1)return null
  const text=(p.type?.text||'')+' '+(p.text||'')
  let v=0
  if(p.shootingPlay&&(a===2||a===3)){
   fg++;v=1
   if(a===3){n++;if(p.scoringPlay)th++}
   if(p.scoringPlay)points+=a
  }else if(a===1){ft++;v=.44}
  else if(/offensive rebound/i.test(text)){orb++;v=-1}
  else if(/turnover/i.test(text)){to++;v=1}
  if(m>min-6)recent+=v
 }
 const poss=fg+.44*ft-orb+to
 if(fg<10||poss<=0||recent<0)return null
 const pace=poss*24/min,three=n?th/n:0,efg=points/(2*fg)
 const shooting=n>=20&&three>=.45&&efg>=.60
 const slowing=min>=12&&poss>recent&&recent/6<=(poss-recent)/(min-6)*.92
 return {pace:round(pace),three:round(three),efg:round(efg),n,shooting,slowing}
}
function nfl(d){
 const drives=(d?.drives?.previous||[]).filter(x=>x.end&&x.offensivePlays>0)
 if(drives.length<3||drives[0].start?.period?.number!==1)return null
 const scores=d.scoringPlays||[]
 const returns=scores.some(p=>/touchdown/i.test(p.type?.text)&&/return|interception|fumble recovery/i.test(p.type.text+' '+p.text))
 const short=drives.some(x=>finite(x.start?.yardLine)&&x.start.yardLine<=40&&/touchdown/i.test(x.displayResult||x.result)&&!/interception|fumble/i.test(x.displayResult||''))
 const explosive=scores.filter(p=>/touchdown/i.test(p.type?.text)&&Number(p.text?.match(/(\d+)\s*(?:yd|yard)/i)?.[1])>=40).length
 const spp=a=>{
  let secs=0,n=0
  for(const x of a){
   const m=x.timeElapsed?.displayValue?.match(/^(\d+):(\d+)$/)
   if(!m)return null
   secs+=60*Number(m[1])+Number(m[2]);n+=x.offensivePlays
  }
  return n>=6?secs/n:null
 }
 const now=spp(drives.slice(-2)),prev=spp(drives.slice(0,-2))
 return {drives:drives.length,returns,short,explosive,unusual:returns||short||explosive>=2,
 seconds:now==null?null:round(now),slowing:prev!=null&&now!=null&&now>=30&&now>=prev*1.08}
}
export function evaluate(lg,s,d){
 const c=limits[lg]
 if(!c||![s.min,s.pre,s.line,s.pts,s.margin,s.price].every(finite)||s.min<c.start||s.min>c.end||s.pre<=0||Math.abs(s.price)<100||s.line<=s.pts)return null
 const ball=lg==='NBA',len=ball?48:60,delta=s.line-s.pre
 const f=ball?nba(d,s.min):nfl(d)
 if(!f)return null
 const projected=s.pts+s.pre*(1-s.min/len)
 const sample=errors[lg][Math.round(s.min/c.step)*c.step]
 const residual=s.line-projected
 const win=sample.filter(x=>x<residual-1e-7).length
 const push=sample.filter(x=>Math.abs(x-residual)<1e-7).length
 const p=(win+1)/(sample.length-push+2)
 const breakEven=s.price>0?100/(100+s.price):-s.price/(100-s.price)
 const preferred=delta>=c.pref[0]&&delta<=c.pref[1]
 const signals=[]
 if(preferred)signals.push('inflation')
 if(f.shooting||f.unusual)signals.push(ball?'shooting':'scoring')
 if(f.slowing)signals.push(ball?'pace':'clock')
 const trap=ball?s.min>=36&&s.margin<=12:
  (s.min>=45&&s.margin<=8)||d.situation?.isRedZone===true||(finite(d.situation?.distanceToGoal)&&d.situation.distanceToGoal<=20)
 const eligible=!trap&&delta>=c.watch&&signals.length>0&&p>=.60&&p>breakEven
 return {...s,...f,delta,signals,preferred,trap,projected:round(projected),cushion:round(residual),p:round(p),
  variants:c.buffers.filter(b=>eligible&&residual>=b)}
}
export function report(days,lg,buffer){
 let wins=0,losses=0,pushes=0,pending=0,units=0
 const picks=[]
 for(const day of days)for(const g of Object.values(day?.games||{})){
  if(g.lg!==lg)continue
  const x=g.rows.find(r=>r.variants?.includes(buffer))
  if(!x)continue
  let outcome='Pending',profit=null
  if(!finite(g.final))pending++
  else if(g.final===x.line){pushes++;outcome='Push';profit=0}
  else if(g.final<x.line){wins++;outcome='W';profit=x.price>0?x.price/100:-100/x.price}
  else {losses++;outcome='L';profit=-1}
  units+=profit||0
  picks.push({...x,id:g.id,match:g.match,final:g.final,outcome,profit})
 }
 const n=wins+losses
 return {lg,buffer,wins,losses,pushes,pending,units:round(units),hit:n?wins/n:null,roi:n+pushes?units/(n+pushes):null,picks}
}
