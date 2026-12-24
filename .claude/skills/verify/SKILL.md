---
name: verify
description: Check a ModelCitizens change before showing it to the owner or pushing. Use after any edit to index.html, netlify/functions or tools.
---
Show evidence (output, a screenshot, a number), not "it works".
1. **Setup** (new session): `bash tools/setup.sh`.
2. **The thing you changed**: a mock page test in `tests/mock/` (`base.cjs` opens the real page with every request answered locally: no internet, 0 credits, clock at 6 PM ET). `proven` · `minutes` · `confidence` · `grades` · `firstbasket` · `ncaaw` · `robot`. Copy the closest one for something new. Run with `PLAYWRIGHT` set to a Playwright install if it isn't in `node_modules`.
3. **A visual change**: screenshot at 390 and 1280 and look at it. Use logos, long names and real-size numbers. Send before / after to the owner first.
4. **Model math, records or picks**: show that the numbers that shouldn't move didn't (same output before and after), and score it on later games than the ones it was picked on. One night proves nothing.
5. **Before a push, once**: `bash tools/test-all.sh` → PASS. Then rebase, and push only when the owner said so.
6. **After a deploy**: open the live site or read `/api/research/status`; say plainly what you couldn't check.
