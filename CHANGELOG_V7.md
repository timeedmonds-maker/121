# Changelog v7

- Added immediate post-score reopen support for made FG and final FT closures so the live possession ledger does not undercount follow-on possessions after scores.
- Added period-start carry inference from the next meaningful live-data cluster when a quarter opens with a boundary placeholder before explicit control appears.
- Preserved raw displayStart for real short windows that begin with FT/admin/boundary continuity before the first counted possession.
- Build marker updated to forensic-v7-live-data.
