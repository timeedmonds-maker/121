# TECHNICAL_SPEC

## Objective

Build a private-use live NBA webapp that reads the live NBA play-by-play and boxscore feeds, computes player team on/off data in real time, and exposes full debug surfaces so possession or lineup attribution can be audited quickly.

## Required engine properties

### 1. One engine only

There must not be separate logic for:

- live dashboard
- Q4 validation
- full-game aggregation

The live dashboard must sit on top of the same parser stack.

### 2. Event normalization

Each raw row should normalize into a common structure with:

- event identity
- period / clock / absolute elapsed time
- team and opponent team
- actor and secondary player identity
- action type / subtype / description
- score state
- possession field when available
- boolean flags for substitution / FT / rebound / foul / jump ball / technical / clear path / flagrant / boundary

### 3. Timestamp clusters

Every event sharing `(period, clock)` becomes a single timestamp cluster.

Each cluster should expose:

- rule class
- score before / after
- team tags
- possession team tag if derivable
- whether the cluster contains subs, scoring evidence, or control-change evidence
- its possession outcome label

### 4. Atomic sub batching

All same-clock, same-team substitutions must be grouped and applied together.

### 5. Lineup windows

Construct raw lineup windows from:

- period start
- each team sub batch
- period end / live current boundary

Then resolve micro-windows using standalone possession evidence and bridge logic.

### 6. Canonical possessions

Possessions must be control intervals, not row counts.

Track:

- trigger cluster
- offense / defense team
- trigger offense lineup
- trigger defense lineup
- resolved / counted lineups
- start and end reason
- score before / after
- points for / against
- flags

### 7. Score sanity

Any possession with `ptsFor > 5` or `ptsAgainst > 5` should be flagged.

### 8. Validation surfaces

The app should expose:

- cluster audit
- sub batch audit
- raw lineup windows
- resolved lineup windows
- canonical possession ledger
- sanity flags
- first divergence string
- locked Reed Q4 regression panel

## Current repo status

The current package implements this architecture and ships the locked Q4 truth, but does not claim complete PivotFade-equivalent whole-game validation for every unresolved Q1-Q3 Reed case.


## Anthony Edwards ORL-MIN regression addendum

Additional validation truth from PivotFade for ORL vs MIN (game 0022500915):
- Anthony Edwards ON: 31:33 | 68 Off Poss | 68 Def Poss | MIN 72-75 ORL | -3
- Anthony Edwards OFF: 16:27 | 33 Off Poss | 32 Def Poss | MIN 20-44 ORL | -24

Visible lineup-level possession truth from PivotFade should be used to audit first divergence. This specifically pressures same-clock sub ownership, made-FG/final-FT follow-on possession creation, and bridge-window handling.
