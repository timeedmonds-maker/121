# PARSER_LOGIC

## Core principle

Implement a single parser-first engine using the Reed Q4-to-PivotFade resolved methodology.

Pipeline:

raw events  
→ normalized events  
→ same-clock timestamp clusters  
→ atomic substitution batches  
→ raw lineup windows  
→ resolved lineup windows  
→ canonical possessions  
→ trigger-lineup vs counted-lineup ownership  
→ display-boundary trim  
→ lineup aggregation  
→ player on/off aggregation

## Locked truths stored with the project

The Reed Q4 benchmark is permanent regression truth and is stored in `src/lib/reed-q4-regression.ts`.

Locked lineup rows:

1. A.Thompson, R.Sheppard, K.Durant, T.Eason, C.Capela — 4:46 | 11 Off Poss | 9 Def Poss | HOU 12-8 POR
2. A.Thompson, A.Sengun, R.Sheppard, D.Finney-Smith, T.Eason — 3:31 | 8 Off Poss | 8 Def Poss | HOU 8-7 POR
3. R.Sheppard, K.Durant, T.Eason, J.Okogie, C.Capela — 2:00 | 4 Off Poss | 4 Def Poss | HOU 2-0 POR
4. A.Thompson, R.Sheppard, K.Durant, J.Okogie, C.Capela — 1:19 | 3 Off Poss | 3 Def Poss | HOU 7-0 POR
5. A.Thompson, K.Durant, T.Eason, J.Okogie, C.Capela — 0:24 | 0 Off Poss | 2 Def Poss | HOU 0-2 POR

Locked aggregate truth:

- ON — 11:36 | 26 Off Poss | 24 Def Poss | HOU 29-15 POR
- OFF — 0:24 | 0 Off Poss | 2 Def Poss | HOU 0-2 POR

## Engine rules preserved in this build

- normalize every action into a common event shape
- resolve same-clock events together before possession logic
- batch same-team substitutions atomically
- construct raw lineup windows from period boundaries and sub batches
- classify micro-windows before counting ownership
- build possessions from control changes, not row counts
- preserve trigger-lineup vs counted-lineup lineage
- treat defensive rebounds as possession closures, not automatic zero-point possessions
- ignore pure boundary placeholders unless they carry control evidence
- trim display boundaries after counted ownership is known

## Important honesty line

This repo stores the correct architecture and the locked Reed Q4 benchmark. It does not claim that every whole-game Q1-Q4 attribution issue has already been re-proven in this package.


## Anthony Edwards ORL-MIN regression addendum

Additional validation truth from PivotFade for ORL vs MIN (game 0022500915):
- Anthony Edwards ON: 31:33 | 68 Off Poss | 68 Def Poss | MIN 72-75 ORL | -3
- Anthony Edwards OFF: 16:27 | 33 Off Poss | 32 Def Poss | MIN 20-44 ORL | -24

Visible lineup-level possession truth from PivotFade should be used to audit first divergence. This specifically pressures same-clock sub ownership, made-FG/final-FT follow-on possession creation, and bridge-window handling.
