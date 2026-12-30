// Netlify build (owner, Dec 21 2026: "split up and protect the code", stage 1). Copies ONLY what visitors need into out/ (allowlist):
// before, the whole repo was published, so CLAUDE.md (every rule and formula), README.md, tools/, tests/ and the server code were public.
// The page's scripts and styles are minified: comments gone, local names shortened. Top-level names stay (onclick handlers, js/clip.js and
// the sims worker use them), so this makes the model harder to read, not secret: the secret part is moving it to the server (next stages).
// Any problem exits 1: Netlify then keeps the last good version live.
import { transform } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { rulesVersion } from './build-ue-rules.mjs';
import { ueNflJs } from './ue-nfl.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'out');
const js = async s => (await transform(s, { loader: 'js', minify: true, target: 'es2022', legalComments: 'none', charset: 'utf8' })).code;
const css = async s => (await transform(s, { loader: 'css', minify: true, target: 'esnext', legalComments: 'none', charset: 'utf8' })).code;
async function html(src) {   // split on <script> / <style> so only real markup loses its comments
  const parts = src.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/i), res = [];
  for (const p of parts) {
    const m = p.match(/^(<(script|style)\b[^>]*>)([\s\S]*)(<\/\2>)$/i);
    if (!m) { res.push(p.replace(/<!--(?!\[if)[\s\S]*?-->/g, '')); continue; }
    if (!m[3].trim() || /\btype\s*=\s*["']?(?!text\/javascript|module)/i.test(m[1])) { res.push(p); continue; }
    const code = m[2].toLowerCase() === 'style' ? await css(m[3]) : await js(m[3]);
    if (/<\/(script|style)/i.test(code)) throw new Error('closing tag inside minified code');
    res.push(m[1] + code.trim() + m[4]);
  }
  return res.join('');
}
await rm(out, { recursive: true, force: true }); await mkdir(path.join(out, 'js'), { recursive: true });
const ueV = await rulesVersion(); await writeFile(path.join(out, 'ue-rules.json'), JSON.stringify({ v: ueV }));   // an open UnderEdge tab compares its own stamp with this file
const size = {};
for (const f of ['index.html', 'admin.html']) { const s = (await readFile(path.join(root, f), 'utf8')).replace("'__UE_RULES__'", `'${ueV}'`), r = await html(s); await writeFile(path.join(out, f), r); size[f] = [s.length, r.length]; }
for (const f of (await readdir(path.join(root, 'js'))).filter(f => f.endsWith('.js'))) { const s = await readFile(path.join(root, 'js', f), 'utf8'), r = await js(s); await writeFile(path.join(out, 'js', f), r); size['js/' + f] = [s.length, r.length]; }
await writeFile(path.join(out, 'js', 'ue-nfl.js'), await js(await ueNflJs()));   // UnderEdge NFL rules, from the server's research file
await writeFile(path.join(out, 'sw.js'), await js(await readFile(path.join(root, 'sw.js'), 'utf8')));
for (const f of ['manifest.webmanifest', 'robots.txt', 'sitemap.xml', '404.html']) await cp(path.join(root, f), path.join(out, f));
for (const d of ['img', 'data']) await cp(path.join(root, d), path.join(out, d), { recursive: true });
const page = await readFile(path.join(out, 'index.html'), 'utf8');
for (const need of ['function simulate(', 'function accInit(', 'function ueEval(', 'function logPredictions(', 'id="viewNav"']) if (!page.includes(need)) throw new Error(`build lost ${need}`);
if (!page.includes(ueV) || page.includes('__UE_RULES__')) throw new Error('UnderEdge rules stamp missing');
for (const [f, [a, b]] of Object.entries(size)) console.log(`${f}: ${(a / 1e6).toFixed(2)} MB → ${(b / 1e6).toFixed(2)} MB`);
