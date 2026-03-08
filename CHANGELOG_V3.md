# Changelog v4

## Parser adjustments

- Added a same-clock FT continuity guard in `offenseTeamToOpen()` so `ft_trip` clusters do not open a new possession purely from the scoring team when there is no existing control context.
- This is targeted at PivotFade-validated sequences with same-clock free throws plus lineup changes / replay / timeout admin rows, including the Anthony Edwards ORL-MIN regression game.
- Updated engine description text to reference the v4 FT continuity guard.

## Why

Prior builds could still create ghost possession starts around same-clock free-throw clusters, especially where subs/admin rows lived inside the FT timestamp. This patch defers that bootstrap until a later explicit control marker (rebound, turnover, jump-ball resolution, or known current offense).
