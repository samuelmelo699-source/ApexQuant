import { requirePro, whoIs, isEditor, isLineupOwner, robotReq } from './_access.mjs';
// Read what the background job collected, and tell it which bets to watch.
//   GET  /api/data/lines?sport=NBA&day=2026-11-02   game-line snapshots of that day
//   GET  /api/data/close?event=<odds event id>        closing prices captured ~30 min before start
//   GET  /api/data/alerts                             latest outlier alerts
//   GET  /api/data/status                             last run, credits left, settings
//   POST /api/data/bets   { bets: [{ eventId, sportKey, market, alt, start }] }
//   GET/POST /api/data/ue                             UnderEdge TAKE NOW record (shared)
//   GET/POST /api/data/clicks                         anonymous sport / tab click counts (last 14 days)
//   GET/POST /api/data/lineup                         today's manual lineup picks / status changes (site-wide; POST = editors only)
import { store, getJSON, sameSite, json, etDayOf } from './_shared.mjs';
import { pvpAsOf, lockOK, lockOne, lockP, LOCK_P } from './_proven.mjs';
const etDay = t => Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t) : null;
// a graded record wins; otherwise the one logged closest to the start (latest t); grades are never lost
// Explicit product keys only. Unknown sports and NCAA basketball are retained.
const inactiveSport=s=>/^(?:NHL|CFB|NCAAF|SOC|SOCCER|EPL|LALIGA|SERIEA|BUNDES|LIGUE1|MLS|UCL|UEL|UECL|CHAMP|ERED|PRIM|LIGAMX|SPL|BRA)(?::|$)/i.test(String(s||''));
const inactiveFeed=s=>/^(?:icehockey_nhl|americanfootball_ncaaf|soccer_[a-z0-9_]+)$/i.test(String(s||''));
// markets taken off the site are removed from the record too (owner, Dec 20 2026: 20+ / 30+ point milestones "remove entirely … from the history books")
const REMOVED_MKT=new Set(['nba_20','nba_30','nba_stl','nba_blk','nba_sb']);
const keepRecord=r=>!inactiveSport(r?.sport)&&!inactiveSport(r?.k)&&!inactiveFeed(r?.sportKey)&&!REMOVED_MKT.has(r?.market);
const graded = r => r && (r.y === 0 || r.y === 1 || r.y === null);
const wMed = xs => { if (!xs.length) return null; const v = xs.slice().sort((a, b) => a[0] - b[0]), half = v.reduce((a, x) => a + x[1], 0) / 2; let acc = 0; for (const [i, x] of v.entries()) { acc += x[1]; if (Math.abs(acc - half) < 1e-9 && v[i + 1]) return (x[0] + v[i + 1][0]) / 2; if (acc > half) return x[0]; } return v[v.length - 1][0]; };
const imp = o => o > 0 ? 100 / (o + 100) : -o / (100 - o), noVig = (a, b) => imp(a) / (imp(a) + imp(b)), LH_W = { pinnacle: 3, betonlineag: 1.5 };
export function lineHist(snaps) {
  const by = new Map(), r4 = x => x == null ? null : +x.toFixed(4);
  for (const sn of Array.isArray(snaps) ? snaps : []) for (const e of sn.list || []) {
    const q = { h2h: [], spreads: [], totals: [] };
    for (const bk of e.bookmakers || []) for (const m of bk.markets || []) {
      if (!q[m.key]) continue;
      const g = n => (m.outcomes || []).find(o => o.name === n), A = m.key === 'totals' ? g('Over') : g(e.home_team), B = m.key === 'totals' ? g('Under') : g(e.away_team);
      if (A?.price && B?.price) q[m.key].push({ l: m.key === 'h2h' ? 0 : +A.point, a: +A.price, b: +B.price, w: LH_W[bk.key] || 1 });
    }
    const main = xs => {   // the number most books post (ties: the one closest to even)
      if (!xs.length) return [null, null, null, null];
      const g = new Map(); for (const x of xs) { if (!Number.isFinite(x.l)) continue; if (!g.has(x.l)) g.set(x.l, []); g.get(x.l).push(x); }
      const L = [...g].map(([l, v]) => ({ l, v, f: wMed(v.map(x => [noVig(x.a, x.b), x.w])) })).sort((a, b) => b.v.length - a.v.length || Math.abs(a.f - .5) - Math.abs(b.f - .5))[0];
      return L ? [L.l, r4(L.f), Math.max(...L.v.map(x => x.a)), Math.max(...L.v.map(x => x.b))] : [null, null, null, null];
    };
    if (!q.h2h.length && !q.spreads.length && !q.totals.length) continue;
    const o = by.get(e.id) || { id: e.id, h: e.home_team, a: e.away_team, c: e.commence_time, s: [] }; o.c = e.commence_time;
    o.s.push([sn.t, ...main(q.spreads), ...main(q.totals), ...main(q.h2h).slice(1)]); by.set(e.id, o);
  }
  return [...by.values()];
}
// Only accepted pre-start quotes can originate or revise a ticket.
function settleEntry(old,r,now){
 const start=Date.parse(old?.start||r.start);
 if(!(now<start&&r.t<=now+30000&&r.t<start)||old?.y!==undefined||old&&r.t<old.t)return old?.entry;
 const prev=old?.entry;
 if(!r.observation)return prev;
 const x=r.observation;
 if(!x.context)return prev;
 if(!Number.isFinite(x.priceAt)||x.priceAt>now+30000||x.priceAt>=start||now-x.priceAt>15*60000||x.priceAt<(prev?.close?.priceAt||0)){
  // Old odds can't price a pick, but news that breaks the saved one still drops it (Shuzon, Jan 1 2027). `wait` = the new side is decided at the next fresh
  // odds. Only a page that just re-checked injuries and lineups (`checkedAt`) may do this, so an old tab can't drop good picks.
  const a=prev?.active,c=x.original;
  if(!a||prev.context===x.context||!(now-x.checkedAt<=5*60000)||x.checkedAt>now+30000||c?.stillValid!==false||c.at!==a.at||c.side!==a.side||c.line!==a.line)return prev;
  return {...prev,context:x.context,at:now,previous:a,active:null,action:'withdrawn',wait:true};
 }
 const side=x.side;
 if(!['O','U',''].includes(side)||!Number.isFinite(r.line)||!Number.isFinite(r.oA)||!Number.isFinite(r.oB)||!r.oA||!r.oB)return prev;
 const close={line:r.line,oA:r.oA,oB:r.oB,priceAt:x.priceAt,pm:r.pm};
 const {wait,...kept}=prev||{};
 const next={...kept,context:x.context,close,at:now};
 const changed=prev?.context&&prev.context!==x.context;
 const active=prev?.active;
 if(active&&changed){
  const check=x.original;
  // A tab that never saw the original number cannot revoke it.
  if(!check||check.at!==active.at||check.side!==active.side||check.line!==active.line)return {...prev,close};
  if(check.stillValid)return next;
 }
 if(!side){
  if(active&&changed&&x.material){next.previous=active;next.active=null;next.action='withdrawn'}
  return next;
 }
 if(active?.side===side)return next;
 if(wait&&prev.previous?.side===side)return {...next,active:prev.previous,action:'kept'};   // same side as before the news: the first line stands
 if(!wait&&prev?.context&&(!changed||!x.material))return next;
 const ticket={...close,side,at:now,p:r.p,pr:r.pr,mu:r.mu,mn:r.mn,slot:r.slot,tier:x.tier,model:x.model};
 return {...next,first:prev?.first||ticket,previous:active||prev?.previous,active:ticket,action:active||wait?'flipped':prev?'added':'original'};
}

