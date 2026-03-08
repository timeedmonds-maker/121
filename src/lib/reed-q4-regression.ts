import type { RegressionStatus } from '@/lib/types';

export const REED_Q4_REGRESSION: RegressionStatus = {
  name: 'Reed Q4 vs PivotFade',
  isLocked: true,
  status: 'loaded',
  note:
    'Locked benchmark only. This package stores the permanent solved Q4 truth and exposes it in the app, but it does not claim whole-game Reed validation has been re-proven inside this turn.',
  lockedRows: [
    {
      lineupNames: ['A.Thompson', 'R.Sheppard', 'K.Durant', 'T.Eason', 'C.Capela'],
      minutes: '4:46',
      offPoss: 11,
      defPoss: 9,
      ptsFor: 12,
      ptsAgainst: 8,
    },
    {
      lineupNames: ['A.Thompson', 'A.Sengun', 'R.Sheppard', 'D.Finney-Smith', 'T.Eason'],
      minutes: '3:31',
      offPoss: 8,
      defPoss: 8,
      ptsFor: 8,
      ptsAgainst: 7,
    },
    {
      lineupNames: ['R.Sheppard', 'K.Durant', 'T.Eason', 'J.Okogie', 'C.Capela'],
      minutes: '2:00',
      offPoss: 4,
      defPoss: 4,
      ptsFor: 2,
      ptsAgainst: 0,
    },
    {
      lineupNames: ['A.Thompson', 'R.Sheppard', 'K.Durant', 'J.Okogie', 'C.Capela'],
      minutes: '1:19',
      offPoss: 3,
      defPoss: 3,
      ptsFor: 7,
      ptsAgainst: 0,
    },
    {
      lineupNames: ['A.Thompson', 'K.Durant', 'T.Eason', 'J.Okogie', 'C.Capela'],
      minutes: '0:24',
      offPoss: 0,
      defPoss: 2,
      ptsFor: 0,
      ptsAgainst: 2,
    },
  ],
  lockedAggregate: {
    onMinutes: '11:36',
    onOffPoss: 26,
    onDefPoss: 24,
    onPtsFor: 29,
    onPtsAgainst: 15,
    offMinutes: '0:24',
    offOffPoss: 0,
    offDefPoss: 2,
    offPtsFor: 0,
    offPtsAgainst: 2,
  },
};
