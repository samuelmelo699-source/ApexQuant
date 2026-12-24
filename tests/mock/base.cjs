const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const ROOT = require('path').resolve(__dirname, '../..');
// The real page with every request answered here: no internet, no credits. opts.route(url, route) answers what a test needs.
module.exports = async function open(width = 1280, opts = {}) {
  const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); const odds = [];
  const html = require('fs').readFileSync(process.env.HTML || ROOT + '/index.html', 'utf8');
  await page.route('**/*', r => { const u = r.request().url(); if (u.includes('/api/odds')) odds.push(u);
    if (opts.route) { const h = opts.route(u, r); if (h) return h; }
    if (u === 'http://app.local/' ) return r.fulfill({ status: 200, contentType: 'text/html', body: html });
    if (/^http:\/\/app\.local\/js\/[\w-]+\.js$/.test(u)) return r.fulfill({ status: 200, contentType: 'text/javascript', body: require('fs').readFileSync(ROOT + new URL(u).pathname, 'utf8') });
    if (u.includes('fonts.googleapis.com')) return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  const at = new Date(); at.setUTCHours(23, 0, 0, 0); await page.clock.setSystemTime(at);   // always about 6 PM ET, so made-up games never roll past midnight
  await page.goto('http://app.local/'); await page.waitForTimeout(1500);
  return { browser, page, errors, odds };
};
