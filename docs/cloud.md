# Working in the cloud (owner, Dec 23 2026: "I run everything in the cloud")

## What runs where
- **Cloud session**: code, tests, commits. `bash tools/setup.sh` gets a new one ready; `bash tools/test-all.sh` = everything GitHub checks.
- **Live data from a session**: `/api/research/<what>` (`research.mjs`), read-only: `index`, `upd`, `preds?days=a,b` (7 at most), `pieces?day=`, `piecesum`, `pvp`, `ue`, `uecheck`, `ueshadow`, `uewatch`, `we`, `wenear`, `usage`, `status`. Needs `RESEARCH_KEY` (32+ characters) in Netlify and the same value as a **network secret** in Claude's cloud environment (website modelcitizensapp.com, header Authorization, prefix Bearer). Claude never sees it: `curl -s https://modelcitizensapp.com/api/research/index` just works. No key set = refused.
- **Robot** (`tools/robot/run.mjs`, `.github/workflows/robot.yml`): GitHub opens the live site in a hidden browser every 30 min on game nights (a game within 2 h, else it stops in seconds) and saves predictions and Citizen Locks; a morning run grades last night. GitHub can start scheduled runs late. Red run = something wasn't saved.
- **Owner's PC**: only the NBA.com stats feeds (`tools/windows`), because NBA.com refuses our server.

## Robot rules
- Signs in with its own site key named **Robot** (made on the admin page; `isRobot` = hand-made key whose name starts with Robot, never an admin). Repo secret `ROBOT_KEY`; it runs only when the repo variable `ROBOT_ON` is `1`.
- **0 credits unless the owner allows some**: the server refuses it any odds pull that isn't already in the shared cache (up to 2 h old). `ROBOT_CREDITS_DAY` in Netlify = the most it may spend a day. Without it, props and locks are saved only for games whose lines someone loaded in the last 2 hours; game predictions always are.
- It can write only predictions and locks (server and script both check); it can't post alerts, change lineups or touch UnderEdge.
- Its log is public with the repo, so it prints counts only.
- `node tests/mock/robot.cjs` = the whole run against a fake site.
