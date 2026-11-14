'use strict';
/* What /api/pro.js sends to visitors who aren't PRO members while the paywall is on.
   tools/build.mjs adds an empty stand-in for every other top-level name in src/pro.js, so the free page never breaks.
   Hand-written stand-ins live here (they win over the generated ones). */
window.MC_PRO = 'stub';
const PRO_LOCK = (what, view = 'props') => `<div class="inset sm pro-lock">🔒 <b>${what}</b> are part of ModelCitizen <span class="acc-pro">PRO</span>.
  <button type="button" class="btn-go" data-accopen="${view}">Unlock PRO</button></div>`;
function playerMarkets() { return []; }   // the free Simulator keeps game lines only
function renderPlayerTabs() { for (const t of ['props', 'td', 'td30']) { const el = $(`tab-${t}`); if (el) el.innerHTML = PRO_LOCK('Player props'); } }
function msRender() { const b = $('msBody'); if (b) b.innerHTML = PRO_LOCK('Matchup sheets'); }
document.addEventListener('click', e => { const b = e.target.closest?.('[data-accopen]'); if (b) accOpen(b.dataset.accopen); });
document.addEventListener('toggle', e => { if (e.target.matches?.('[data-drop="sheet"]') && e.target.open) msRender(); }, true);
