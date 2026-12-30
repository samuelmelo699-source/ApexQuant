// Runs every 30 minutes on Netlify, even when nobody has the site open.
//  1. Game lines (moneyline/spread/total, 10 books). NBA as before: every 3 h plus hourly once a game is within ~75 min.
//     Credit-saver schedule for the rest: NFL / NCAAB every 4 h, NHL / college football every 6 h
//     (LINES_EVERY_HOURS / LINES_EVERY_HOURS_MINOR), plus one more before games if the last pull is 2+ h old. ≈3 credits per pull
//  2. Closing prices ~30 min before start for every game with a tracked prop bet → CLV.     ≈1 credit per market per game
//  3. Optional alerts at ALERT_HOURS (Eastern, e.g. "12,17"): scans today's NBA/NFL props for
//     prices ≥ ALERT_MIN_EV (default 8%) better than the other books, and pushes them to your
//     phone with the free ntfy app if NTFY_TOPIC is set.                                     ≈5 credits per game per scan
import { kalBoard, KAL_SERIES } from './_kalshi.mjs';
import { SPORTS, BOOKS, PROP_MARKETS, PROP_BACKSTOP, store, getJSON, odds, propOutliers, savePlines, etDayOf } from './_shared.mjs';
// Explicit product keys only. Unknown sports and NCAA basketball are retained.
const inactiveSport=s=>/^(?:NHL|CFB|NCAAF|SOC|SOCCER|EPL|LALIGA|SERIEA|BUNDES|LIGUE1|MLS|UCL|UEL|UECL|CHAMP|ERED|PRIM|LIGAMX|SPL|BRA)(?::|$)/i.test(String(s||''));
const inactiveFeed=s=>/^(?:icehockey_nhl|americanfootball_ncaaf|soccer_[a-z0-9_]+)$/i.test(String(s||''));
// markets taken off the site are removed from the record too (owner, Dec 20 2026: 20+ / 30+ point milestones "remove entirely … from the history books")
const REMOVED_MKT=new Set(['nba_20','nba_30','nba_stl','nba_blk','nba_sb']);
const keepRecord=r=>!inactiveSport(r?.sport)&&!inactiveSport(r?.k)&&!inactiveFeed(r?.sportKey)&&!REMOVED_MKT.has(r?.market);
// Scheduled maintenance. Work through the prediction and frozen-line archives
// in bounded batches. Never replace a newer edit with a stale read.
async function cleanSports(st) {
  const key='maintenance/core-v1', read=k=>st.get(k,{type:'json',consistency:'strong'});
  const state=await read(key)||{removed:0};
  if(state.done)return;
  if(!state.pending){
    state.pending=[];
    for (const prefix of ['preds/','frz/','lines/NHL/','lines/CFB/']) {
      const {blobs}=await st.list({prefix});
      for(const b of blobs) if(/^(?:preds|frz|lines\/(?:NHL|CFB))\/\d{4}-\d\d-\d\d$/.test(b.key))state.pending.push(b.key);
    }
    state.pending.sort();
  }
  const batch=state.pending.slice(0,16);
  let removed=0;
  await Promise.all(Array.from({length:3},async()=>{
    while(batch.length){
      const k=batch.shift();
      if(k.startsWith('lines/')) {await st.delete(k);removed++;continue;}
      const item=await st.getWithMetadata(k,{type:'json',consistency:'strong'});
      if(!item?.data)continue;
      if(!item.etag||Array.isArray(item.data)||typeof item.data!=='object')throw Error('Unexpected sports archive');
      const rows=Object.entries(item.data), keep=rows.filter(([id,r])=>!inactiveSport(id)&&keepRecord(r));
      if(keep.length===rows.length)continue;
      const result=await st.setJSON(k,Object.fromEntries(keep),{onlyIfMatch:item.etag});
      if(result?.modified===false)throw Error('Concurrent sports archive change');
      removed+=rows.length-keep.length;
    }
  }));
  state.pending.splice(0,16);
  state.removed+=removed;
  if(!state.pending.length) {
    const idx=await st.getWithMetadata('preds/index',{type:'json',consistency:'strong'});
    if(idx?.etag && idx.data){
      const updated={...idx.data};
      const days=Object.keys(updated).filter(d=>/^\d{4}-\d\d-\d\d$/.test(d));
      await Promise.all(Array.from({length:4},async()=>{
        while(days.length){
          const d=days.shift(), rows=await read('preds/'+d);
          if(!rows)continue;
          const n=Object.keys(rows).length;
          if(n)updated[d]=n;else delete updated[d];
        }
      }));
      const res=await st.setJSON('preds/index',updated,{onlyIfMatch:idx.etag});
      if(res?.modified===false)throw Error('Archive index changed');
    }
    state.done=true;
  }
  await st.setJSON(key,state);
}
export default async () => {
  const st = await store(), now = Date.now(), log = [];
  const state = await getJSON(st, 'state', {}); state.linesAt ||= {}; state.alertsDone ||= {};
  const everyMain = +(process.env.LINES_EVERY_HOURS || 4), everyMinor = +(process.env.LINES_EVERY_HOURS_MINOR || 6);
  const everyH = sp => sp === 'NBA' ? 3 : ['NHL', 'CFB'].includes(sp) ? everyMinor : everyMain;
  const nearGap = sp => (sp === 'NBA' ? 50 : 115) * 60e3;
  const etHour = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(now) % 24;
  const etDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
  let remaining = null;
  const call = async (path, params) => { const r = await odds(path, params); if (r.remaining !== null) remaining = r.remaining; return r.data; };
  try {
    // 1. game lines
    for (const [sp, key] of Object.entries(SPORTS)) {
      if (inactiveSport(sp)) continue;
      try {
        const events = await call(`${key}/events`, {});                       // free
        const soon = events.filter(e => { const t = Date.parse(e.commence_time); return t > now && t - now < 36 * 3600e3; });
        if (!soon.length) continue;
        const lastAt = state.linesAt[sp] || 0, gameWithinHour = soon.some(e => Date.parse(e.commence_time) - now < 75 * 60e3);
        if (now - lastAt < everyH(sp) * 3600e3 && !(gameWithinHour && now - lastAt > nearGap(sp))) continue;
        const list = await call(`${key}/odds`, { bookmakers: BOOKS, markets: 'h2h,spreads,totals', oddsFormat: 'american' });
        const k = `lines/${sp}/${etDay}`, cur = await getJSON(st, k, []);
        cur.push({ t: now, list: list.filter(e => Date.parse(e.commence_time) > now) });
        await st.setJSON(k, cur.slice(-16));
        state.linesAt[sp] = now; log.push(`${sp} lines: ${list.length} games`);
      } catch (e) { log.push(`${sp} lines failed: ${e.message}`); }
    }
    // 1a. women's college pre-game totals (+ spreads and moneylines since Dec 16 2026, for NCAAW) for UnderEdge (owner, Dec 11 2026: games had no pre-game total, so no model): totals only
    //     (~1 credit per pull), every 3 h with games in the next 36 h, plus one pull when a game starts within 75 min and the last
    //     is 2+ h old. Saved like the other game lines at lines/WCBB/<ET day>; UnderEdge reads it via /api/data/lines?sport=WCBB.
    try {
      const wk = 'basketball_wncaab', events = await call(`${wk}/events`, {});
      const soon = events.filter(e => { const t = Date.parse(e.commence_time); return t > now && t - now < 36 * 3600e3; });
      const lastAt = state.linesAt.WCBB || 0, near = soon.some(e => Date.parse(e.commence_time) - now < 75 * 60e3);
      if (soon.length && (now - lastAt >= 3 * 3600e3 || (near && now - lastAt > 115 * 60e3))) {
        // owner, Dec 16 2026 ("thats fine do it"): spreads + moneylines too, for NCAAW's pre-game cards (~3 credits a pull instead of 1)
        const list = await call(`${wk}/odds`, { bookmakers: BOOKS, markets: 'totals,spreads,h2h', oddsFormat: 'american' });
        const k = `lines/WCBB/${etDay}`, cur = await getJSON(st, k, []);
        cur.push({ t: now, list: list.filter(e => Date.parse(e.commence_time) > now) });
        await st.setJSON(k, cur.slice(-12));
        state.linesAt.WCBB = now; log.push(`WCBB lines: ${list.length} games`);
      }
    } catch (e) { log.push(`WCBB lines failed: ${e.message}`); }
    // 1c. Kalshi college point totals (owner, Dec 11 2026: UnderEdge needs a pre-game total for every game, small schools too): free
    //     public market data, no Odds API credits. Each run saves every open game's implied total at kal/<lg>/<ET day> as
    //     {event ticker: {a, h, r: [[time, total], …last 16]}}; UnderEdge takes the last reading before tip.
    for (const lg of Object.keys(KAL_SERIES)) {
      try {
        const board = await kalBoard(lg); if (!board.length) continue;
        const k = `kal/${lg}/${etDay}`, cur = await getJSON(st, k, {});
        for (const x of board) { const e = cur[x.tk] ||= { a: x.a, h: x.h, r: [] }; e.r.push([now, x.total]); if (e.r.length > 16) e.r.splice(0, e.r.length - 16); }
        await st.setJSON(k, cur); log.push(`Kalshi ${lg}: ${board.length} games`);
      } catch (e) { log.push(`Kalshi ${lg} failed: ${e.message}`); }
    }
    // 1b. pre-game player lines backstop (owner, Dec 8 2026: started games' lines searchable all day, no matter what): a game
    //     starting within 75 min whose props nobody loaded in the last 3 h gets one pull of the model's main markets
    //     (NBA 8 / NFL 10 credits). Normally 0: any device that loads Prop Finder / Outliers saves the board for free.
    //     Turn off with env PROP_BACKSTOP=0.
    if (process.env.PROP_BACKSTOP !== '0') for (const sp of ['NBA', 'NFL']) {
      try {
        const events = (await call(`${SPORTS[sp]}/events`, {})).filter(e => { const t = Date.parse(e.commence_time); return t > now + 5 * 60e3 && t - now < 75 * 60e3; });
        for (const e of events.slice(0, 16)) {
          const have = await getJSON(st, `plines/${etDayOf(e.commence_time)}/${e.id}`, null);
          if (have && now - have.t < 3 * 3600e3) continue;
          const data = await call(`${SPORTS[sp]}/events/${e.id}/odds`, { bookmakers: BOOKS, markets: PROP_BACKSTOP[sp], oddsFormat: 'american' });
          if (await savePlines(st, SPORTS[sp], data, 'background')) log.push(`${sp} props backstop ${e.id}`);
        }
      } catch (e) { log.push(`${sp} props backstop failed: ${e.message}`); }
    }
    // 2. closing prices for tracked bets
    const tracked = (await getJSON(st, 'tracked', [])).filter(keepRecord);
    for (const t of tracked) {
      const start = Date.parse(t.start);
      if (t.closed || start - now > 40 * 60e3 || now > start + 5 * 60e3) continue;
      try {
        const data = await call(`${t.sportKey}/events/${t.eventId}/odds`, { bookmakers: BOOKS, markets: t.markets.join(','), oddsFormat: 'american' });
        await st.setJSON(`close/${t.eventId}`, { t: now, data }); t.closed = true; log.push(`close captured ${t.eventId}`);
      } catch (e) { log.push(`close failed ${t.eventId}: ${e.message}`); }
    }
    await st.setJSON('tracked', tracked.filter(t => now - Date.parse(t.start) < 2 * 864e5));
    // 3. alerts
    const hours = String(process.env.ALERT_HOURS || '').split(',').map(x => parseInt(x, 10)).filter(x => x >= 0 && x < 24);
    const slot = `${etDay}:${etHour}`;
    if (hours.includes(etHour) && !state.alertsDone[slot]) {
      const minEV = +(process.env.ALERT_MIN_EV || 8) / 100, found = [];
      for (const sp of ['NBA', 'NFL']) {
        try {
          const events = (await call(`${SPORTS[sp]}/events`, {})).filter(e => { const t = Date.parse(e.commence_time); return t > now && t - now < 14 * 3600e3; });
          for (const e of events.slice(0, 16)) {
            const ev = await call(`${SPORTS[sp]}/events/${e.id}/odds`, { bookmakers: BOOKS, markets: PROP_MARKETS[sp], oddsFormat: 'american' });
            found.push(...propOutliers({ ...ev, home_team: e.home_team, away_team: e.away_team, commence_time: e.commence_time }, sp, minEV));
          }
        } catch (e) { log.push(`${sp} alert scan failed: ${e.message}`); }
      }
      found.sort((a, b) => b.ev - a.ev);
      await st.setJSON('alerts', { t: now, list: found.slice(0, 60) });
      state.alertsDone = { [slot]: true };
      if (process.env.NTFY_TOPIC && found.length) {
        const lines = found.slice(0, 8).map(o => `${o.player} ${o.side === 'over' ? 'O' : 'U'} ${o.line} ${o.market.replace('player_', '').replace(/_/g, ' ')} ${o.price > 0 ? '+' : ''}${o.price} ${o.book} · EV +${(o.ev * 100).toFixed(1)}%`);
        try { await fetch(`https://ntfy.sh/${encodeURIComponent(process.env.NTFY_TOPIC)}`, { method: 'POST', headers: { Title: `APEXQUANT: ${found.length} prop edges`, Tags: 'moneybag' }, body: lines.join('\n') }); } catch {}
      }
      log.push(`alerts: ${found.length}`);
    }
    try { await cleanSports(st); } catch (err) { log.push('Sports cleanup retry: '+err.message); }
  } finally {
    state.lastRun = now; state.lastLog = log.slice(-20); if (remaining !== null) state.creditsLeft = +remaining;
    await st.setJSON('state', state);
  }
  return new Response('ok');
};
export const config = { schedule: '*/30 * * * *' };
