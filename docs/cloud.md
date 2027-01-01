# Working in the cloud (owner, Dec 23 2026: "I run everything in the cloud")

## What runs where
- **Cloud session**: code, tests, commits. `bash tools/setup.sh` gets a new one ready; `bash tools/test-all.sh` = everything GitHub checks.
- **Live data from a session**: `/api/research/<what>` (`research.mjs`), read-only: `index`, `upd`, `preds?days=a,b` (7 at most), `pieces?day=`, `piecesum`, `pvp`, `ue`, `uecheck`, `ueshadow`, `uewatch`, `we`, `wenear`, `usage`, `status`. Needs `RESEARCH_KEY` (32+ characters) in Netlify and the same value as a **network secret** in Claude's cloud environment (website modelcitizensapp.com, header Authorization, prefix Bearer). Claude never sees it: `curl -s https://modelcitizensapp.com/api/research/index` just works. No key set = refused.
- **Robot** (`tools/robot/run.mjs`, `.github/workflows/robot.yml`): GitHub opens the live site in a hidden browser every 30 min on game nights (a game within 2 h, else it stops in seconds) and saves predictions and Citizen Locks; a morning run grades last night. GitHub's own timer is unreliable (3-5 starts a day on Dec 24-31), so since Jan 1 2027 our server starts it: `robot-cron.mjs`, every 5 min, 45-26 min before each NBA / NFL tip and once more at 25-10 min, in `watch` mode: it stays on the page until the last close tip (150 min at most) and `dayTick` re-checks injuries, lineups and picks. Red run = something wasn't saved.
- **Owner's PC**: only the NBA.com stats feeds (`tools/windows`), because NBA.com refuses our server.

## Robot rules
- Signs in with its own site key named **Robot** (made on the admin page; `isRobot` = hand-made key whose name starts with Robot, never an admin). Repo secret `ROBOT_KEY`; it runs only when the repo variable `ROBOT_ON` is `1`.
- **0 credits unless the owner allows some**: the server refuses it any odds pull that isn't already in the shared cache (up to 2 h old). The one exception: news dropped a pick and its new side needs fresh odds (`_w=news`, about 14 credits for that game), up to `ROBOT_CREDITS_DAY` a day (Netlify). Without it, props and locks are saved only for games whose lines someone loaded in the last 2 hours; game predictions always are.
- It can write only predictions and locks (server and script both check); it can't post alerts, change lineups or touch UnderEdge.
- **Turning it on (Melo, GitHub + Netlify owner; not done yet on Jan 1 2027, every run so far was skipped):**
  1. Site admin page: make a key named `Robot`, lifetime, no admin.
  2. GitHub repo → Settings → Secrets and variables → Actions: secret `ROBOT_KEY` = that key; variable `ROBOT_ON` = `1`.
  3. GitHub → Settings → Developer settings → Fine-grained tokens: only this repo, permission Actions = Read and write. Put it in Netlify as `ROBOT_GH_TOKEN`. It expires: renew it.
  4. Netlify: `ROBOT_CREDITS_DAY` = `300`. New values need a deploy.
  5. Test: GitHub → Actions → robot → Run workflow, mode `save`, within 2 h of a game. Green = working.
- Its log is public with the repo, so it prints counts only.
- `node tests/mock/robot.cjs` = the whole run against a fake site.

- **Jan 1 2027, first server start (4:15 PM ET):** the token worked, but the robot's page had no games (0 sims, 0 upcoming), so watch mode stopped after one check. Cause, from the 4:35 PM run: every ESPN request from the hidden browser failed while the same request from the script worked. `espnDirect` now fetches ESPN's feed in the script and hands it to the page. Since then it reloads the page up to twice, stays as long as ESPN's schedule (asked directly) has a tip within 45 min, and prints what the page saw plus failed requests by host and code. "Something was not saved" now means no simulated games or picks still waiting, not "nothing new".
