export type AnchoredStretch = {
  id: string;
  gameId: string;
  teamTricode: string;
  lineupNames: string[];
  period: number;
  startClockLabel: string;
  endClockLabel: string;
  expectedOffPoss: number;
  expectedDefPoss: number;
  expectedPtsFor: number;
  expectedPtsAgainst: number;
  note: string;
};

export const ORL_MIN_ANTHONY_STRETCHES: AnchoredStretch[] = [
  {
    id: 'anthony-q1-starters',
    gameId: '0022500915',
    teamTricode: 'MIN',
    lineupNames: ['Anthony Edwards', 'Rudy Gobert', 'Julius Randle', 'Donte DiVincenzo', 'Jaden McDaniels'],
    period: 1,
    startClockLabel: '12:00',
    endClockLabel: '4:58',
    expectedOffPoss: 18,
    expectedDefPoss: 18,
    expectedPtsFor: 20,
    expectedPtsAgainst: 13,
    note: 'PivotFade locked Q1 starter stretch.',
  },
  {
    id: 'anthony-q3-starters',
    gameId: '0022500915',
    teamTricode: 'MIN',
    lineupNames: ['Anthony Edwards', 'Rudy Gobert', 'Julius Randle', 'Donte DiVincenzo', 'Jaden McDaniels'],
    period: 3,
    startClockLabel: '12:00',
    endClockLabel: '6:43',
    expectedOffPoss: 10,
    expectedDefPoss: 10,
    expectedPtsFor: 9,
    expectedPtsAgainst: 14,
    note: 'PivotFade locked Q3 starter stretch.',
  },
  {
    id: 'anthony-q3-short-window',
    gameId: '0022500915',
    teamTricode: 'MIN',
    lineupNames: ['Anthony Edwards', 'Naz Reid', 'Julius Randle', 'Bones Hyland', 'Ayo Dosunmu'],
    period: 3,
    startClockLabel: '3:05',
    endClockLabel: '1:03',
    expectedOffPoss: 4,
    expectedDefPoss: 4,
    expectedPtsFor: 9,
    expectedPtsAgainst: 3,
    note: 'PivotFade short real window with same-clock FT/sub/admin complexity.',
  },
];
