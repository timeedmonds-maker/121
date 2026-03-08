export type NumericLike = number | string | null | undefined;

export type ScoreboardGame = {
  gameId: string;
  gameStatus: number;
  gameStatusText?: string;
  period?: number;
  gameClock?: string;
  gameTimeUTC?: string;
  homeTeam: {
    teamId: number;
    teamTricode: string;
    teamName?: string;
    teamCity?: string;
    score?: NumericLike;
    periods?: Array<{ period: number; score: NumericLike }>;
    timeoutsRemaining?: NumericLike;
    inBonus?: NumericLike;
  };
  awayTeam: {
    teamId: number;
    teamTricode: string;
    teamName?: string;
    teamCity?: string;
    score?: NumericLike;
    periods?: Array<{ period: number; score: NumericLike }>;
    timeoutsRemaining?: NumericLike;
    inBonus?: NumericLike;
  };
};

export type ScoreboardResponse = {
  scoreboard: {
    gameDate?: string;
    leagueId?: string;
    games: ScoreboardGame[];
  };
};

export type BoxscorePlayer = {
  personId: number;
  name?: string;
  nameI?: string;
  firstName?: string;
  familyName?: string;
  jerseyNum?: string;
  position?: string;
  starter?: string;
  oncourt?: string;
  played?: string;
  statistics?: {
    plusMinusPoints?: number;
    points?: number;
    minutes?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type BoxscoreTeam = {
  teamId: number;
  teamName?: string;
  teamCity?: string;
  teamTricode: string;
  score?: NumericLike;
  players: BoxscorePlayer[];
  [key: string]: unknown;
};

export type BoxscoreGame = {
  gameId: string;
  gameStatus: number;
  gameStatusText?: string;
  period?: number;
  gameClock?: string;
  regulationPeriods?: number;
  homeTeam: BoxscoreTeam;
  awayTeam: BoxscoreTeam;
  [key: string]: unknown;
};

export type BoxscoreResponse = {
  game: BoxscoreGame;
};

export type PlayByPlayAction = {
  actionNumber?: number;
  orderNumber?: number;
  period: number;
  periodType?: string;
  clock?: string;
  timeActual?: string;
  teamId?: number;
  teamTricode?: string;
  actionType?: string;
  subType?: string;
  descriptor?: string;
  qualifiers?: string[];
  personId?: number;
  possession?: number;
  scoreHome?: NumericLike;
  scoreAway?: NumericLike;
  shotResult?: string;
  pointsTotal?: NumericLike;
  description?: string;
  playerName?: string;
  personIdsFilter?: number[];
  jumpBallRecoverdPersonId?: number;
  jumpBallRecoveredName?: string;
  jumpBallWonPersonId?: number;
  jumpBallWonPlayerName?: string;
  jumpBallLostPersonId?: number;
  jumpBallLostPlayerName?: string;
  x?: number | null;
  y?: number | null;
  [key: string]: unknown;
};

export type PlayByPlayResponse = {
  game: {
    gameId: string;
    actions: PlayByPlayAction[];
  };
};

export type ClusterRuleClass =
  | 'live_ball'
  | 'ft_trip'
  | 'turnover'
  | 'rebound_window'
  | 'jump_ball'
  | 'admin_sub'
  | 'boundary_placeholder';

export type ClusterOutcome =
  | 'opened possession'
  | 'extended possession'
  | 'closed possession'
  | 'closed prior only'
  | 'closed previous and opened new'
  | 'ignored';

export type ResolvedWindowClassification =
  | 'standalone_real'
  | 'admin_only_bridge'
  | 'foul_continuation_window'
  | 'ignore_for_counting';

export type NormalizedEvent = {
  eventId: string;
  actionNumber: number;
  orderNumber: number;
  period: number;
  clock: string;
  clockRemaining: number;
  absoluteElapsed: number;
  team: number | null;
  teamTricode: string | null;
  opponentTeam: number | null;
  actorPlayerId: number | null;
  actorPlayerName: string | null;
  secondaryPlayerId: number | null;
  secondaryPlayerName: string | null;
  actionType: string;
  subType: string;
  description: string;
  pointsScoredOnEvent: number;
  scoreHome: number;
  scoreAway: number;
  possessionTeamId: number | null;
  raw: PlayByPlayAction;
  isSubstitution: boolean;
  isFreeThrow: boolean;
  isMadeShot: boolean;
  isMissedShot: boolean;
  isTurnover: boolean;
  isFoul: boolean;
  isRebound: boolean;
  isJumpBall: boolean;
  isTechnical: boolean;
  isClearPath: boolean;
  isFlagrant: boolean;
  isPeriodStart: boolean;
  isPeriodEnd: boolean;
};

export type TimestampCluster = {
  clusterId: string;
  period: number;
  clock: string;
  clockRemaining: number;
  absoluteElapsed: number;
  events: NormalizedEvent[];
  teamTags: number[];
  scoreBefore: { home: number; away: number };
  scoreAfter: { home: number; away: number };
  scoreDelta: { home: number; away: number };
  ruleClass: ClusterRuleClass;
  outcome: ClusterOutcome;
  containsSubs: boolean;
  containsAdminOnly: boolean;
  containsPossessionEvidence: boolean;
  containsControlChangeEvidence: boolean;
  containsScoringEvidence: boolean;
  possessionTeamId: number | null;
};

export type SubstitutionBatch = {
  batchId: string;
  period: number;
  clock: string;
  absoluteElapsed: number;
  team: number;
  teamTricode: string;
  events: string[];
  playersOut: number[];
  playersIn: number[];
  lineupBefore: number[];
  lineupAfter: number[];
  fallbackReason?: string;
};

export type RawLineupWindow = {
  id: string;
  teamId: number;
  teamTricode: string;
  lineup: number[];
  rawStart: string;
  rawEnd: string;
  rawStartElapsed: number;
  rawEndElapsed: number;
  openedByBatchId: string;
  closedByBatchId: string;
  sourcePeriodSpan: string;
};

export type ResolvedLineupWindow = {
  id: string;
  teamId: number;
  teamTricode: string;
  sourceRawIds: string[];
  lineup: number[];
  rawStart: string;
  rawEnd: string;
  rawStartElapsed: number;
  rawEndElapsed: number;
  displayStart: string;
  displayEnd: string;
  displayStartElapsed: number;
  displayEndElapsed: number;
  durationRaw: number;
  durationDisplay: number;
  classification: ResolvedWindowClassification;
  mergeReason: string;
};

export type CanonicalPossession = {
  possessionId: string;
  period: number;
  startClock: string;
  endClock: string;
  startElapsed: number;
  endElapsed: number;
  offenseTeam: number;
  defenseTeam: number;
  offenseTricode: string;
  defenseTricode: string;
  triggerClusterId: string;
  endClusterId: string;
  triggerOffenseLineup: number[];
  triggerDefenseLineup: number[];
  resolvedOffenseLineup: number[];
  resolvedDefenseLineup: number[];
  countedOffenseLineup: number[];
  countedDefenseLineup: number[];
  startReason: string;
  endReason: string;
  scoreBefore: { home: number; away: number };
  scoreAfter: { home: number; away: number };
  ptsFor: number;
  ptsAgainst: number;
  events: string[];
  flags: string[];
};

export type ParserSanityFlag = {
  level: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  refId?: string;
};

export type SplitStats = {
  seconds: number;
  pointsFor: number;
  pointsAgainst: number;
  plusMinus: number;
  offPoss: number;
  defPoss: number;
  offRating: number | null;
  defRating: number | null;
  netRating: number | null;
};

export type LivePlayerOnOff = {
  playerId: number;
  playerName: string;
  jersey?: string;
  position?: string;
  teamId: number;
  teamTricode: string;
  teamSide: 'home' | 'away';
  currentOnCourt: boolean;
  on: SplitStats;
  off: SplitStats;
  engineWarnings: string[];
};

export type ReedQ4RegressionRow = {
  lineupNames: string[];
  minutes: string;
  offPoss: number;
  defPoss: number;
  ptsFor: number;
  ptsAgainst: number;
};

export type RegressionStatus = {
  name: string;
  isLocked: boolean;
  status: 'loaded' | 'not-run' | 'pass' | 'fail';
  note: string;
  lockedRows: ReedQ4RegressionRow[];
  lockedAggregate: {
    onMinutes: string;
    onOffPoss: number;
    onDefPoss: number;
    onPtsFor: number;
    onPtsAgainst: number;
    offMinutes: string;
    offOffPoss: number;
    offDefPoss: number;
    offPtsFor: number;
    offPtsAgainst: number;
  };
};

export type ParserDebugPayload = {
  normalizedEvents: NormalizedEvent[];
  clusters: TimestampCluster[];
  subBatches: SubstitutionBatch[];
  rawWindows: RawLineupWindow[];
  resolvedWindows: ResolvedLineupWindow[];
  possessions: CanonicalPossession[];
  sanityFlags: ParserSanityFlag[];
  firstDivergence: string | null;
  regression: RegressionStatus;
};

export type EngineSummary = {
  gameId: string;
  gameStatus: number;
  gameStatusText?: string;
  homeTeamId: number;
  awayTeamId: number;
  homeTeamTricode: string;
  awayTeamTricode: string;
  scoreHome: number;
  scoreAway: number;
  players: LivePlayerOnOff[];
  warnings: string[];
  debug: ParserDebugPayload;
  meta: {
    actionCount: number;
    possessionModel: 'parser-first-control-engine';
    methodologyHook: string;
    computedAt: string;
  };
};

export type CombinedGameResponse = {
  scoreboardGame: ScoreboardGame | null;
  boxscoreGame: BoxscoreGame;
  summary: EngineSummary;
};
