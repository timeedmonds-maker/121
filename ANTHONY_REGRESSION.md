# Anthony Edwards regression block

Locked validation truth for ORL vs MIN on 2026-03-08, derived from PivotFade screenshots and official game box screenshots.

## Aggregate truth

### Anthony ON
- Minutes: 31:33
- Points for / against: 72-75
- Plus-minus: -3
- Off possessions: 68
- Def possessions: 68

### Anthony OFF
- Minutes: 16:27
- Points for / against: 20-44
- Plus-minus: -24
- Off possessions: 33
- Def possessions: 32

## Anthony ON lineup rows
1. A.Edwards, R.Gobert, J.Randle, D.DiVincenzo, J.McDaniels — 12:19 | 29-27 ORL | +2 | 28 Off Poss | 28 Def Poss
2. A.Edwards, R.Gobert, N.Reid, D.DiVincenzo, J.McDaniels — 4:40 | 7-8 ORL | -1 | 9 Off Poss | 10 Def Poss
3. A.Edwards, R.Gobert, N.Reid, A.Dosunmu, J.McDaniels — 3:41 | 8-14 ORL | -6 | 8 Off Poss | 8 Def Poss
4. A.Edwards, R.Gobert, J.Randle, B.Hyland, J.McDaniels — 3:10 | 2-8 ORL | -6 | 6 Off Poss | 7 Def Poss
5. A.Edwards, R.Gobert, N.Reid, B.Hyland, D.DiVincenzo — 2:44 | 8-5 ORL | +3 | 6 Off Poss | 5 Def Poss
6. A.Edwards, R.Gobert, N.Reid, B.Hyland, A.Dosunmu — 2:25 | 7-7 ORL | 0 | 5 Off Poss | 5 Def Poss
7. A.Edwards, N.Reid, J.Randle, B.Hyland, A.Dosunmu — 2:02 | 9-3 ORL | +6 | 4 Off Poss | 4 Def Poss
8. A.Edwards, N.Reid, A.Dosunmu, D.DiVincenzo, J.McDaniels — 0:32 | 2-3 ORL | -1 | 2 Off Poss | 1 Def Poss

## Anthony OFF lineup rows
1. B.Hyland, R.Zikarsky, J.Phillips, T.Shannon, J.Clark — 4:36 | 4-11 ORL | -7 | 7 Off Poss | 7 Def Poss
2. N.Reid, J.Randle, B.Hyland, A.Dosunmu, T.Shannon — 3:33 | 5-6 ORL | -1 | 8 Off Poss | 7 Def Poss
3. R.Gobert, N.Reid, B.Hyland, A.Dosunmu, D.DiVincenzo — 2:37 | 8-9 ORL | -1 | 6 Off Poss | 6 Def Poss
4. N.Reid, J.Randle, A.Dosunmu, D.DiVincenzo, J.McDaniels — 1:58 | 2-7 ORL | -5 | 4 Off Poss | 3 Def Poss
5. R.Gobert, J.Randle, A.Dosunmu, D.DiVincenzo, J.McDaniels — 1:31 | 0-4 ORL | -4 | 4 Off Poss | 4 Def Poss
6. N.Reid, J.Randle, B.Hyland, A.Dosunmu, D.DiVincenzo — 1:25 | 0-4 ORL | -4 | 2 Off Poss | 3 Def Poss
7. N.Reid, B.Hyland, A.Dosunmu, D.DiVincenzo, J.McDaniels — 0:47 | 1-3 ORL | -2 | 2 Off Poss | 2 Def Poss

## Regression implications

- Short windows are not bridge-only by duration. The 0:32 ON window and 0:47 OFF window are real counted windows because they own standalone possession evidence.
- Player ON/OFF minutes can be right while possession ownership inside those windows is wrong.
- Defensive rebounds close prior possessions but must not auto-create ghost zero-point follow-on possessions.
- Made FG and terminal FT clusters should not auto-open a new possession on the same timestamp without explicit control-establishing evidence.
- Trigger-lineup lineage must be preserved across same-clock substitutions and foul continuations.

## Official Minnesota player box totals visible in screenshots

- Anthony Edwards — 34 PTS, 8/18 FG, 3/9 2PT, 5/9 3PT, 13/14 FT, 2 DREB, 1 OREB, 2 STL, 2 BLK, 0 TOV
- Rudy Gobert — 12 PTS, 6/6 FG, 6/6 2PT, 0/3 FT, 6 DREB, 2 OREB, 2 STL, 1 BLK, 2 TOV
- Naz Reid — 13 PTS, 5/10 FG, 4/6 2PT, 1/4 3PT, 2/4 FT, 6 DREB, 2 OREB, 1 TOV
- Julius Randle — 14 PTS, 6/14 FG, 5/10 2PT, 1/4 3PT, 1/2 FT, 7 DREB, 2 OREB, 2 STL, 4 TOV
- Bones Hyland — 9 PTS, 3/10 FG, 2/4 2PT, 1/6 3PT, 2/2 FT, 1 OREB, 1 TOV
- Rocco Zikarsky — 2 PTS, 1/1 FG, 1/1 2PT, 0 OREB, 0 DREB, 1 BLK
- Julian Phillips — 2 PTS, 0/2 FG, 0/1 2PT, 0/1 3PT, 2/2 FT, 1 BLK
- Ayo Dosunmu — 3 PTS, 1/6 FG, 0/2 2PT, 1/4 3PT, 2 DREB, 1 TOV
- T. Shannon — 0 PTS, 0/1 FG, 0/1 3PT
- Jaylen Clark — 0 PTS, 0/1 FG, 0/1 3PT
- Donte DiVincenzo — 0 PTS, 0/6 FG, 0/6 3PT, 2 DREB, 1 STL, 1 TOV
- Jaden McDaniels — 3 PTS, 0/9 FG, 0/5 2PT, 0/4 3PT, 3/4 FT, 4 DREB, 3 STL, 2 TOV
