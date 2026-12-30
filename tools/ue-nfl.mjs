// UnderEdge NFL: the page runs the same rule file as the server's research job (netlify/functions/_ue-core.mjs + the NFL table in
// _ue-errors.mjs), so the two can't drift apart. Built into /js/ue-nfl.js, loaded only when an NFL game is live.
import { readFile } from 'node:fs/promises';
import errors from '../netlify/functions/_ue-errors.mjs';
export async function ueNflJs() {
  const core = (await readFile(new URL('../netlify/functions/_ue-core.mjs', import.meta.url), 'utf8')).replace(/^import errors .*$/m, '').replace(/^export /gm, '');
  if (/^\s*import\s/m.test(core) || !core.includes('function evaluate(') || !errors.NFL) throw new Error('_ue-core.mjs changed shape: check tools/ue-nfl.mjs');
  return `window.UE_NFL=(()=>{const errors=${JSON.stringify({ NFL: errors.NFL })};\n${core}\nreturn {evaluate,limits:limits.NFL,errors:errors.NFL}})();`;
}
