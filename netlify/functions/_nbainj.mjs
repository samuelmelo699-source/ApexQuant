// NBA official injury report (the league's own, filed by every team, published as a PDF every 15 minutes at
// ak-static.cms.nba.com/referee/injury/Injury-Report_<date>_<hh>_<mm><AM|PM>.pdf). Usually ahead of ESPN's injury list.
// Free, no key. Read into rows: { date, time, matchup, team, player ("First Last"), status, reason }.
const BASE = 'https://ak-static.cms.nba.com/referee/injury/Injury-Report_';
const STATUSES = ['Out', 'Questionable', 'Doubtful', 'Probable', 'Available'];
const etParts = d => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true })
  .formatToParts(d).map(p => [p.type, p.value]));
// report URLs from now back `n` quarter-hours (newest first); the hourly name style of older seasons as a fallback
export function reportUrls(now = new Date(), n = 8) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = new Date(Math.floor(now.getTime() / 900e3) * 900e3 - k * 900e3), p = etParts(d);
    const hh = p.hour === '00' ? '12' : p.hour, ap = p.dayPeriod.toUpperCase(), day = `${p.year}-${p.month}-${p.day}`;
    out.push({ url: `${BASE}${day}_${hh}_${p.minute}${ap}.pdf`, asOf: `${day} ${hh}:${p.minute} ${ap}`, t: d.getTime() });
  }
  return out;
}
export const flipName = s => { const m = String(s).match(/^\s*([^,]+),\s*(.+?)\s*$/); return m ? `${m[2]} ${m[1]}`.replace(/\s+/g, ' ').trim() : String(s).trim(); };
// table rows from pdf.js text items (x, y): columns found from the header row, cells carried down like the printed table
export function parseItems(pages) {
  const rows = [], notSubmitted = []; let cols = null, cur = {};
  const HEAD = [['date', /^game\s*date$/i], ['time', /^game\s*time$/i], ['matchup', /^matchup$/i], ['team', /^team$/i], ['player', /^player\s*name$/i], ['status', /^current\s*status$/i], ['reason', /^reason$/i]];
  for (const items of pages) {
    const its = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.x, y: i.y }));
    const hdr = HEAD.map(([k, re]) => [k, its.find(i => re.test(i.s))]).filter(([, i]) => i);
    if (hdr.length >= 6) cols = hdr.map(([k, i]) => [k, i.x]).sort((a, b) => a[1] - b[1]);
    if (!cols) continue;
    const bounds = cols.map(([k, x], j) => [k, j ? (cols[j - 1][1] + x) / 2 : -1e9]);
    const colOf = x => { let k = bounds[0][0]; for (const [kk, b] of bounds) if (x >= b - 2) k = kk; return k; };
    const lines = new Map(); for (const i of its) { const y = Math.round(i.y / 3) * 3; (lines.get(y) || lines.set(y, []).get(y)).push(i); }
    for (const y of [...lines.keys()].sort((a, b) => b - a)) {
      const line = lines.get(y).sort((a, b) => a.x - b.x), cell = {};
      for (const i of line) { const k = colOf(i.x); cell[k] = cell[k] ? `${cell[k]} ${i.s}` : i.s; }
      if (HEAD.filter(([k, re]) => cell[k] && re.test(cell[k])).length >= 4) continue;   // the header itself
      if (/^Injury Report:|^Page \d+ of/i.test(line.map(i => i.s).join(' '))) continue;
      for (const k of ['date', 'time', 'matchup']) if (cell[k]) { cur[k] = cell[k]; if (k !== 'time') cur.team = cur.team; }
      if (cell.team) cur.team = cell.team;
      const nys = /NOT YET SUBMITTED/i.test(`${cell.player || ''} ${cell.status || ''} ${cell.reason || ''}`);
      if (nys) { if (cur.team) notSubmitted.push({ team: cur.team, matchup: cur.matchup, date: cur.date }); continue; }
      if (!cell.player || !cell.status) continue;
      const st = STATUSES.find(s => new RegExp(`^${s}\\b`, 'i').test(cell.status)); if (!st) continue;
      rows.push({ date: cur.date || '', time: cur.time || '', matchup: cur.matchup || '', team: cur.team || '', player: flipName(cell.player), status: st, reason: cell.reason || '' });
    }
  }
  return { rows, notSubmitted };
}
// fallback when no header is found: "Last, First Status Reason" lines, team names spotted inline
export function parseText(text, teams = []) {
  const rows = []; let team = '', matchup = '';
  for (const ln of String(text).split(/\n+/)) {
    const mm = ln.match(/\b([A-Z]{2,4}@[A-Z]{2,4})\b/); if (mm) matchup = mm[1];
    const tn = teams.find(t => ln.includes(t)); if (tn) team = tn;
    const m = ln.match(/([A-Z][A-Za-z.'\- ]+(?: (?:Jr\.|Sr\.|II|III|IV))?),\s*([A-Z][A-Za-z.'\-]+(?: [A-Z][A-Za-z.'\-]+)?)\s+(Out|Questionable|Doubtful|Probable|Available)\b\s*(.*)$/);
    if (m) rows.push({ date: '', time: '', matchup, team, player: `${m[2]} ${m[1].replace(new RegExp(`^.*?${team ? team.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '\\b\\B'}\\s*`), '').trim()}`.trim(), status: m[3], reason: m[4] || '' });
  }
  return { rows, notSubmitted: [] };
}
export async function pdfPages(buf) {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(buf)), pages = [];
  for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent();
    pages.push(tc.items.map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5] }))); }
  return pages;
}
// newest report that exists: fetch, parse, return { asOf, url, rows, notSubmitted, at }
export async function latestReport(now = new Date(), fetcher = fetch) {
  for (const c of reportUrls(now, 10)) {
    let r; try { r = await fetcher(c.url, { headers: { 'user-agent': 'Mozilla/5.0 ModelCitizenApp' } }); } catch { continue; }
    if (!r.ok) continue;
    const pages = await pdfPages(await r.arrayBuffer());
    let parsed = parseItems(pages);
    if (!parsed.rows.length) parsed = parseText(pages.map(p => p.map(i => i.str).join(' ')).join('\n'));
    return { asOf: c.asOf, url: c.url, t: c.t, at: new Date().toISOString(), ...parsed };
  }
  return null;
}
