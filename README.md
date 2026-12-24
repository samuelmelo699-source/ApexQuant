# ModelCitizens

A sports-betting model and simulator for NBA, NFL and college basketball, live at https://modelcitizensapp.com. Every game is simulated 10,000 times from real stats; betting lines are shown next to the model, never fed into it.

- **Working on it:** read [`CLAUDE.md`](CLAUDE.md) first (rules, workflow, what's frozen), then the file for your feature in [`docs/`](docs/).
- **The app:** `index.html` (one file, vanilla JS). Server code is in `netlify/functions/`.
- **Set up and test:** `bash tools/setup.sh`, then `bash tools/test-all.sh`.
- **Deploy:** Netlify builds `main` on every push, and each push costs credits. Push only when the owner says so.
- **What each tab does:** More → How to use, on the site.

The old feature list that was here (Nov 2026) is in git history.