// Only automatic NBA prop tickets. Previously settled days use their original rules.
const SELECT_FROM='2027-01-02';   // = NBA_SEL_FROM in index.html
function nbaPoolScore(r){
 const a=r.entry?.active;
 if(!a||!r.pid||!['nba_pts','nba_ast','nba_3pm','nba_pa'].includes(r.market)||!['O','U'].includes(a.side))return null;
 const o=a.side==='O'?a.oA:a.oB,p=a.model;
 if(!Number.isFinite(o)||Math.abs(o)<100||!Number.isFinite(p)||p<=0||p>=1)return null;
 const decimal=1+(o>0?o/100:-100/o),gap=p-1/decimal,ev=p*decimal-1;
 if(gap<.025-1e-10||gap>=.08-1e-10||ev<.05-1e-10)return null;
 return {ev,gap,watch:gap<.03-1e-10};
}
function nbaPoolDay(cur,now){
 const used=new Set(),pool=[],changed=[],statuses=new Map();
 for(const r of Object.values(cur)){
  if(r?.sport!=='NBA'||r.kind!=='ou'||!r.entry)continue;
  const start=Date.parse(r.start);
  if(!(start>now)||r.y!==undefined){
   if(['pick','watch'].includes(r.entry.pool)){used.add(String(r.pid))}
   continue;
  }
  const score=nbaPoolScore(r);
  statuses.set(r,'projection');
  if(!score)continue;
  const a=r.entry.active;
  if(!(a.at<start&&a.priceAt<start))continue;
  // A new promotion needs a recent quote at the recorded price. Keep original published lines.
  const close=r.entry.close,field=a.side==='O'?'oA':'oB';
  const fresh=close?.line===a.line&&close[field]===a[field]&&now-close.priceAt<=900000&&close.priceAt<=now+30000;
  if(r.entry.pool!=='pick'&&!fresh)continue;
  pool.push({r,...score});
 }
 pool.sort((a,b)=>b.ev-a.ev||String(a.r.k).localeCompare(String(b.r.k)));
 for(const {r,watch} of pool){
  const id=String(r.pid);
  if(watch||used.has(id))continue;
  statuses.set(r,'pick');used.add(id);
 }
 // Research only. Never displace an official pick or duplicate a player.
 for(const {r,watch} of pool){
  const id=String(r.pid);
  if(!watch||used.has(id))continue;
  statuses.set(r,'watch');used.add(id);
 }
 for(const [r,pool] of statuses){
  if(r.entry.pool===pool)continue;
  r.entry={...r.entry,pool,poolAt:now};
  changed.push(r);
 }
 return changed;
}

