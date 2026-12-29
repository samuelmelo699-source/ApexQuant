// Copies the UnderEdge rules out of index.html into netlify/functions/_ue_rules.mjs, so the page and the server watcher
// (ue-watch.mjs) always run the same rules. Run it after changing any UnderEdge rule: node tools/build-ue-rules.mjs
// tests/server.mjs fails when the copy is out of date. Never edit _ue_rules.mjs by hand.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const NAMES = ['num', 'clamp', 'signed', 'normCdf', 'invNorm', 'implied', 'fmtOdds', 'SHARP_SET',
  'UE_CFG', 'UE_HIGH_MAJOR', 'ueProf', 'UE_RATE_SD', 'UE_ODDS_S', 'ueUpHalf', 'ueClock', 'ueParseClock', 'ueEval', 'UE_PPP', 'ueTempo', 'ueBoard', 'ueFixClock',
  'ueTok', 'ueSim', 'UE_NAME_MIN', 'ueFindEv', 'ueTotals', 'UE_FRESH_MS', 'ueLogRow', 'ueShadowRow', 'ueAlertItem', 'UE_LN_SPORT', 'ueKalKey', 'ueKalOne', 'ueKalMatch',
  'UE_CK', 'OE_MIN', 'OE_LG', 'OE_DEF', 'oeDeflate', 'oeEval', 'ueCkAt', 'ueCheckCp', 'ueCheckRow'];
// the pieces that decide a play: their fingerprint tells an open tab its rules are old (index.html ueVerWait)
const RULES = ['UE_CFG', 'UE_HIGH_MAJOR', 'ueProf', 'UE_RATE_SD', 'ueUpHalf', 'ueClock', 'ueParseClock', 'ueFixClock', 'ueEval', 'ueTotals', 'UE_FRESH_MS'];
const ok = s => { try { new Function(s); return true; } catch { return false; } };
async function pick(names) {
  const L = (await readFile(new URL('../index.html', import.meta.url), 'utf8')).replace(/\r/g, '').split('\n'), out = [];
  for (const n of names) {
    const re = new RegExp(`^(?:const ${n} = |(?:async )?function ${n}\\()`), at = L.map((x, i) => re.test(x) ? i : -1).filter(i => i >= 0);
    if (at.length !== 1) throw new Error(`${n}: found ${at.length} times in index.html`);
    let j = at[0], s = L[j]; while (!ok(s)) { if (++j > at[0] + 400) throw new Error(`${n}: no end found`); s += '\n' + L[j]; }
    out.push(s);
  }
  return out;
}
// comments and spacing don't count, so only a real rule change moves it
export async function rulesVersion() {
  const { transform } = await import('esbuild'), { createHash } = await import('node:crypto');
  return createHash('sha256').update((await transform((await pick(RULES)).join('\n'), { loader: 'js', minifyWhitespace: true, legalComments: 'none' })).code).digest('hex').slice(0, 12);
}
export async function build() {
  const out = await pick(NAMES);
  return `// GENERATED from index.html by tools/build-ue-rules.mjs. Don't edit: change the rule in index.html and run the tool.
const UE = { fresh: {}, tempo: {}, wantFresh: null };
let S = { lines: {}, log: [] };
const ueSt = () => S;
export const useState = s => { S = s; UE.fresh = {}; };
${out.join('\n')}
export { UE, UE_ODDS_KEY, ${NAMES.join(', ')} };
`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await writeFile(new URL('../netlify/functions/_ue_rules.mjs', import.meta.url), await build()); console.log('netlify/functions/_ue_rules.mjs written');
}
