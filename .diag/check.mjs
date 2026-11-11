for (let i = 0; i < 12; i++) {
  const h = await (await fetch('https://modelcitizenapp.netlify.app/?v=' + Date.now())).text();
  const d = await fetch('https://modelcitizenapp.netlify.app/data/cbb-prior-2026.json?v=' + Date.now());
  const ok = h.includes('RATINGS_VER = 2') && d.ok;
  console.log('LIVE', i, 'new code', h.includes('RATINGS_VER = 2'), '| data file', d.status, d.ok ? (await d.json()).games + ' games' : '');
  if (ok) break; await new Promise(r => setTimeout(r, 10000));
}