function mergePred(old, r) {
  if(r.kind==='ou'&&['NBA','NFL'].includes(r.sport)&&(r.observation||old?.entry)){
    const now=Date.now(),start=Date.parse(old?.start||r.start);
    if(!graded(r)){
      if(!(now<start&&r.t<start)||old?.y!==undefined||old&&old.t>=r.t)return old;
      if(!r.observation&&old?.entry)return old;
      r.entry=settleEntry(old,r,now)||{active:null};
    }else{
      if(!old||now<start)return old;
      r.entry=old.entry;
    }
  }
  if(['NBA','NFL'].includes(old?.sport||r.sport)&&r.kind==='ou'){
    if(old?.historyDay?.first)r.historyDay={...r.historyDay,first:old.historyDay.first,update:r.historyDay?.update||old.historyDay.update};
    if(!graded(r)&&(!(r.t<Date.parse(old?.start||r.start))||old&&Date.now()>=Date.parse(old.start)))return old;
    if(old&&graded(r)&&old.historyDay){
      if(graded(old)&&old.y!==null)return old;
      if(old.line!==r.line||r.t<old.t)return old;
      return {...old,y:r.y,act:r.act,why:r.why,res:r.res,amin:r.amin,gradedAt:r.gradedAt};
    }
  }
  if (!old) return r;
  if (graded(old) && !graded(r)) return old;
  if (old.y === null && /^not in box score/.test(old.why || '') && (r.y === 0 || r.y === 1)) { const { why, ...o } = old; return { ...o, ...r, ...(old.f ? { f: old.f } : {}) }; }   // NFL picks re-graded with the game roster (Dec 30 2026)
  if ((old.y === 0 || old.y === 1) && r.y === null && /^not in box score/.test(r.why || '')) return old;   // a device with the old app can't undo it
  // the first price a pick had is never overwritten (Dec 21 2026, closing line check): the earliest one wins
  const f = old.f && r.f ? (old.f.t <= r.f.t ? old.f : r.f) : old.f || r.f, m = f ? { f } : {};
  if (graded(r) && !graded(old)) return { ...old, ...r, ...m };
  return (r.t || 0) > (old.t || 0) ? { ...old, ...r, ...m } : old;
}
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const url = new URL(req.url), st = await store(), what = url.pathname.split('/').pop();
  if (req.method !== 'GET' && !['preds', 'pieces'].includes(what) && await robotReq(req)) return json({ error: 'robot' }, 403);
  // 🖱️ Click counts (owner, Dec 10 2026: "rearrange based on click volume"): anonymous per-day tallies of sport and tab clicks,
  // no user ids. POST { s: {NBA: 3}, v: {props: 2} } (batched by the browser); GET = last 14 days summed.
  if (what === 'clicks') {
    const day = etDay(Date.now());
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({})), k = `clicks/${day}`, cur = await getJSON(st, k, { s: {}, v: {} });
      for (const g of ['s', 'v']) for (const [n, c] of Object.entries(b[g] || {}).slice(0, 40)) {
        const key = String(n).replace(/[^\w-]/g, '').slice(0, 24), add = Math.min(50, Math.max(0, Math.floor(+c) || 0));
        if (key && add) (cur[g] ||= {})[key] = (cur[g][key] || 0) + add;
      }
      await st.setJSON(k, cur); return json({ ok: true });
    }
    const out = { s: {}, v: {}, days: 0 };
    for (let i = 0; i < 14; i++) {
      const c = await getJSON(st, `clicks/${etDay(Date.now() - i * 864e5)}`, null); if (!c) continue; out.days++;
      for (const g of ['s', 'v']) for (const [n, x] of Object.entries(c[g] || {})) out[g][n] = (out[g][n] || 0) + x;
    }
    return json(out);
  }
  if (req.method === 'POST' && what === 'bets') {
    if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
    const body = await req.json().catch(() => ({}));
    const now = Date.now(), cur = await getJSON(st, 'tracked', []);
    const byEv = new Map(cur.map(t => [t.eventId, t]));
    for (const b of (body.bets || []).slice(0, 200)) {
      if (!keepRecord(b) || !b.eventId || !b.sportKey || !b.market || !b.start) continue;
      const t = byEv.get(b.eventId) || { eventId: b.eventId, sportKey: b.sportKey, start: b.start, markets: [], closed: false };
      for (const m of [b.market, ...(b.alt ? [b.market + '_alternate'] : [])]) if (!t.markets.includes(m)) { t.markets.push(m); t.closed = false; }
      byEv.set(b.eventId, t);
    }
    const list = [...byEv.values()].filter(t => now - Date.parse(t.start) < 2 * 864e5);
    await st.setJSON('tracked', list);
    return json({ ok: true, watching: list.length });
  }
  // shared prediction log (daily recap + report card on every device)
  //   POST /api/data/preds { preds: [...] }      merge records (by key) into one blob per Eastern day
  //   GET  /api/data/preds?days=2026-11-02,...   records of those days
  //   GET  /api/data/predsindex                  { day: count } for the recap's day list
  if (req.method === 'POST' && what === 'preds') {
    if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
    const body = await req.json().catch(() => ({}));
    const entries=Object.create(null), byDay = new Map();
    for (const r of (body.preds || []).slice(0, 5000)) {
      if (!keepRecord(r) || !r || typeof r.k !== 'string' || !r.start || r.k.length > 200) continue;
      delete r.ov;   // signal overrides only come from Shuzon's own save
      const day = etDay(Date.parse(r.start)); if (!day) continue;
      if (!byDay.has(day)) byDay.set(day, []); byDay.get(day).push(r);
    }
    const index = await getJSON(st, 'preds/index', {}), upd = await getJSON(st, 'preds/upd', {});
    let n = 0;
    for (const [day, recs] of byDay) {
      if(day<SELECT_FROM||!recs.some(r=>r.sport==='NBA'&&r.kind==='ou')){
      const cur = await getJSON(st, `preds/${day}`, {}); let nd = 0;
      for (const r of recs) { const old = cur[r.k]; const m = mergePred(old, r); if(r.observation)entries[r.k]=m?.entry||null; if (m !== old) { cur[r.k] = m; nd++; } }
      if (!nd) continue;   // nothing new for that day: no write, no new stamp
      n += nd; await st.setJSON(`preds/${day}`, cur);
      index[day] = Object.keys(cur).length; upd[day] = Date.now();
        continue;
      }
      // Retry the entire day against the latest version if two recorders write together.
      let cur,nd,ok=false;
      const path='preds/'+day;
      for(let attempt=0;attempt<5;attempt++){
        const snapshot=await st.getWithMetadata(path,{type:'json',consistency:'strong'});
        cur=snapshot?.data||{};nd=0;
        for(const incoming of recs){
          const r={...incoming},old=cur[r.k];
          if(day>=SELECT_FROM&&r.sport==='NBA'&&r.kind==='ou'&&!old?.entry&&!r.observation)delete r.entry;
          const merged=mergePred(old,r);
          if(merged!==old){cur[r.k]=merged;nd++}
        }
        const changes=nd&&day>=SELECT_FROM&&recs.some(r=>r.sport==='NBA'&&r.kind==='ou'&&!graded(r))?nbaPoolDay(cur,Date.now()):[];
        if(nd){
          const result=await st.setJSON(path,cur,snapshot?.etag?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true});
          if(result?.modified===false)continue;
        }
        for(const r of recs)if(r.observation)entries[r.k]=cur[r.k]?.entry||null;
        for(const r of changes)entries[r.k]=r.entry;
        ok=true;break;
      }
      if(!ok)return json({error:'retry_predictions'},409);
      if(!nd)continue;
      n+=nd;
      index[day] = Object.keys(cur).length; upd[day] = Date.now();
    }
    if (!n) return json({ ok: true, merged: 0, entries });
    // per-day "last changed" stamps (Dec 19 2026): devices re-download a day's file only when it changed (was every 10 min per device)
    await st.setJSON('preds/upd', Object.fromEntries(Object.keys(upd).sort().slice(-60).map(d => [d, upd[d]])));
    const keep = Object.keys(index).sort().slice(-400); const idx = Object.fromEntries(keep.map(d => [d, index[d]]));
    await st.setJSON('preds/index', idx);
    return json({ ok: true, merged: n, entries });
  }
  // One compact cross-sport feed. No calls to an odds provider, no player data.
  if (what === 'gamehistory') {
    if (req.method !== 'GET') return json({error:'method'},405);
    const now=Date.now(), key='history/core-v2';
    const cached=await getJSON(st,key,null);
    if (cached && now-cached.at<30*60e3) return json(cached);
    const index=await getJSON(st,'preds/index',null);
    if (!index) return cached ? json({...cached,partial:true}) : json({error:'history unavailable'},503);
    const today=etDay(now), since=etDay(now-90*864e5);
    const days=Object.keys(index).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>=since&&d<=today).sort();
    const games=[], seenDays={}, queue=days.slice();
    let partial=false;
    // Keep older settled days across refreshes. Recheck the last three days
    // for late grades and rebuild the older portion once a day.
    const old=cached?.rebuilt && now-cached.rebuilt<864e5 ? cached : null;
    const byDay=new Map();
    for (const g of old?.games||[]) {
      if (!byDay.has(g.d)) byDay.set(g.d,[]);
      byDay.get(g.d).push(g);
    }
    const recent=etDay(now-3*864e5);
    await Promise.all(Array.from({length:4},async()=>{
      while(queue.length){
        const d=queue.shift();
        if(d<recent && old?.seenDays?.[d]===index[d] && byDay.has(d)){
          games.push(...byDay.get(d));seenDays[d]=index[d];continue;
        }
        const records=await getJSON(st,'preds/'+d,null);
        if (!records) { partial=true;games.push(...(byDay.get(d)||[]));continue; }
        seenDays[d]=index[d];
        const group=new Map();
        for(const r of Object.values(records)){
          if(!['NBA','NFL','CBB'].includes(r?.sport)||r?.kind!=='game'||!['ml','sp','tot'].includes(r.mkt)||!Number.isFinite(r.t)||
            !(r.t>0 && r.t<Date.parse(r.start) && Date.parse(r.start)<now) ||
            !/^\d{1,16}$/.test(r.eid)||!/^\w{1,15}$/.test(r.sport)||typeof r.game!=='string'||r.game.length>65) continue;
          const k=r.sport+':'+r.eid;
          if(!group.has(k)) group.set(k,{d,s:r.sport,id:String(r.eid),start:r.start,game:r.game,neutral:!!r.neutral});
          const g=group.get(k);
          if((r.mkt==='ml'||r.mkt==='sp') && /^\d{1,3}-\d{1,3}$/.test(r.act)) g.final=r.act;
          if(r.aid && r.hid){g.aid=String(r.aid);g.hid=String(r.hid);}
          const n=x=>Number.isFinite(x)?x:null;
          g[r.mkt]=[n(r.line),n(r.oA),n(r.oB)];
        }
        for(const g of group.values()) if(g.final) games.push(g);
      }
    }));
    const data={at:now,rebuilt:old?.rebuilt||now,seenDays,games,partial};
    if(!partial) await st.setJSON(key,data).catch(()=>{});
    return json(data);
  }
  if (what === 'predsindex') {
    // one-time purge (Dec 20 2026): delete removed markets (REMOVED_MKT) from every saved day for good, then never again
    if (!(await getJSON(st, 'preds/purge-ms1', null))) {
      const index = await getJSON(st, 'preds/index', {}); let gone = 0;
      for (const day of Object.keys(index)) {
        const cur = await getJSON(st, `preds/${day}`, null); if (!cur) continue;
        const keys = Object.keys(cur).filter(k => REMOVED_MKT.has(cur[k]?.market)); if (!keys.length) continue;
        for (const k of keys) delete cur[k]; gone += keys.length;
        await st.setJSON(`preds/${day}`, cur); index[day] = Object.keys(cur).length;
      }
      await st.setJSON('preds/index', index); await st.setJSON('preds/purge-ms1', { at: Date.now(), gone });
      try { await st.delete('public/home'); } catch {}   // homepage numbers rebuilt without them
      return json(index);
    }
    return json(await getJSON(st, 'preds/index', {}));
  }
  if (what === 'predsupd') return json(await getJSON(st, 'preds/upd', {}));
  if (what === 'preds') {
    const days = String(url.searchParams.get('days') || '').split(',').filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 10);
    const out = [];
    for (const d of days) { const m = d >= '2027-01-01' ? (await getJSON(st, `sigov/${d}`, null))?.m || {} : {}; out.push(...Object.values(await getJSON(st, `preds/${d}`, {})).filter(keepRecord).map(r => m[r.k] ? { ...r, ov: m[r.k] } : r)); }
    return json(out);
  }
  // UnderEdge TAKE NOW record shared by every device (owner, Dec 4 2026: plays were only on the iPad that saw them)
  //   POST /api/data/ue { log: [...] }   merge by game id: the earliest signal is kept, a grade fills in when it arrives
  //   GET  /api/data/ue                  every logged play (last 120 days)
  // site-wide manual lineup (owner, Dec 7 2026): a lineup editor's picks / status changes for today apply on every device
  //   GET  /api/data/lineup                       { day, statusOv: { 'NBA:team:player': 'verified' }, picks: { 'NBA:team': { S1: id } }, at }
  //   POST /api/data/lineup { day, statusOv, picks }   merges these changes into today's set; only members flagged editor (access admin 'editor')
  // 🧊 tip-off freeze (owner, Dec 7 2026): each game's last pre-game player numbers, so a device opened after tip shows them
  //   GET  /api/data/frz?day=YYYY-MM-DD        { 'NBA:<event>': { start, at, r: { rowId: [mean, sd, prob, fair] }, b: { rowId: book line } } }
  //   POST /api/data/frz { id, day, start, at, r }   kept when it's newer than the stored copy and taken before tip
  if (what === 'frz') {
    const dayQ = url.searchParams.get('day'), okDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({}));
      const start = Date.parse(b.start), at = +b.at;
      if (inactiveSport(b.id) || !okDay(b.day) || !/^[A-Z]+:\w+$/.test(String(b.id || '')) || !(at > 0) || !(start > 0) || at > start + 60e3 || at > Date.now() + 60e3) return json({ error: 'bad' }, 400);
      const r = b.r && typeof b.r === 'object' ? Object.fromEntries(Object.entries(b.r).slice(0, 900).filter(([, v]) => Array.isArray(v) && v.length === 4 && v.every(x => x === null || Number.isFinite(x))).map(([k, v]) => [String(k).slice(0, 80), v])) : {};
      if (!Object.keys(r).length) return json({ error: 'empty' }, 400);
      // pre-game book lines per row (owner, Dec 8 2026): numbers or short book names only
      const okV = v => v === null || v === undefined || Number.isFinite(v) || (typeof v === 'string' && v.length <= 40);
      const bk = b.b && typeof b.b === 'object' ? Object.fromEntries(Object.entries(b.b).slice(0, 900).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 8 && Object.values(v).every(okV)).map(([k, v]) => [String(k).slice(0, 80), v])) : {};
      const key = `frz/${b.day}`, cur = await getJSON(st, key, {}), old = cur[b.id];
      if (old && old.at >= at) {   // older projections, but keep any book line the stored copy is missing
        const add = Object.entries(bk).filter(([k]) => !old.b?.[k]); if (add.length) { old.b = { ...Object.fromEntries(add), ...(old.b || {}) }; await st.setJSON(key, cur); }
        return json({ ok: true, kept: old.at });
      }
      cur[b.id] = { start: b.start, at, r, b: { ...(old?.b || {}), ...bk } }; await st.setJSON(key, cur); return json({ ok: true, at });
    }
    if (!okDay(dayQ)) return json({ error: 'day' }, 400);
    return json(Object.fromEntries(Object.entries(await getJSON(st, `frz/${dayQ}`, {})).filter(([k])=>!inactiveSport(k))));
  }
  if (what === 'lineup') {
    const day = etDay(Date.now()), key = `lineup/${day}`;
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const w = await whoIs(req); if (!w.ok || !isEditor(w.member)) return json({ error: 'not_editor' }, 403);
      const b = await req.json().catch(() => ({})); if (b.day && b.day !== day) return json({ error: 'stale_day', day }, 409);
      // Independent of full lineup saves, which may come from an older client.
      if(b?.minuteEdit){
        const {id,cap}=b.minuteEdit;
        if(!/^\d{1,16}$/.test(id)||!(cap===null||Number.isInteger(cap)&&cap>=1&&cap<=48))return json({error:'invalid'},400);
        const path='minute-limits/'+day,caps=await getJSON(st,path,{});
        if(cap===null)delete caps[id];else caps[id]=cap;
        await st.setJSON(path,caps);return json({ok:true,caps});
      }
      if (b && 'positionChange' in Object(b)) {
        const { key: id, pos } = b.positionChange || {};
        if (b.day !== day || typeof id !== 'string' || !/^\d{1,15}:\d{1,12}:\d{1,15}$/.test(id) ||
            !['', 'PG', 'SG', 'SF', 'PF', 'C'].includes(pos)) return json({ error: 'invalid_position' }, 400);
        const pk = 'nba-positions/' + day;
        const positions = (await st.get(pk, { type: 'json', consistency: 'strong' })) || {};
        if (pos) positions[id] = pos;
        else delete positions[id];
        await st.setJSON(pk, positions);
        return json({ ok: true, day, positions });
      }
      if (!isLineupOwner(w.member)) return json({ error: 'only Shuzon can change the lineup' }, 403);
      // Shuzon's signal override (Jan 1 2027): off, or a side and a level, for one NBA / NFL prop or NBA / NFL / NCAAB game line in today's log (side O = home or over, U = away or under). Only before the game starts; line and price come from
      // the server's own log, never from the page. Kept apart from the record (`sigov/<day>`), so the model's own pick stays underneath.
      if (b.signal) {
        const { k, act, tier } = b.signal, log = await getJSON(st, `preds/${day}`, {}), rec = typeof k === 'string' && Object.hasOwn(log, k) ? log[k] : null, now = Date.now();
        if (!['off', 'O', 'U', 'model'].includes(act) || (/^[OU]$/.test(act) && !['strong', 'lean'].includes(tier))) return json({ error: 'invalid' }, 400);
        const gm = rec?.kind === 'game' && ['ml', 'sp', 'tot'].includes(rec.mkt) && ['NBA', 'NFL', 'CBB'].includes(rec.sport); if (!rec || !(gm || rec.kind === 'ou' && ['NBA', 'NFL'].includes(rec.sport))) return json({ error: 'not_logged' }, 409);
        if (!(Date.parse(rec.start) > now) || rec.y !== undefined) return json({ error: 'started' }, 409);
        const a = rec.entry?.active, c = rec.entry?.close, src = a && a.side === act ? a : rec, price = act === 'O' ? src.oA : src.oB;
        if (/^[OU]$/.test(act) && ((rec.mkt !== 'ml' && !Number.isFinite(src.line)) || !price || price < (rec.mkt === 'ml' && rec.sport !== 'CBB' ? -300 : -200))) return json({ error: 'price' }, 409);
        const ov = act === 'model' ? null : { adm: 1, at: now, ...(act === 'off' ? { off: 1 } : { side: act, tier, line: src.line, oA: src.oA, oB: src.oB, priceAt: src.priceAt || c?.priceAt || rec.t, p: rec.p, pr: rec.pr, mu: rec.mu, mn: rec.mn, slot: rec.slot, model: act === 'O' ? rec.p : 1 - rec.p }) };
        for (let i = 0; i < 5; i++) {
          const cur = await st.getWithMetadata(`sigov/${day}`, { type: 'json', consistency: 'strong' }), m = { ...(cur?.data?.m || {}) }; if (ov) m[k] = ov; else delete m[k];
          const sig = { day, at: Math.max(now, (cur?.data?.at || 0) + 1), m }, res = await st.setJSON(`sigov/${day}`, sig, cur?.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
          if (res?.modified !== false) return json({ ok: true, sig });
        }
        return json({ error: 'busy' }, 409);
      }
      const clean = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 400).map(([k, v]) => [String(k).slice(0, 80), f(v)]).filter(([, v]) => v != null));
      const okSt = v => ['verified', 'questionable', 'out', 'inactive'].includes(v) ? v : null, statusOv = clean(b.statusOv, okSt), was = clean(b.base, v => v === 'starts' ? v : okSt(v) || 'verified');   // was = what the injury report (or the official five: 'starts') said
      const picks = clean(b.picks, t => { const o = clean(t, id => id == null || id === '' ? '' : String(id).slice(0, 20)); return Object.keys(o).length ? o : null; });
      // merged, never replaced (Shuzon, Jan 1 2027): one admin's save used to wipe what the others, or his other device, had set today.
      // '' = a pick put back on Auto. Two saves at once: the second one reads again and adds its own.
      for (let i = 0; i < 5; i++) {
        const cur = await st.getWithMetadata(key, { type: 'json', consistency: 'strong' }), old = cur?.data || {}, all = { ...(old.picks || {}) };
        for (const [t, o] of Object.entries(picks)) all[t] = { ...(all[t] || {}), ...o };
        const base = { ...(old.base || {}) }; for (const k of Object.keys(statusOv)) if (was[k]) base[k] = was[k]; else delete base[k];
        const rec = { day, statusOv: { ...(old.statusOv || {}), ...statusOv }, base, picks: all, at: Math.max(Date.now(), (old.at || 0) + 1), by: w.member.name || '' };
        const res = await st.setJSON(key, rec, cur?.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
        if (res?.modified !== false) return json({ ok: true, ...rec });
      }
      return json({ error: 'busy' }, 409);
    }
    const [base, positions] = await Promise.all([
      getJSON(st, key, { day, statusOv: {}, picks: {}, at: 0 }),
      getJSON(st, 'nba-positions/' + day, {})
    ]);
    return json({ ...base, positions, caps:await getJSON(st,'minute-limits/'+day,{}), sig: await getJSON(st, `sigov/${day}`, { day, at: 0, m: {} }) });
  }
  // 📉 UnderEdge pre-game totals shared between devices (owner, Dec 11 2026: "most games never show because there's no pre-game line"):
  // a device that saw a game's pre-game total (ESPN scoreboard before tip, the Odds API pull, ESPN pickcenter) posts it; every device reads
  // the day's set. Keyed by UnderEdge game id (league:ESPN id), first value kept. Free.
  if (what === 'uepre') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('day') || '') ? url.searchParams.get('day') : etDayOf(new Date().toISOString());
    // v2 (Dec 12 2026): totals from before the UnderEdge name-match fix could belong to another game, so a fresh key, and posts from
    // pages still running the old matcher (no v: 2) are ignored
    const key = `ue/pre2/${day}`;
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({})); if (b.v !== 2) return json({ ok: true, n: 0, old: true });
      const cur = await getJSON(st, key, {}); let n = 0;
      for (const [id, v] of Object.entries(b.pre && typeof b.pre === 'object' ? b.pre : {}).slice(0, 400)) {
        const t = +v; if (typeof id !== 'string' || id.length > 40 || !/^[A-Z]+:\w+$/.test(id) || !(t >= 60 && t <= 400) || cur[id] != null) continue;
        cur[id] = t; n++;
      }
      if (n) await st.setJSON(key, cur);
      return json({ ok: true, n });
    }
    return json(await getJSON(st, key, {}));
  }
  // ueshadow (owner, Dec 16 2026): halftime-blowout plays the men's rule now skips, logged and graded the same way but kept apart from the record
  if (what === 'ue' || what === 'ueshadow') {
    const LOGK = what === 'ue' ? 'ue/log' : 'ue/shadow';
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const body = await req.json().catch(() => ({}));
      const cur = await getJSON(st, LOGK, {}), KEYS = ['id', 'lg', 'm', 'line', 'price', 'p', 'trig', 'at', 'score', 'el', 'y', 'fin', 'push', 'mg', 'ld', 'hc', 'ac', 'ap', 'hp', 'sp', 'xs', 'as', 'hs2', 'la', 'fc'];
      let n = 0;
      for (const r0 of (Array.isArray(body.log) ? body.log : []).slice(0, 500)) {
        if (!r0 || typeof r0.id !== 'string' || r0.id.length > 80 || !Number.isFinite(r0.at)) continue;
        const r = Object.fromEntries(KEYS.filter(k => r0[k] !== undefined).map(k => [k, typeof r0[k] === 'string' ? r0[k].slice(0, 120) : r0[k]]));
        const o = cur[r.id];
        if (!o) { cur[r.id] = r; n++; continue; }
        const m = o.at <= r.at ? { ...r, ...o } : { ...o, ...r };
        if (o.y == null && r.y != null) { m.y = r.y; m.fin = r.fin; if (r.push) m.push = true; }
        if (JSON.stringify(m) !== JSON.stringify(o)) { cur[r.id] = m; n++; }
      }
      if (n) {
        const keep = Object.values(cur).filter(r => Date.now() - r.at < 120 * 864e5).sort((a, b) => b.at - a.at).slice(0, 3000);
        await st.setJSON(LOGK, Object.fromEntries(keep.map(r => [r.id, r])));
      }
      return json({ ok: true, merged: n });
    }
    const all = await getJSON(st, LOGK, {});
    if (what === 'ueshadow') for (const r of Object.values(await getJSON(st, 'ue/watch/shadow', {}))) { const o = all[r.id]; if (!o || r.at < o.at) all[r.id] = { ...r, ...(r.y == null && !r.push && o?.fin != null ? { fin: o.fin, y: o.fin < r.line ? 1 : o.fin > r.line ? 0 : null, ...(o.fin === r.line ? { push: true } : {}) } : {}) }; }   // the server's own halftime looks, earlier one counts
    return json(Object.values(all));
  }
  // 📒 pieces (owner, Dec 21 2026): the Parlay Pieces proven record. A pick is accepted only before its game starts and its first line and
  // price stay fixed except for a confirmed change of starters before tip; a grade is taken once, after the game could have ended. pieces/<ET day> + pieces/sum = {day: {sport: {n, w, l, v, u}}}
  if (what === 'pieces') {
    const okDay = x => /^\d{4}-\d{2}-\d{2}$/.test(x || ''), now = Date.now(), pay = o => o > 0 ? o / 100 : 100 / -o;
    // Only proven players count (owner, Dec 23 2026: "apply this new rule format retroactively to the record from yesterday and today"). Every
    // locked pick is marked once: pv 1 = a proven player going by the days BEFORE that night (the tougher `lockOK` bar, and in the NFL one per player, `lockOne`; picks marked before that was added are marked once more, `lk` 2), pv 0 = not. pv 0 picks stay saved and graded but
    // aren't sent or counted. Not marked yet (the player table isn't ready) = still shown.
    const counts = x => !x.retired && x.pv !== 0 && (etDayOf(Date.parse(x.start)) >= LOCK_P.from || lockP(x));   // NBA nights before LOCK_P.from: back-tested with the 65% minimum, labeled so on the card
    const toMark = x => x.pv === undefined || x.pv === 1 && x.lk !== 2 || x.sport === 'NBA' && x.pv === 1 && !x.mp && Date.parse(x.start) > now && etDayOf(Date.parse(x.start)) >= LOCK_P.from, LK = 4;   // LK: a night's total is up to date with the current rules
    const mark = async (k, D) => { const L = Object.values(D).filter(toMark); if (!L.length) return false;
      const T = pvpAsOf(await getJSON(st, 'preds/pvp', null), await getJSON(st, 'preds/index', {}), k); if (!T) return false;
      for (const x of L) { x.pv = lockOK(x.sport, T[`P:${x.sport}|${x.pid}`]) && (k < LOCK_P.from || lockP(x)) ? 1 : 0; x.lk = 2; if (k >= LOCK_P.from) x.mp = 1; } lockOne(Object.values(D)); return true; };
    const addUp = D => { const S = {}; for (const x of Object.values(D).filter(counts)) { const s = S[x.sport] ||= { n: 0, w: 0, l: 0, v: 0, u: 0 }; s.n++; if (x.y === 1) { s.w++; s.u++; } else if (x.y === 0) { s.l++; s.u -= 1 / pay(x.price); } else if (x.y === null) s.v++; s.u = +s.u.toFixed(3); } return S; };
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({})), days = {}, dirty = new Set(), load = async k => days[k] ||= await getJSON(st, `pieces/${k}`, {});
      // Only one game can be revised. The stored start, prior lineup and NBA feed must agree.
      let review=null, previous=null, updated=false;
      if(b.contextReview){
        const {day:k,sp,eid,start,before,stamp,five}=b.contextReview;
        const reject=()=>json({ok:true,updated:false});
        const w=await whoIs(req);if(!w.ok||!isEditor(w.member))return reject();
        if(!okDay(k)||!['NBA','NFL'].includes(sp)||!/^\d+$/.test(eid)||!Number.isFinite(start)||etDayOf(start)!==k||start<=now||start-now>90*60000||!/^([a-f0-9]{1,8})$/.test(stamp)||typeof five!=='string'||five.length>750||!Array.isArray(b.picks)||b.picks.length>400)return reject();
        const cur=await load(k),prior=Object.values(cur).filter(x=>x.sport===sp&&x.eid===eid&&!x.retired);
        if(!prior.length||prior.some(x=>x.at!==before||x.context===stamp||x.y!==undefined||Date.parse(x.start)!==start))return reject();
        if(b.picks.some(x=>x?.sport!==sp||typeof x.id!=='string'||x.id.split('|')[1]!==eid||Date.parse(x.start)!==start))return reject();
        review={k,eid,sp,start,five,stamp};previous=prior;
        for(const x of prior)delete cur[x.id];
      }else if(b.review){
        const {day:k,eid,five,before}=b.review;
        const reject=()=>json({ok:true,updated:false});
        if(!okDay(k)||!/^\d+$/.test(eid)||typeof five!=='string'||!before||five===before||!Array.isArray(b.picks)||b.picks.length>400)return reject();
        const cur=await load(k), prior=Object.values(cur).filter(x=>x.sport==='NBA'&&x.eid===eid&&!x.retired);
        const start=Date.parse(prior[0]?.start);
        if(!prior.length||!(start>now && start-now<=1200000)||prior.some(x=>x.five!==before||x.y!==undefined||Date.parse(x.start)!==start))return reject();
        const feed=await getJSON(st,'nba/lineups/'+k.replaceAll('-',''),null);
        if(!feed?.checked||now-feed.checked>420000||feed.unavailable)return reject();
        const codes=before.split('|').map(t=>t.split(':')[0]);
        if(codes.length!==2||!codes.every(c=>/^[A-Z]{2,4}$/.test(c)))return reject();
        const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g,'').replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
        const verified=codes.map((code,i)=>{
          const t=feed.teams?.find(t=>t.confirmed&&t.team===code&&t.opp===codes[1-i]);
          if(t?.players?.length!==5)return '';
          return code+':'+t.players.map(p=>norm(p.name)).sort().join(',');
        });
        if(!verified.every(Boolean)||verified.join('|')!==five || b.picks.some(x=>x?.sport!=='NBA'||typeof x.id!=='string'||x.id.split('|')[1]!==eid||Date.parse(x.start)!==start))return reject();
        if(!(await robotReq(req))){const w=await whoIs(req);if(!w.ok||!isEditor(w.member))return reject();}
        review={k,eid,five,start,stamp:/^[a-f0-9]{1,8}$/.test(b.review.context)?b.review.context:''}; previous=prior;
        for(const x of prior) delete cur[x.id];
      }
      const initial=new Map();
      for (const x of (Array.isArray(b.picks) ? b.picks : []).slice(0, 400)) {
        const t = Date.parse(x?.start); if (!(t > now && t < now + 36 * 36e5) || !['NBA', 'NFL'].includes(x.sport) || typeof x.id !== 'string' || !/^(NBA|NFL)\|\d+\|\d+\|\w+$/.test(x.id) || !x.id.startsWith(x.sport + '|')) continue;
        if (!['o', 'u'].includes(x.ou) || !(x.line > 0 && x.line < 1000) || !(Number.isInteger(x.price) && x.price >= -400 && x.price <= -175)) continue;
        const k = etDayOf(t), cur = await load(k); if (cur[x.id]&&!(review&&cur[x.id].retired&&cur[x.id].y===undefined)) continue;
        const [, eid, pid, mk] = x.id.split('|'), tx = (v, n) => String(v || '').replace(/[<>]/g, '').slice(0, n);
        const gameKey=k+'|'+x.sport+'|'+eid;
        if(!initial.has(gameKey))initial.set(gameKey,Object.values(cur).some(r=>r.sport===x.sport&&r.eid===eid));
        if(initial.get(gameKey)&&!review)continue;
        const five=review?.five || (typeof x.five==='string' && /^[A-Z]{2,4}:[a-z ,]{9,360}\|[A-Z]{2,4}:[a-z ,]{9,360}$/.test(x.five)?x.five:'');
        cur[x.id] = { id: x.id, sport: x.sport, eid, pid, mk, five, context:review?.stamp||(/^[a-f0-9]{1,8}$/.test(x.context)?x.context:''), name: tx(x.name, 60), team: tx(x.team, 8), game: tx(x.game, 30), lab: tx(x.lab, 30), ou: x.ou, line: +x.line, price: Math.round(x.price), book: tx(x.book, 24), p: +x.p || null, mu: +x.mu || null, start: new Date(t).toISOString(), at: now };
        dirty.add(k);
      }
      if(review){
        const cur=days[review.k], added=Object.values(cur).filter(x=>x.sport===(review.sp||'NBA')&&x.eid===review.eid&&!x.retired);
        if(Date.now()>=review.start||added.length!==b.picks.length)return json({ok:true,updated:false});
        for(const x of previous){
          const fresh=cur[x.id];
          if(!fresh)cur[x.id]={...x,retired:true};
          else if(fresh.ou===x.ou){
            // Never swap the booked number or price for a later quote on the same side.
            Object.assign(fresh,{originalAt:x.originalAt||x.at,line:x.line,price:x.price,book:x.book,p:x.p,mu:x.mu,pv:x.pv,lk:x.lk});
          }
        }
        dirty.add(review.k); updated=true;
        await st.setJSON('pieces-audit/'+review.k+'/'+review.eid+'/'+now,{before:previous,after:added,at:now});
      }
      if (!review && okDay(b.day)) for (const g of (Array.isArray(b.grades) ? b.grades : []).slice(0, 400)) {
        const x = (await load(b.day))[g?.id]; if (!x || x.retired || x.y !== undefined || ![0, 1, null].includes(g.y) || now - Date.parse(x.start) < 1.5 * 36e5) continue;
        x.act = typeof g.act === 'number' ? g.act : String(g.act || '').slice(0, 30);
        x.y = typeof g.act === 'number' ? (g.act === x.line ? null : Number((g.act > x.line) === (x.ou === 'o'))) : null; dirty.add(b.day);   // worked out here from the stat, not taken from the page
      }
      const sum = await getJSON(st, 'pieces/sum', {});
      for (const k of dirty) { await mark(k, days[k]); if(review?.stamp&&b.picks.length&&!Object.values(days[k]).some(x=>x.eid===review.eid&&x.sport===review.sp&&counts(x)))return json({ok:true,updated:false}); if(review&&Date.now()>=review.start)return json({ok:true,updated:false}); await st.setJSON(`pieces/${k}`, days[k]); sum[k] = addUp(days[k]); }
      if (dirty.size) await st.setJSON('pieces/sum', sum);
      return json({ ok: true, sum, updated });
    }
    const day = okDay(url.searchParams.get('day')) ? url.searchParams.get('day') : etDayOf(now);
    const [list, sum] = await Promise.all([getJSON(st, `pieces/${day}`, {}), getJSON(st, 'pieces/sum', {})]);
    // nights locked before the player rule are marked the first time anyone opens the tab after it went live
    let ch = false; for (const k of new Set([day, ...Object.keys(sum).sort().slice(-12).filter(k => !sum[k].pv || sum[k].lk !== LK)])) { const D = k === day ? list : await getJSON(st, `pieces/${k}`, {});
      if (await mark(k, D)) { await st.setJSON(`pieces/${k}`, D); sum[k] = addUp(D); ch = true; }
      if (sum[k] && (!sum[k].pv || sum[k].lk !== LK) && k < etDayOf(now) && !Object.values(D).some(toMark)) { sum[k] = { ...addUp(D), pv: 1, lk: LK }; ch = true; } }
    if (ch) await st.setJSON('pieces/sum', sum);
    return json({ day, list: Object.values(list).filter(counts), sum });
  }
  // 🛰️ uewatch (owner, Dec 21 2026): the server's UnderEdge watcher (_uewatch.mjs): mode, health and its own log. Admin keys only; POST {mode} switches it
  if (what === 'uewatch') {
    const w = await whoIs(req); if (!w.ok || !isEditor(w.member)) return json({ error: 'not_admin' }, 403);
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const b = await req.json().catch(() => ({})); if (!['off', 'silent', 'live'].includes(b.mode)) return json({ error: 'mode' }, 400);
      await st.setJSON('ue/watch/mode', { mode: b.mode, at: Date.now() });
    }
    const S = await getJSON(st, 'ue/watch/state', null), m = await getJSON(st, 'ue/watch/mode', null), log = Object.values(await getJSON(st, 'ue/watch/log', {})).sort((x, y) => y.at - x.at).slice(0, 500);
    return json({ mode: m?.mode || 'silent', state: S && Object.fromEntries(['at', 'okAt', 'since', 'day', 'credits', 'checks', 'pulls', 'fails', 'live', 'noPre', 'rem', 'ms', 'err'].map(k => [k, S[k] ?? null])), log });
  }
  // 📊 uecheck (owner, Dec 19 2026: data for a possible OverEdge): every live game's state at halftime / 10:00 left / 4:00 left with
  // the live total, graded at the final (y = 1 went over the live line). Merged by id (<game id>|<checkpoint>), 60 days / 8,000 rows.
  if (what === 'uecheck') {
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const body = await req.json().catch(() => ({}));
      const cur = await getJSON(st, 'ue/check', {}), KEYS = ['id', 'lg', 'm', 'cp', 'at', 'el', 'as', 'hs', 'mg', 'line', 'un', 'pre', 'mt', 'pu', 'hc', 'ac', 'fin', 'y', 'push', 'pr', 'po', 'pot', 'dl', 'sg', 'bl', 'oe', 'ov', 'ovb', 'oe1', 'oed', 'oev'];
      let n = 0;
      for (const r0 of (Array.isArray(body.log) ? body.log : []).slice(0, 800)) {
        if (!r0 || typeof r0.id !== 'string' || r0.id.length > 90 || !/\|(ht|10|4)$/.test(r0.id) || !Number.isFinite(r0.at)) continue;
        const r = Object.fromEntries(KEYS.filter(k => r0[k] !== undefined).map(k => [k, typeof r0[k] === 'string' ? r0[k].slice(0, 120) : r0[k]]));
        const o = cur[r.id];
        if (!o) { cur[r.id] = r; n++; continue; }
        if (o.y == null && r.y != null) { o.y = r.y; o.fin = r.fin; if (r.push) o.push = true; n++; }
      }
      if (n) {
        const keep = Object.values(cur).filter(r => Date.now() - r.at < 60 * 864e5).sort((a, b) => b.at - a.at).slice(0, 8000);
        await st.setJSON('ue/check', Object.fromEntries(keep.map(r => [r.id, r])));
      }
      return json({ ok: true, merged: n });
    }
    // the server's own rows (ue/watch/check) fill in what no screen saw; for the same game and mark the earlier look counts
    const [scr, srv] = await Promise.all([getJSON(st, 'ue/check', {}), getJSON(st, 'ue/watch/check', {})]), all = { ...scr };
    for (const r of Object.values(srv)) { const o = all[r.id]; if (!o || r.at < o.at) all[r.id] = { ...r, ...(r.y == null && !r.push && o?.fin != null ? { fin: o.fin, y: o.fin > r.line ? 1 : o.fin < r.line ? 0 : null, ...(o.fin === r.line ? { push: true } : {}) } : {}) }; }
    return json(Object.values(all));
  }
  // 🏀 NCAAW Edge plays (Dec 16 2026): every TAKE NOW / pre-game PLAY, merged by id, so every device shows the same record
  // wenear (Dec 22 2026): live overs that didn't fire, graded the same way but kept apart from the plays
  if (what === 'we' || what === 'wenear') {
    const WKEY = what === 'we' ? 'we/log' : 'we/near', WID = what === 'we' ? /^WE:(tot|fc|pre):\w+(:\w+)?$/ : /^WN:\w+:\w+$/;
    if (req.method === 'POST') {
      if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
      const body = await req.json().catch(() => ({}));
      const cur = await getJSON(st, WKEY, {}), KEYS = ['id', 'eng', 'eid', 'm', 'at', 'y', 'fin', 'push', 'kind', 'side', 'line', 'price', 'p', 'el', 'trig', 'pick', ...(what === 'wenear' ? ['nk', 'pre', 'pts', 'mg', 'gap', 'fg', 'tp', 'ftr'] : [])];
      let n = 0;
      for (const r0 of (Array.isArray(body.log) ? body.log : []).slice(0, 500)) {
        if (!r0 || typeof r0.id !== 'string' || !WID.test(r0.id) || !Number.isFinite(r0.at)) continue;
        const r = Object.fromEntries(KEYS.filter(k => r0[k] !== undefined).map(k => [k, typeof r0[k] === 'string' ? r0[k].slice(0, 120) : r0[k]]));
        const o = cur[r.id];
        if (!o) { cur[r.id] = r; n++; continue; }
        const m = o.at <= r.at ? { ...r, ...o } : { ...o, ...r };
        if (o.y == null && r.y != null) { m.y = r.y; m.fin = r.fin; if (r.push) m.push = true; }
        if (JSON.stringify(m) !== JSON.stringify(o)) { cur[r.id] = m; n++; }
      }
      if (n) {
        const keep = Object.values(cur).filter(r => Date.now() - r.at < 120 * 864e5).sort((a, b) => b.at - a.at).slice(0, 3000);
        await st.setJSON(WKEY, Object.fromEntries(keep.map(r => [r.id, r])));
      }
      return json({ ok: true, merged: n });
    }
    return json(Object.values(await getJSON(st, WKEY, {})));
  }
  if (what === 'lines' && inactiveSport(url.searchParams.get('sport'))) return json([]);
  if (what === 'lines') return json(await getJSON(st, `lines/${url.searchParams.get('sport')}/${url.searchParams.get('day')}`, []));
  // one row per game: every saved snapshot of that ET day boiled down to the books' consensus (closing line check, Dec 21 2026)
  //   GET /api/data/linehist?sport=NBA&day=YYYY-MM-DD → [{ id, h, a, c, s: [[t, home spread, fair cover, best home, best away, total, fair over, best over, best under, fair home win, best home ML, best away ML]] }]
  if (what === 'linehist') {
    const sp = String(url.searchParams.get('sport') || ''), day = String(url.searchParams.get('day') || '');
    if (!/^[A-Z]{2,6}$/.test(sp) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || inactiveSport(sp)) return json([]);
    const k = `linehist/${sp}/${day}`, past = day < etDay(Date.now());
    if (past) { const c = await getJSON(st, k, null); if (c) return json(c); }
    const out = lineHist(await getJSON(st, `lines/${sp}/${day}`, []));
    if (past && out.length) await st.setJSON(k, out);
    return json(out);
  }
  if (what === 'close') return json(await getJSON(st, `close/${url.searchParams.get('event')}`, null));
  if (what === 'alerts') return json(await getJSON(st, 'alerts', { t: null, list: [] }));
  if (what === 'status') return json({ ...(await getJSON(st, 'state', {})), key: Boolean(process.env.ODDS_API_KEY), alertHours: process.env.ALERT_HOURS || '', ntfy: Boolean(process.env.NTFY_TOPIC) });
  return json({ error: 'unknown' }, 404);
};
export const config = { path: '/api/data/*' };
