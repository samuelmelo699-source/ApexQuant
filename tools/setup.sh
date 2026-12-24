#!/bin/bash
# Gets a fresh cloud session ready: packages + a browser for the tests. Safe to run again.
set -e; cd "$(dirname "$0")/.."
[ -d node_modules/@netlify/blobs ] || npm ci --no-audit --no-fund
if [ -d /opt/npm-tools/node_modules/playwright ]; then echo "Playwright: PLAYWRIGHT=/opt/npm-tools/node_modules/playwright/index.js"
else node -e "require('playwright')" 2>/dev/null || npm i --no-save playwright@1.63.0; npx playwright install chromium; fi
echo "Ready. Tests: node tests/server.mjs · node tools/build-site.mjs · node tests/site.mjs"
