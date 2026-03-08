# NBA Live On/Off Webapp

Private-use Next.js app that polls the NBA live scoreboard, boxscore, and play-by-play feeds, then runs a **single parser-first control engine** to turn the feed into live player on/off data.

## What changed in this package

This version replaces the earlier baseline concept with a fuller parser architecture aligned to your Reed Q4 -> PivotFade methodology:

- normalized event layer
- same-clock timestamp clusters
- atomic substitution batching by team
- raw lineup windows
- resolved lineup windows
- canonical possessions built from control changes rather than row counts
- player on/off aggregation driven by those possessions
- debug surfaces for clusters, sub batches, lineup windows, and possessions
- locked Reed Q4 regression block stored in-repo

## NBA live feed endpoints used

The app fetches from the NBA live CDN endpoints that the `nba_api` live endpoint docs also describe:

- `https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json`
- `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_{game_id}.json`
- `https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_{game_id}.json`

## Current honesty status

This package now reflects the **correct architectural stack** for the new build.

It does **not** claim that every whole-game edge case has already been fully re-validated against PivotFade for every player and every game. The locked Reed Q4 benchmark is included, exposed in the UI, and stored in `src/lib/reed-q4-regression.ts`, but whole-game Reed Q1-Q3 validation is still not asserted as solved.

## Files to know

- `src/lib/onoff-engine.ts` — parser-first engine
- `src/lib/reed-q4-regression.ts` — locked Q4 truth block
- `PARSER_LOGIC.md` — saveable parser logic brief
- `TECHNICAL_SPEC.md` — implementation-oriented build brief

## Local run

```bash
npm install
npm run dev
```

Then open:

```bash
http://localhost:3000
```

## Deploy to GitHub + Vercel

1. Create a new GitHub repo.
2. Upload this project.
3. Import the repo into Vercel.
4. Deploy with default settings.

No environment variables are required.

## What the live UI shows

- today scoreboard selector
- manual game ID loader
- live player on/off table
- canonical possessions table
- timestamp cluster audit table
- raw and resolved lineup window tables
- atomic substitution batch table
- locked Reed Q4 regression panel

## Suggested next patch

The right next step is to validate this exact engine against your known HOU vs POR data and then tighten the remaining edge cases:

- Q1-Q3 Reed full-game surfacing
- counted-lineup attribution through continuation contexts
- additional trigger-lineup edge cases for technicals / clear-path / flagrant situations
- first-wrong-possession comparison against your PivotFade truth tables


## Anthony Edwards ORL-MIN regression addendum

Additional validation truth from PivotFade for ORL vs MIN (game 0022500915):
- Anthony Edwards ON: 31:33 | 68 Off Poss | 68 Def Poss | MIN 72-75 ORL | -3
- Anthony Edwards OFF: 16:27 | 33 Off Poss | 32 Def Poss | MIN 20-44 ORL | -24

Visible lineup-level possession truth from PivotFade should be used to audit first divergence. This specifically pressures same-clock sub ownership, made-FG/final-FT follow-on possession creation, and bridge-window handling.


## Additional regression docs

- `ANTHONY_REGRESSION.md` — full-game Anthony Edwards ON/OFF regression truth for ORL vs MIN, including lineup rows, possession counts, and visible official MIN player box totals.


## v3 review patch

This review patch makes a real parser change tied to the Anthony Edwards ORL-MIN evidence:

- same-clock made-FG plus foul/FT continuation clusters now stay inside the same open possession instead of auto-closing on the made basket
- this is meant to reduce false possession splits around and-one / continuation sequences such as the Gobert Q1 example from the PivotFade run screenshots
- package filename is versioned separately for redeploy testing


## V9 forensic additions

- Carry segment audit for anchored stretches
- First-missing-possession classification
- Live-data only forensic panel remains active against NBA feeds
