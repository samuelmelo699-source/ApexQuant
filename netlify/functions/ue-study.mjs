import {getStore} from '@netlify/blobs'
import {whoIs,isEditor} from './_access.mjs'
import {json,etDayOf} from './_shared.mjs'
import {limits,report} from './_ue-core.mjs'
export const config={path:'/api/ue-study'}
export default async function(req){
 if(req.method!=='GET')return json({},405)
 const w=await whoIs(req)
 if(!w.ok||!isEditor(w.member))return json({},403)
 const st=getStore({name:'apexquant',consistency:'strong'})
 const params=new URL(req.url).searchParams
 const lg=params.get('sport')
 if(!Object.hasOwn(limits,lg))return json({},400)
 const today=etDayOf(Date.now()),base=Date.parse(today+'T12:00:00Z')
 const days=Array.from({length:28},(_,i)=>etDayOf(base-i*86400000))
 async function get(day){return st.get('ue-study-v1/'+lg+'/'+day,{type:'json'})}
 if(params.has('day')){
  const day=params.get('day')
  return days.includes(day)?json(await get(day)||{}):json({},400)
 }
 const all=[]
 for(let i=0;i<days.length;i+=5)all.push(...await Promise.all(days.slice(i,i+5).map(get)))
 const counts={}
 for(const d of all)for(const [k,n] of Object.entries(d?.counts||{}))counts[k]=(counts[k]||0)+n
 return json({lg,counts,days:days.filter((day,i)=>all[i]?.counts?.quotes),at:all.find(x=>x?.at)?.at,
  reports:limits[lg].buffers.map(b=>report(all,lg,b))})
}
