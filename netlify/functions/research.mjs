// Read-only copy of the site's own records for Claude's cloud sessions (owner, Dec 23 2026: "run everything in the cloud").
//   GET /api/research/<what>   with  Authorization: Bearer <RESEARCH_KEY>
// Off until RESEARCH_KEY (32+ random characters) is set in Netlify. It can't write, spend Odds API credits or see members, keys or lineups.
//   index · upd · preds?days=2026-12-22,2026-12-23 (7 at most) · pieces?day= · piecesum · pvp · ue · uecheck · ueshadow · uewatch · we · wenear · usage · status
import { store, getJSON, json } from './_shared.mjs';
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function allowed(req) {
  const key = process.env.RESEARCH_KEY || ''; if (key.length < 32) return false;
  const [a, b] = await Promise.all([sha(key), sha((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''))]);
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0;
}
const BLOB = { index: 'preds/index', upd: 'preds/upd', pvp: 'preds/pvp', piecesum: 'pieces/sum', ue: 'ue/log', uecheck: 'ue/check', ueshadow: 'ue/shadow', overserver: 'ue/watch/check', we: 'we/log', wenear: 'we/near', status: 'state' };
const okDay = d => /^\d{4}-\d\d-\d\d$/.test(d || '');
export default async req => {
  if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
  if (!(await allowed(req))) return json({ error: 'forbidden' }, 403);
  const url = new URL(req.url), what = url.pathname.split('/').pop(), st = await store();
  if (Object.hasOwn(BLOB, what)) return json(await getJSON(st, BLOB[what], null));
  if (what === 'preds') {
    const days = (url.searchParams.get('days') || '').split(',').filter(okDay).slice(0, 7);
    return json((await Promise.all(days.map(async d => Object.values(await getJSON(st, `preds/${d}`, {}))))).flat());
  }
  if (what === 'pieces') { const d = url.searchParams.get('day'); return okDay(d) ? json(Object.values(await getJSON(st, `pieces/${d}`, {}))) : json({ error: 'day' }, 400); }
  if (what === 'uewatch') return json({ mode: await getJSON(st, 'ue/watch/mode', null), state: await getJSON(st, 'ue/watch/state', null), log: await getJSON(st, 'ue/watch/log', null) });
  if (what === 'usage') { const out = {}; for (let i = 0; i < 14; i++) { const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() - i * 864e5)); const u = await getJSON(st, `usage/${d}`, null); if (u) out[d] = u; } return json(out); }
  return json({ error: 'unknown', what: [...Object.keys(BLOB), 'preds', 'pieces', 'uewatch', 'usage'] }, 404);
};
export const config = { path: '/api/research/*', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
