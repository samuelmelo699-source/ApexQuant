#!/bin/bash
# Everything GitHub runs, before a push. Prints only problems; ends with PASS or FAIL. About 3 minutes.
cd "$(dirname "$0")/.."; [ -d /opt/npm-tools/node_modules/playwright ] && export PLAYWRIGHT="${PLAYWRIGHT:-/opt/npm-tools/node_modules/playwright/index.js}"
bad=0; o=$(node tests/server.mjs 2>&1) || { bad=1; echo "$o" | grep -v '^ok'; }
node tools/build-site.mjs > /dev/null || { bad=1; echo 'FAIL the site does not build'; }
o=$(node tests/site.mjs 2>&1) || { bad=1; echo "$o" | grep -v '^ok'; }
[ $bad = 0 ] && echo PASS || { echo FAIL; exit 1; }
