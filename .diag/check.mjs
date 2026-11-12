const SITE = 'https://modelcitizenapp.netlify.app';
const j = async p => { try { return await (await fetch(SITE + p)).json(); } catch (e) { return 'ERR ' + e.message; } };
const st = await j('/api/data/status'); console.log('STATUS', JSON.stringify(st).slice(0, 1500));
const al = await j('/api/data/alerts'); console.log('ALERTS', typeof al === 'object' ? JSON.stringify({ t: al?.t && new Date(al.t).toISOString(), n: al?.list?.length }) : al);
const et = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
for (const sp of ['NFL', 'NBA', 'NHL', 'CFB', 'CBB']) for (const d of [y, et]) { const s = await j(`/api/data/lines?sport=${sp}&day=${d}`); console.log('SNAPS', sp, d, Array.isArray(s) ? s.length + ' snapshots: ' + s.map(x => new Date(x.t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })).join(', ') : s); }
