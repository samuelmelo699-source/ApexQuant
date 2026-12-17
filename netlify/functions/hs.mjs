// GET /api/hs?u=<ESPN image URL> → the same image from our own address, so the card-image tool (html2canvas) can draw
// player headshots and team logos without the browser blocking them (a cross-site image with no CORS header taints the
// canvas, so the faces came out blank). Only ESPN's headshot / logo folders are allowed. Free; cached a week at the CDN.
import { sameSite } from './_shared.mjs';
const OK = /^https:\/\/a\.espncdn\.com\/(i\/headshots\/|i\/teamlogos\/|combiner\/i\?img=\/i\/(headshots|teamlogos)\/)[\w\-\/.%=&?]+$/;
export default async (req) => {
  const u = new URL(req.url).searchParams.get('u') || '';
  if (!OK.test(u) || /\.\./.test(u)) return new Response('bad image', { status: 400 });
  if (!sameSite(req)) return new Response('forbidden', { status: 403 });
  try {
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 ModelCitizens' }, signal: AbortSignal.timeout(8000) });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\//.test(type)) return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=3600' } });
    const body = await r.arrayBuffer();
    if (body.byteLength > 2e6) return new Response('too big', { status: 413 });
    return new Response(body, { status: 200, headers: { 'content-type': type, 'cache-control': 'public, max-age=604800', 'netlify-cdn-cache-control': 'public, s-maxage=604800, durable', 'access-control-allow-origin': '*' } });
  } catch { return new Response('fetch failed', { status: 502 }); }
};
export const config = { path: '/api/hs' };
