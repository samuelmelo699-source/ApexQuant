// verify the live /api/scheme endpoints after deploy
const base = 'https://modelcitizenapp.netlify.app';
for (let i = 0; i < 12; i++) {
  const r = await fetch(`${base}/data/nfl-cover-2025.json`).catch(() => null);
  if (r?.ok) { console.log('cover file live', (await r.text()).length, 'bytes'); break; }
  console.log('waiting for deploy…', r?.status); await new Promise(s => setTimeout(s, 20000));
}
for (const sp of ['NBA', 'NFL']) {
  const t = Date.now(); const r = await fetch(`${base}/api/scheme?sport=${sp}`); const tx = await r.text();
  let info = tx.slice(0, 300); try { const j = JSON.parse(tx), d = j.nba || j.nfl; info = d ? `built ${d.built} · ${Object.keys(d.teams || {}).length} teams · ${Object.keys(d.players || {}).length} players · sample ${JSON.stringify((d.teams || {})[sp === 'NBA' ? 'BOS' : 'PHI']).slice(0, 250)}` : 'EMPTY ' + tx.slice(0, 200); } catch {}
  console.log(`LIVE ${sp}: HTTP ${r.status} in ${Date.now() - t} ms · ${info}`);
}
