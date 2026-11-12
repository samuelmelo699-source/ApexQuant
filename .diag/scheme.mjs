// call the deploy-preview probe 3 times (stats.nba.com from Netlify's servers)
for (let i = 0; i < 3; i++) {
  const t = Date.now();
  try { const r = await fetch('https://deploy-preview-2--modelcitizenapp.netlify.app/api/nbaprobe', { signal: AbortSignal.timeout(30000) }); console.log(`PROBE ${i + 1}: HTTP ${r.status} ${Date.now() - t}ms ${(await r.text()).slice(0, 500)}`); }
  catch (e) { console.log(`PROBE ${i + 1}: ${e.message}`); }
}
