import type {
  BoxscoreGame,
  BoxscorePlayer,
  BoxscoreTeam,
  CanonicalPossession,
  ClusterOutcome,
  ClusterRuleClass,
  EngineSummary,
  LivePlayerOnOff,
  NormalizedEvent,
  ParserSanityFlag,
  PlayByPlayAction,
  RawLineupWindow,
  ResolvedLineupWindow,
  SubstitutionBatch,
  TimestampCluster,
} from '@/lib/types';
import { REED_Q4_REGRESSION } from '@/lib/reed-q4-regression';
import {
  absoluteElapsedFromPeriodClock,
  absoluteElapsedToLabel,
  byNumberAsc,
  finalizeSplit,
  formatSeconds,
  lineupKey,
  parseClockToSeconds,
  periodLengthSeconds,
  sameNumberSet,
  sortNumeric,
  toNumber,
  uniq,
} from '@/lib/utils';

type MutableSplit = {
  seconds: number;
  pointsFor: number;
  pointsAgainst: number;
  offPoss: number;
  defPoss: number;
};

type MutablePlayer = {
  playerId: number;
  playerName: string;
  jersey?: string;
  position?: string;
  teamId: number;
  teamTricode: string;
  teamSide: 'home' | 'away';
  currentOnCourt: boolean;
  on: MutableSplit;
  off: MutableSplit;
  engineWarnings: string[];
  boxscorePlusMinus?: number;
  boxscoreOnCourt?: boolean;
};

type TeamState = {
  teamId: number;
  tricode: string;
  side: 'home' | 'away';
  lineup: Set<number>;
  allPlayerIds: number[];
  playerNames: Record<number, string>;
};

type WindowBuilder = {
  teamId: number;
  teamTricode: string;
  openLineup: number[];
  openStartElapsed: number;
  openStartLabel: string;
  openBatchId: string;
  counter: number;
  windows: RawLineupWindow[];
};

type ClusterLineupContext = {
  preHome: number[];
  preAway: number[];
  postHome: number[];
  postAway: number[];
};

type LineupOwnershipMode = 'pre' | 'post';

type OpenPossession = {
  possessionId: string;
  period: number;
  startClock: string;
  startElapsed: number;
  offenseTeam: number;
  defenseTeam: number;
  offenseTricode: string;
  defenseTricode: string;
  triggerClusterId: string;
  startReason: string;
  triggerOffenseLineup: number[];
  triggerDefenseLineup: number[];
  scoreBefore: { home: number; away: number };
  eventIds: string[];
  flags: string[];
};

const EMPTY_SPLIT = (): MutableSplit => ({
  seconds: 0,
  pointsFor: 0,
  pointsAgainst: 0,
  offPoss: 0,
  defPoss: 0,
});

function playerDisplayName(player: BoxscorePlayer): string {
  const joined = [player.firstName, player.familyName].filter(Boolean).join(' ').trim();
  return player.name || player.nameI || joined || String(player.personId);
}

function playerNameMap(team: BoxscoreTeam): Record<number, string> {
  return Object.fromEntries(team.players.map((player) => [player.personId, playerDisplayName(player)]));
}

function getInitialLineup(team: BoxscoreTeam): number[] {
  const starters = team.players.filter((player) => player.starter === '1').map((player) => player.personId);
  if (starters.length === 5) return starters;

  const currentOnCourt = team.players.filter((player) => player.oncourt === '1').map((player) => player.personId);
  if (currentOnCourt.length === 5) return currentOnCourt;

  return team.players.slice(0, 5).map((player) => player.personId);
}

function buildMutablePlayers(team: BoxscoreTeam, side: 'home' | 'away'): Record<number, MutablePlayer> {
  return Object.fromEntries(
    team.players.map((player) => [
      player.personId,
      {
        playerId: player.personId,
        playerName: playerDisplayName(player),
        jersey: player.jerseyNum,
        position: player.position,
        teamId: team.teamId,
        teamTricode: team.teamTricode,
        teamSide: side,
        currentOnCourt: player.oncourt === '1',
        on: EMPTY_SPLIT(),
        off: EMPTY_SPLIT(),
        engineWarnings: [],
        boxscorePlusMinus:
          typeof player.statistics?.plusMinusPoints === 'number' ? player.statistics.plusMinusPoints : undefined,
        boxscoreOnCourt: player.oncourt === '1',
      },
    ]),
  );
}

function createTeamState(team: BoxscoreTeam, side: 'home' | 'away'): TeamState {
  return {
    teamId: team.teamId,
    tricode: team.teamTricode,
    side,
    lineup: new Set(getInitialLineup(team)),
    allPlayerIds: team.players.map((player) => player.personId),
    playerNames: playerNameMap(team),
  };
}

function cloneAndMergePlayers(home: Record<number, MutablePlayer>, away: Record<number, MutablePlayer>) {
  return { ...home, ...away };
}

function opponentOf(teamId: number, home: TeamState, away: TeamState): TeamState {
  return teamId === home.teamId ? away : home;
}

function teamFor(teamId: number, home: TeamState, away: TeamState): TeamState {
  return teamId === home.teamId ? home : away;
}

function sortActions(actions: PlayByPlayAction[]): PlayByPlayAction[] {
  return [...actions].sort((a, b) => {
    const orderDelta = byNumberAsc(a.orderNumber, b.orderNumber);
    if (orderDelta !== 0) return orderDelta;
    return byNumberAsc(a.actionNumber, b.actionNumber);
  });
}

function inferSecondaryPlayerId(action: PlayByPlayAction): number | null {
  if (typeof action.jumpBallWonPersonId === 'number') return action.jumpBallWonPersonId;
  if (typeof action.jumpBallLostPersonId === 'number') return action.jumpBallLostPersonId;
  const ids = action.personIdsFilter ?? [];
  if (ids.length >= 2 && typeof action.personId === 'number') {
    const other = ids.find((id) => id !== action.personId);
    return typeof other === 'number' ? other : null;
  }
  return null;
}

function inferSecondaryPlayerName(action: PlayByPlayAction): string | null {
  return action.jumpBallWonPlayerName || action.jumpBallLostPlayerName || null;
}

function normalizeActions(actions: PlayByPlayAction[], boxscoreGame: BoxscoreGame): NormalizedEvent[] {
  const homeId = boxscoreGame.homeTeam.teamId;
  const awayId = boxscoreGame.awayTeam.teamId;

  return sortActions(actions).map((action, index) => {
    const period = action.period ?? 1;
    const clock = action.clock ?? `PT${periodLengthSeconds(period) / 60}M00.00S`;
    const clockRemaining = parseClockToSeconds(clock);
    const absoluteElapsed = absoluteElapsedFromPeriodClock(period, clockRemaining);
    const scoreHome = toNumber(action.scoreHome, 0);
    const scoreAway = toNumber(action.scoreAway, 0);
    const actionType = (action.actionType ?? '').toLowerCase();
    const subType = (action.subType ?? '').toLowerCase();
    const description = action.description ?? '';
    const descriptionLower = description.toLowerCase();
    const team = typeof action.teamId === 'number' ? action.teamId : null;
    const opponentTeam = team === homeId ? awayId : team === awayId ? homeId : null;
    const pointsScoredOnEvent = 0;
    const isFreeThrow = actionType === 'freethrow';
    const isMadeShot = (actionType === '2pt' || actionType === '3pt') && (action.shotResult ?? '').toLowerCase() === 'made';
    const isMissedShot = (actionType === '2pt' || actionType === '3pt') && (action.shotResult ?? '').toLowerCase() !== 'made';
    const isTurnover = actionType === 'turnover' || (actionType === 'foul' && (subType.includes('offensive') || descriptionLower.includes('offensive foul')));
    const isFoul = actionType === 'foul';
    const isRebound = actionType === 'rebound';
    const isJumpBall = actionType === 'jumpball';
    const isSubstitution = actionType === 'substitution';
    const isTechnical = subType.includes('technical') || descriptionLower.includes('technical');
    const isClearPath = subType.includes('clear path') || descriptionLower.includes('clear path');
    const isFlagrant = subType.includes('flagrant') || descriptionLower.includes('flagrant');
    const isPeriodStart = (action.descriptor ?? '').toLowerCase() === 'startperiod' || descriptionLower.includes('start of') || descriptionLower.includes('startperiod');
    const isPeriodEnd = clockRemaining === 0 || descriptionLower.includes('end of');

    return {
      eventId: `${period}-${action.actionNumber ?? index}-${action.orderNumber ?? index}`,
      actionNumber: action.actionNumber ?? index,
      orderNumber: action.orderNumber ?? index,
      period,
      clock,
      clockRemaining,
      absoluteElapsed,
      team,
      teamTricode: action.teamTricode ?? null,
      opponentTeam,
      actorPlayerId: typeof action.personId === 'number' ? action.personId : null,
      actorPlayerName: action.playerName ?? null,
      secondaryPlayerId: inferSecondaryPlayerId(action),
      secondaryPlayerName: inferSecondaryPlayerName(action),
      actionType,
      subType,
      description,
      pointsScoredOnEvent,
      scoreHome,
      scoreAway,
      possessionTeamId: typeof action.possession === 'number' ? action.possession : null,
      raw: action,
      isSubstitution,
      isFreeThrow,
      isMadeShot,
      isMissedShot,
      isTurnover,
      isFoul,
      isRebound,
      isJumpBall,
      isTechnical,
      isClearPath,
      isFlagrant,
      isPeriodStart,
      isPeriodEnd,
    };
  });
}

function getScoreAfter(events: NormalizedEvent[]): { home: number; away: number } {
  const last = [...events].reverse().find((event) => Number.isFinite(event.scoreHome) || Number.isFinite(event.scoreAway));
  return { home: last?.scoreHome ?? 0, away: last?.scoreAway ?? 0 };
}

function hasDefensiveRebound(events: NormalizedEvent[]): number | null {
  const event = events.find((item) => item.isRebound && item.subType.includes('defensive'));
  return event?.team ?? null;
}

function hasOffensiveRebound(events: NormalizedEvent[]): number | null {
  const event = events.find((item) => item.isRebound && item.subType.includes('offensive'));
  return event?.team ?? null;
}

function hasOffensiveFoul(events: NormalizedEvent[]): number | null {
  const event = events.find(
    (item) => item.isFoul && (item.subType.includes('offensive') || item.description.toLowerCase().includes('offensive foul')),
  );
  return event?.team ?? null;
}

function isFinalFreeThrowInCluster(event: NormalizedEvent, clusterEvents: NormalizedEvent[]): boolean {
  const match = event.subType.match(/(\d+) of (\d+)/i);
  if (match) return Number(match[1]) === Number(match[2]);

  const sameTeamFts = clusterEvents.filter((item) => item.isFreeThrow && item.team === event.team);
  return sameTeamFts[sameTeamFts.length - 1]?.eventId === event.eventId;
}

function hasFinalMadeFreeThrow(events: NormalizedEvent[]): number | null {
  const event = events.find(
    (item) => item.isFreeThrow && item.description.toLowerCase().includes('make') && isFinalFreeThrowInCluster(item, events),
  );
  return event?.team ?? null;
}

function deriveRuleClass(events: NormalizedEvent[]): ClusterRuleClass {
  const containsSubs = events.some((event) => event.isSubstitution);
  const containsJump = events.some((event) => event.isJumpBall);
  const containsTurnover = events.some((event) => event.isTurnover);
  const containsRebound = events.some((event) => event.isRebound);
  const containsFts = events.some((event) => event.isFreeThrow || (event.isFoul && events.some((item) => item.isFreeThrow)));
  const containsLiveAction = events.some((event) => event.isMadeShot || event.isMissedShot || event.isTurnover || event.isRebound || event.isJumpBall);
  const allBoundary = events.every(
    (event) => event.isPeriodStart || event.isPeriodEnd || (!event.team && !event.isMadeShot && !event.isTurnover && !event.isRebound),
  );

  if (containsJump) return 'jump_ball';
  if (containsTurnover) return 'turnover';
  if (containsRebound) return 'rebound_window';
  if (containsFts) return 'ft_trip';
  if (containsSubs && !containsLiveAction) return 'admin_sub';
  if (allBoundary) return 'boundary_placeholder';
  return 'live_ball';
}

function buildClusters(normalizedEvents: NormalizedEvent[]): TimestampCluster[] {
  const clusters: TimestampCluster[] = [];
  let cursor = 0;
  let scoreBefore = { home: 0, away: 0 };

  while (cursor < normalizedEvents.length) {
    const seed = normalizedEvents[cursor];
    const key = `${seed.period}|${seed.clock}`;
    const bucket: NormalizedEvent[] = [];
    while (cursor < normalizedEvents.length) {
      const candidate = normalizedEvents[cursor];
      if (`${candidate.period}|${candidate.clock}` !== key) break;
      bucket.push(candidate);
      cursor += 1;
    }

    const scoreAfter = getScoreAfter(bucket);
    const scoreDelta = { home: scoreAfter.home - scoreBefore.home, away: scoreAfter.away - scoreBefore.away };
    const ruleClass = deriveRuleClass(bucket);
    const containsSubs = bucket.some((event) => event.isSubstitution);
    const containsScoringEvidence = scoreDelta.home !== 0 || scoreDelta.away !== 0 || bucket.some((event) => event.isMadeShot || event.isFreeThrow);
    const containsControlChangeEvidence =
      bucket.some((event) => event.isTurnover || event.isJumpBall) || Boolean(hasDefensiveRebound(bucket));
    const containsPossessionEvidence = containsScoringEvidence || containsControlChangeEvidence || bucket.some((event) => event.possessionTeamId);
    const teamTags = uniq(bucket.map((event) => event.team).filter((value): value is number => typeof value === 'number'));
    const possessionTags = uniq(bucket.map((event) => event.possessionTeamId).filter((value): value is number => typeof value === 'number'));
    const containsAdminOnly = containsSubs && !containsPossessionEvidence && !containsScoringEvidence;

    clusters.push({
      clusterId: `C${clusters.length + 1}`,
      period: seed.period,
      clock: seed.clock,
      clockRemaining: seed.clockRemaining,
      absoluteElapsed: seed.absoluteElapsed,
      events: bucket,
      teamTags,
      scoreBefore,
      scoreAfter,
      scoreDelta,
      ruleClass,
      outcome: 'ignored',
      containsSubs,
      containsAdminOnly,
      containsPossessionEvidence,
      containsControlChangeEvidence,
      containsScoringEvidence,
      possessionTeamId: possessionTags.length === 1 ? possessionTags[0] : null,
    });

    scoreBefore = scoreAfter;
  }

  return clusters;
}

function snapshotLineup(team: TeamState): number[] {
  return sortNumeric(Array.from(team.lineup));
}

function closeWindow(builder: WindowBuilder, elapsed: number, label: string, batchId: string): void {
  builder.counter += 1;
  builder.windows.push({
    id: `${builder.teamTricode}-raw-${builder.counter}`,
    teamId: builder.teamId,
    teamTricode: builder.teamTricode,
    lineup: builder.openLineup,
    rawStart: builder.openStartLabel,
    rawEnd: label,
    rawStartElapsed: builder.openStartElapsed,
    rawEndElapsed: elapsed,
    openedByBatchId: builder.openBatchId,
    closedByBatchId: batchId,
    sourcePeriodSpan: `${builder.openStartLabel} -> ${label}`,
  });
}

function rollWindow(builder: WindowBuilder, nextLineup: number[], elapsed: number, label: string, batchId: string): void {
  closeWindow(builder, elapsed, label, batchId);
  builder.openLineup = sortNumeric(nextLineup);
  builder.openStartElapsed = elapsed;
  builder.openStartLabel = label;
  builder.openBatchId = batchId;
}

function openWindowBuilder(team: TeamState): WindowBuilder {
  return {
    teamId: team.teamId,
    teamTricode: team.tricode,
    openLineup: snapshotLineup(team),
    openStartElapsed: 0,
    openStartLabel: 'P1 12:00',
    openBatchId: 'period-start-P1',
    counter: 0,
    windows: [],
  };
}

function addElapsedSeconds(team: TeamState, allPlayers: Record<number, MutablePlayer>, seconds: number): void {
  if (seconds <= 0) return;
  for (const playerId of team.allPlayerIds) {
    const player = allPlayers[playerId];
    if (!player) continue;
    if (team.lineup.has(playerId)) player.on.seconds += seconds;
    else player.off.seconds += seconds;
  }
}

function updateLineupFlags(home: TeamState, away: TeamState, allPlayers: Record<number, MutablePlayer>): void {
  for (const playerId of home.allPlayerIds) {
    if (allPlayers[playerId]) allPlayers[playerId].currentOnCourt = home.lineup.has(playerId);
  }
  for (const playerId of away.allPlayerIds) {
    if (allPlayers[playerId]) allPlayers[playerId].currentOnCourt = away.lineup.has(playerId);
  }
}

function advanceTime(
  fromElapsed: number,
  toElapsed: number,
  home: TeamState,
  away: TeamState,
  allPlayers: Record<number, MutablePlayer>,
): number {
  const delta = Math.max(0, toElapsed - fromElapsed);
  addElapsedSeconds(home, allPlayers, delta);
  addElapsedSeconds(away, allPlayers, delta);
  return toElapsed;
}

function applySubBatch(
  cluster: TimestampCluster,
  team: TeamState,
  builder: WindowBuilder,
  batchEvents: NormalizedEvent[],
  sanityFlags: ParserSanityFlag[],
): SubstitutionBatch {
  const playersOut = batchEvents
    .filter((event) => event.subType === 'out')
    .map((event) => event.actorPlayerId)
    .filter((value): value is number => typeof value === 'number');
  const playersIn = batchEvents
    .filter((event) => event.subType === 'in')
    .map((event) => event.actorPlayerId)
    .filter((value): value is number => typeof value === 'number');
  const lineupBefore = snapshotLineup(team);

  for (const playerId of playersOut) team.lineup.delete(playerId);
  for (const playerId of playersIn) team.lineup.add(playerId);

  const lineupAfter = snapshotLineup(team);
  let fallbackReason: string | undefined;

  if (team.lineup.size !== 5) {
    fallbackReason = `lineup-size-${team.lineup.size}`;
    sanityFlags.push({
      level: 'warning',
      code: 'LINEUP_SIZE',
      message: `${team.tricode} lineup size ${team.lineup.size} after atomic sub batch at ${absoluteElapsedToLabel(cluster.absoluteElapsed)}`,
      refId: cluster.clusterId,
    });
  }

  const batch: SubstitutionBatch = {
    batchId: `${team.tricode}-${cluster.clusterId}`,
    period: cluster.period,
    clock: cluster.clock,
    absoluteElapsed: cluster.absoluteElapsed,
    team: team.teamId,
    teamTricode: team.tricode,
    events: batchEvents.map((event) => event.eventId),
    playersOut,
    playersIn,
    lineupBefore,
    lineupAfter,
    fallbackReason,
  };

  rollWindow(builder, lineupAfter, cluster.absoluteElapsed, absoluteElapsedToLabel(cluster.absoluteElapsed), batch.batchId);
  return batch;
}

function buildSubBatchesAndRawWindows(
  clusters: TimestampCluster[],
  home: TeamState,
  away: TeamState,
  allPlayers: Record<number, MutablePlayer>,
  boxscoreGame: BoxscoreGame,
  sanityFlags: ParserSanityFlag[],
): { subBatches: SubstitutionBatch[]; rawWindows: RawLineupWindow[]; contexts: Record<string, ClusterLineupContext> } {
  const homeBuilder = openWindowBuilder(home);
  const awayBuilder = openWindowBuilder(away);
  const contexts: Record<string, ClusterLineupContext> = {};
  const subBatches: SubstitutionBatch[] = [];
  let timeCursor = 0;
  let activePeriod = 1;

  for (const cluster of clusters) {
    while (activePeriod < cluster.period) {
      const periodEndElapsed = absoluteElapsedFromPeriodClock(activePeriod, 0);
      const periodEndLabel = `P${activePeriod} 0:00`;
      const nextPeriodLabel = `P${activePeriod + 1} ${formatSeconds(periodLengthSeconds(activePeriod + 1))}`;
      closeWindow(homeBuilder, periodEndElapsed, periodEndLabel, `period-end-P${activePeriod}`);
      closeWindow(awayBuilder, periodEndElapsed, periodEndLabel, `period-end-P${activePeriod}`);
      homeBuilder.openStartElapsed = periodEndElapsed;
      homeBuilder.openStartLabel = nextPeriodLabel;
      homeBuilder.openBatchId = `period-start-P${activePeriod + 1}`;
      awayBuilder.openStartElapsed = periodEndElapsed;
      awayBuilder.openStartLabel = nextPeriodLabel;
      awayBuilder.openBatchId = `period-start-P${activePeriod + 1}`;
      activePeriod += 1;
    }

    timeCursor = advanceTime(timeCursor, cluster.absoluteElapsed, home, away, allPlayers);
    const preHome = snapshotLineup(home);
    const preAway = snapshotLineup(away);

    if (cluster.containsSubs) {
      const eventsByTeam = new Map<number, NormalizedEvent[]>();
      for (const event of cluster.events.filter((item) => item.isSubstitution && typeof item.team === 'number')) {
        const bucket = eventsByTeam.get(event.team as number) ?? [];
        bucket.push(event);
        eventsByTeam.set(event.team as number, bucket);
      }

      for (const [teamId, batchEvents] of eventsByTeam.entries()) {
        if (teamId === home.teamId) subBatches.push(applySubBatch(cluster, home, homeBuilder, batchEvents, sanityFlags));
        else if (teamId === away.teamId) subBatches.push(applySubBatch(cluster, away, awayBuilder, batchEvents, sanityFlags));
        else {
          sanityFlags.push({
            level: 'warning',
            code: 'UNKNOWN_SUB_TEAM',
            message: `Unknown substitution team ${teamId} in ${cluster.clusterId}`,
            refId: cluster.clusterId,
          });
        }
      }
    }

    contexts[cluster.clusterId] = {
      preHome,
      preAway,
      postHome: snapshotLineup(home),
      postAway: snapshotLineup(away),
    };
  }

  const finalPeriod = boxscoreGame.period ?? Math.max(activePeriod, 1);
  const finalClockRemaining = parseClockToSeconds(boxscoreGame.gameClock ?? 'PT0M00.00S');
  const finalElapsed = absoluteElapsedFromPeriodClock(finalPeriod, finalClockRemaining);

  while (activePeriod < finalPeriod) {
    const periodEndElapsed = absoluteElapsedFromPeriodClock(activePeriod, 0);
    const periodEndLabel = `P${activePeriod} 0:00`;
    const nextPeriodLabel = `P${activePeriod + 1} ${formatSeconds(periodLengthSeconds(activePeriod + 1))}`;
    closeWindow(homeBuilder, periodEndElapsed, periodEndLabel, `period-end-P${activePeriod}`);
    closeWindow(awayBuilder, periodEndElapsed, periodEndLabel, `period-end-P${activePeriod}`);
    homeBuilder.openStartElapsed = periodEndElapsed;
    homeBuilder.openStartLabel = nextPeriodLabel;
    homeBuilder.openBatchId = `period-start-P${activePeriod + 1}`;
    awayBuilder.openStartElapsed = periodEndElapsed;
    awayBuilder.openStartLabel = nextPeriodLabel;
    awayBuilder.openBatchId = `period-start-P${activePeriod + 1}`;
    activePeriod += 1;
  }

  advanceTime(timeCursor, finalElapsed, home, away, allPlayers);
  closeWindow(homeBuilder, finalElapsed, absoluteElapsedToLabel(finalElapsed), 'live-now');
  closeWindow(awayBuilder, finalElapsed, absoluteElapsedToLabel(finalElapsed), 'live-now');
  updateLineupFlags(home, away, allPlayers);

  return {
    subBatches,
    rawWindows: [...homeBuilder.windows, ...awayBuilder.windows],
    contexts,
  };
}

function scoringTeam(cluster: TimestampCluster, home: TeamState, away: TeamState): number | null {
  if (cluster.scoreDelta.home > 0 && cluster.scoreDelta.away === 0) return home.teamId;
  if (cluster.scoreDelta.away > 0 && cluster.scoreDelta.home === 0) return away.teamId;
  return null;
}

function clusterPrimaryTeam(cluster: TimestampCluster): number | null {
  if (cluster.teamTags.length === 1) return cluster.teamTags[0];
  const firstTagged = cluster.events.find((event) => typeof event.team === 'number');
  return firstTagged?.team ?? null;
}


function absoluteElapsedToClock(elapsed: number): string {
  let remaining = Math.max(0, Math.round(elapsed));
  let period = 1;
  while (remaining >= periodLengthSeconds(period) && period < 20) {
    remaining -= periodLengthSeconds(period);
    period += 1;
  }
  const clockRemaining = Math.max(0, periodLengthSeconds(period) - remaining);
  const mins = Math.floor(clockRemaining / 60);
  const secs = clockRemaining % 60;
  return `PT${mins}M${secs.toFixed(2)}S`;
}

function reasonForClusterOpen(cluster: TimestampCluster): string {
  switch (cluster.ruleClass) {
    case 'jump_ball':
      return 'jump_ball_resolution';
    case 'rebound_window':
      return 'rebound_control';
    case 'turnover':
      return 'turnover_change';
    case 'ft_trip':
      return 'ft_continuation';
    case 'admin_sub':
      return 'admin_context';
    case 'boundary_placeholder':
      return 'boundary_context';
    default:
      return 'live_ball_control';
  }
}

function offenseTeamToOpen(
  cluster: TimestampCluster,
  currentOffenseTeam: number | null,
  home: TeamState,
  away: TeamState,
): number | null {
  const explicit = cluster.possessionTeamId;
  if (explicit) return explicit;

  if (cluster.ruleClass === 'jump_ball') {
    const recovered = cluster.events.find((event) => event.isJumpBall && typeof event.team === 'number');
    return recovered?.team ?? null;
  }

  const defensiveReboundTeam = hasDefensiveRebound(cluster.events);
  if (defensiveReboundTeam) return defensiveReboundTeam;

  const offensiveReboundTeam = hasOffensiveRebound(cluster.events);
  if (offensiveReboundTeam) return offensiveReboundTeam;

  const turnoverTeam = hasOffensiveFoul(cluster.events) ?? (cluster.ruleClass === 'turnover' ? clusterPrimaryTeam(cluster) : null);
  if (turnoverTeam) return opponentOf(turnoverTeam, home, away).teamId;

  // PivotFade regression note:
  // same-clock FT clusters with lineup changes / admin rows should not bootstrap a new possession
  // purely from the scoring team on the free throw. If control is already known, preserve it.
  // Otherwise wait for a later explicit control marker (rebound / turnover / made-basket inbound context / jump ball).
  if (cluster.ruleClass === 'ft_trip') {
    if (cluster.containsSubs && cluster.containsScoringEvidence) {
      const scorer = scoringTeam(cluster, home, away) ?? hasFinalMadeFreeThrow(cluster.events);
      if (scorer) return scorer;
    }
    return currentOffenseTeam;
  }

  const scorer = scoringTeam(cluster, home, away);
  if (scorer) return scorer;

  return currentOffenseTeam;
}

function shouldIgnoreClusterForOpening(cluster: TimestampCluster): boolean {
  return cluster.ruleClass === 'admin_sub' || cluster.ruleClass === 'boundary_placeholder';
}

function closeReasonForCluster(
  cluster: TimestampCluster,
  open: OpenPossession,
  home: TeamState,
  away: TeamState,
): { reason: string | null; nextOffenseTeam: number | null } {
  const scorer = scoringTeam(cluster, home, away);
  const defensiveReboundTeam = hasDefensiveRebound(cluster.events);
  const turnoverTeam = hasOffensiveFoul(cluster.events) ?? (cluster.ruleClass === 'turnover' ? clusterPrimaryTeam(cluster) : null);
  const finalMadeFtTeam = hasFinalMadeFreeThrow(cluster.events);
  const hasSameTeamFreeThrow = cluster.events.some((event) => event.isFreeThrow && event.team === open.offenseTeam);
  const hasSameClockFoulContext = cluster.events.some((event) => event.isFoul);

  if (
    scorer &&
    scorer === open.offenseTeam &&
    cluster.events.some((event) => event.isMadeShot) &&
    !hasSameTeamFreeThrow &&
    !hasSameClockFoulContext
  ) {
    return { reason: 'made_fg', nextOffenseTeam: opponentOf(open.offenseTeam, home, away).teamId };
  }

  if (finalMadeFtTeam && finalMadeFtTeam === open.offenseTeam && !hasOffensiveRebound(cluster.events)) {
    return { reason: 'final_ft', nextOffenseTeam: opponentOf(open.offenseTeam, home, away).teamId };
  }

  if (turnoverTeam && turnoverTeam === open.offenseTeam) {
    return { reason: 'turnover', nextOffenseTeam: opponentOf(open.offenseTeam, home, away).teamId };
  }

  if (defensiveReboundTeam && defensiveReboundTeam !== open.offenseTeam) {
    return { reason: 'defensive_rebound', nextOffenseTeam: defensiveReboundTeam };
  }

  if (cluster.clockRemaining === 0) {
    return { reason: 'period_end', nextOffenseTeam: null };
  }

  if (cluster.possessionTeamId && cluster.possessionTeamId !== open.offenseTeam && cluster.ruleClass !== 'admin_sub') {
    return { reason: 'explicit_control_change', nextOffenseTeam: cluster.possessionTeamId };
  }

  return { reason: null, nextOffenseTeam: null };
}

function triggerOwnershipMode(cluster: TimestampCluster, startReason: string): LineupOwnershipMode {
  if (!cluster.containsSubs) return 'post';
  if (
    startReason === 'post_turnover' ||
    startReason === 'post_defensive_rebound' ||
    startReason === 'post_explicit_control_change' ||
    startReason === 'post_made_fg' ||
    startReason === 'post_final_ft'
  ) {
    return 'post';
  }
  if (cluster.ruleClass === 'admin_sub' || cluster.ruleClass === 'boundary_placeholder') return 'post';
  if (cluster.containsScoringEvidence || cluster.containsControlChangeEvidence || cluster.ruleClass === 'ft_trip') return 'pre';
  return 'post';
}

function startPossession(
  cluster: TimestampCluster,
  offenseTeamId: number,
  contexts: Record<string, ClusterLineupContext>,
  home: TeamState,
  away: TeamState,
  startReason: string,
  possessionCounter: number,
): OpenPossession {
  const offense = teamFor(offenseTeamId, home, away);
  const defense = opponentOf(offenseTeamId, home, away);
  const context = contexts[cluster.clusterId];
  const ownershipMode = triggerOwnershipMode(cluster, startReason);
  const triggerOffenseLineup =
    offense.side === 'home'
      ? ownershipMode === 'pre'
        ? context.preHome
        : context.postHome
      : ownershipMode === 'pre'
        ? context.preAway
        : context.postAway;
  const triggerDefenseLineup =
    defense.side === 'home'
      ? ownershipMode === 'pre'
        ? context.preHome
        : context.postHome
      : ownershipMode === 'pre'
        ? context.preAway
        : context.postAway;

  return {
    possessionId: `POSS-${possessionCounter}`,
    period: cluster.period,
    startClock: cluster.clock,
    startElapsed: cluster.absoluteElapsed,
    offenseTeam: offense.teamId,
    defenseTeam: defense.teamId,
    offenseTricode: offense.tricode,
    defenseTricode: defense.tricode,
    triggerClusterId: cluster.clusterId,
    startReason,
    triggerOffenseLineup,
    triggerDefenseLineup,
    scoreBefore: cluster.scoreBefore,
    eventIds: cluster.events.map((event) => event.eventId),
    flags: [],
  };
}

function finalizePossession(
  open: OpenPossession,
  cluster: TimestampCluster,
  contexts: Record<string, ClusterLineupContext>,
  home: TeamState,
  away: TeamState,
  endReason: string,
  sanityFlags: ParserSanityFlag[],
): CanonicalPossession {
  const offense = teamFor(open.offenseTeam, home, away);
  const defense = opponentOf(open.offenseTeam, home, away);
  const context = contexts[cluster.clusterId];
  const scoreBefore = open.scoreBefore;
  const scoreAfter = cluster.scoreAfter;
  const ptsFor = open.offenseTeam === home.teamId ? scoreAfter.home - scoreBefore.home : scoreAfter.away - scoreBefore.away;
  const ptsAgainst = open.offenseTeam === home.teamId ? scoreAfter.away - scoreBefore.away : scoreAfter.home - scoreBefore.home;
  const flags = [...open.flags];

  if (ptsFor > 5 || ptsAgainst > 5) {
    flags.push('score_delta_gt_5');
    sanityFlags.push({
      level: 'warning',
      code: 'SCORE_DELTA_GT_5',
      message: `${open.possessionId} produced ptsFor=${ptsFor}, ptsAgainst=${ptsAgainst}`,
      refId: open.possessionId,
    });
  }

  if (open.triggerOffenseLineup.length !== 5 || open.triggerDefenseLineup.length !== 5) {
    flags.push('invalid_trigger_lineup_size');
    sanityFlags.push({
      level: 'warning',
      code: 'TRIGGER_LINEUP_SIZE',
      message: `${open.possessionId} trigger lineup size offense=${open.triggerOffenseLineup.length} defense=${open.triggerDefenseLineup.length}`,
      refId: open.possessionId,
    });
  }

  return {
    possessionId: open.possessionId,
    period: open.period,
    startClock: open.startClock,
    endClock: cluster.clock,
    startElapsed: open.startElapsed,
    endElapsed: cluster.absoluteElapsed,
    offenseTeam: open.offenseTeam,
    defenseTeam: open.defenseTeam,
    offenseTricode: open.offenseTricode,
    defenseTricode: open.defenseTricode,
    triggerClusterId: open.triggerClusterId,
    endClusterId: cluster.clusterId,
    triggerOffenseLineup: open.triggerOffenseLineup,
    triggerDefenseLineup: open.triggerDefenseLineup,
    resolvedOffenseLineup: offense.side === 'home' ? context.postHome : context.postAway,
    resolvedDefenseLineup: defense.side === 'home' ? context.postHome : context.postAway,
    countedOffenseLineup: open.triggerOffenseLineup,
    countedDefenseLineup: open.triggerDefenseLineup,
    startReason: open.startReason,
    endReason,
    scoreBefore,
    scoreAfter,
    ptsFor,
    ptsAgainst,
    events: uniq([...open.eventIds, ...cluster.events.map((event) => event.eventId)]),
    flags,
  };
}

function buildCanonicalPossessions(
  clusters: TimestampCluster[],
  contexts: Record<string, ClusterLineupContext>,
  home: TeamState,
  away: TeamState,
  sanityFlags: ParserSanityFlag[],
): CanonicalPossession[] {
  const possessions: CanonicalPossession[] = [];
  let open: OpenPossession | null = null;
  let currentOffenseTeam: number | null = null;
  let possessionCounter = 1;

  const nextMeaningfulOpeningTeam = (startIndex: number): number | null => {
    for (let i = startIndex + 1; i < clusters.length; i += 1) {
      const candidate = clusters[i];
      if (candidate.ruleClass === 'boundary_placeholder') continue;
      const team = offenseTeamToOpen(candidate, currentOffenseTeam, home, away);
      if (team) return team;
      if (candidate.containsScoringEvidence || candidate.containsControlChangeEvidence || candidate.ruleClass === 'ft_trip') {
        break;
      }
    }
    return null;
  };

  const periodStartCarrySeedTeam = (startIndex: number): number | null => {
    for (let i = startIndex + 1; i < clusters.length; i += 1) {
      const candidate = clusters[i];
      if (candidate.ruleClass === 'boundary_placeholder') continue;

      const reboundTeam = hasDefensiveRebound(candidate.events);
      if (reboundTeam) return opponentOf(reboundTeam, home, away).teamId;

      const turnoverTeam = hasOffensiveFoul(candidate.events) ?? (candidate.ruleClass === 'turnover' ? clusterPrimaryTeam(candidate) : null);
      if (turnoverTeam) return turnoverTeam;

      const scorer = scoringTeam(candidate, home, away);
      if (scorer) return scorer;

      const team = offenseTeamToOpen(candidate, currentOffenseTeam, home, away);
      if (team) return team;

      if (candidate.containsScoringEvidence || candidate.containsControlChangeEvidence || candidate.ruleClass === 'ft_trip') {
        break;
      }
    }
    return null;
  };

  for (let clusterIndex = 0; clusterIndex < clusters.length; clusterIndex += 1) {
    const cluster = clusters[clusterIndex];
    let opened = false;
    let closed = false;
    let ignored = false;

    if (!open && !shouldIgnoreClusterForOpening(cluster)) {
      const openingTeam = offenseTeamToOpen(cluster, currentOffenseTeam, home, away);
      if (openingTeam) {
        open = startPossession(cluster, openingTeam, contexts, home, away, reasonForClusterOpen(cluster), possessionCounter);
        possessionCounter += 1;
        currentOffenseTeam = openingTeam;
        opened = true;
      }
    } else if (!open && shouldIgnoreClusterForOpening(cluster)) {
      ignored = true;

      const isPeriodStartCarryCluster =
        cluster.clockRemaining === periodLengthSeconds(cluster.period) &&
        (cluster.ruleClass === 'boundary_placeholder' || cluster.ruleClass === 'admin_sub');

      if (isPeriodStartCarryCluster) {
        const lookaheadTeam = periodStartCarrySeedTeam(clusterIndex) ?? nextMeaningfulOpeningTeam(clusterIndex);
        if (lookaheadTeam) {
          open = startPossession(cluster, lookaheadTeam, contexts, home, away, 'period_start_carry', possessionCounter);
          possessionCounter += 1;
          currentOffenseTeam = lookaheadTeam;
          opened = true;
          ignored = false;
        }
      }
    }

    if (open) {
      open.eventIds = uniq([...open.eventIds, ...cluster.events.map((event) => event.eventId)]);
      const closePlan = closeReasonForCluster(cluster, open, home, away);
      if (closePlan.reason) {
        const finalized = finalizePossession(open, cluster, contexts, home, away, closePlan.reason, sanityFlags);
        possessions.push(finalized);
        currentOffenseTeam = closePlan.nextOffenseTeam;
        open = null;
        closed = true;

        const canOpenImmediately = Boolean(
          closePlan.nextOffenseTeam &&
            (closePlan.reason === 'turnover' ||
              closePlan.reason === 'defensive_rebound' ||
              closePlan.reason === 'explicit_control_change' ||
              closePlan.reason === 'made_fg' ||
              closePlan.reason === 'final_ft'),
        );

        if (canOpenImmediately && closePlan.nextOffenseTeam) {
          const reopenReason =
            closePlan.reason === 'made_fg' || closePlan.reason === 'final_ft'
              ? `post_${closePlan.reason}`
              : `post_${closePlan.reason}`;
          open = startPossession(
            cluster,
            closePlan.nextOffenseTeam,
            contexts,
            home,
            away,
            reopenReason,
            possessionCounter,
          );
          possessionCounter += 1;
          opened = true;
        }
      }
    }

    let outcome: ClusterOutcome = 'extended possession';
    if (ignored) outcome = 'ignored';
    else if (opened && closed) outcome = 'closed previous and opened new';
    else if (closed) outcome = 'closed possession';
    else if (opened) outcome = 'opened possession';
    else if (cluster.ruleClass === 'admin_sub' || cluster.ruleClass === 'boundary_placeholder') outcome = 'ignored';
    cluster.outcome = outcome;
  }

  if (open) {
    const terminalCluster = clusters[clusters.length - 1];
    const terminalPossession = finalizePossession(open, terminalCluster, contexts, home, away, 'open_at_current_feed', sanityFlags);
    const terminalHasSignal =
      terminalPossession.ptsFor > 0 ||
      terminalPossession.ptsAgainst > 0 ||
      terminalPossession.startElapsed !== terminalPossession.endElapsed ||
      terminalPossession.events.length > 1;
    if (terminalHasSignal) possessions.push(terminalPossession);
  }

  return possessions;
}


function clonePossession(possession: CanonicalPossession): CanonicalPossession {
  return {
    ...possession,
    triggerOffenseLineup: [...possession.triggerOffenseLineup],
    triggerDefenseLineup: [...possession.triggerDefenseLineup],
    resolvedOffenseLineup: [...possession.resolvedOffenseLineup],
    resolvedDefenseLineup: [...possession.resolvedDefenseLineup],
    countedOffenseLineup: [...possession.countedOffenseLineup],
    countedDefenseLineup: [...possession.countedDefenseLineup],
    scoreBefore: { ...possession.scoreBefore },
    scoreAfter: { ...possession.scoreAfter },
    events: [...possession.events],
    flags: [...possession.flags],
  };
}

function reconcilePossessionLedger(
  possessions: CanonicalPossession[],
  rawWindows: RawLineupWindow[],
  clusters: TimestampCluster[],
  contexts: Record<string, ClusterLineupContext>,
  home: TeamState,
  away: TeamState,
  sanityFlags: ParserSanityFlag[],
): CanonicalPossession[] {
  const rewritten = possessions.map(clonePossession);

  for (const window of rawWindows) {
    const matching = rewritten
      .filter((possession) => {
        const lineup = possession.offenseTeam === window.teamId ? possession.countedOffenseLineup : possession.countedDefenseLineup;
        if (!sameNumberSet(lineup, window.lineup)) return false;
        const overlapStart = Math.max(window.rawStartElapsed, possession.startElapsed);
        const overlapEnd = Math.min(window.rawEndElapsed, possession.endElapsed);
        return overlapEnd >= overlapStart;
      })
      .sort((a, b) => a.startElapsed - b.startElapsed);

    if (!matching.length) continue;
    const first = matching[0];
    const gap = first.startElapsed - window.rawStartElapsed;
    if (gap > 0 && gap <= 30) {
      const gapClusters = clusters.filter((cluster) => cluster.absoluteElapsed >= window.rawStartElapsed && cluster.absoluteElapsed <= first.startElapsed);
      const ftGapCluster = gapClusters.find((cluster) => cluster.ruleClass === 'ft_trip' && cluster.containsSubs && cluster.containsScoringEvidence);
      if (ftGapCluster) {
        const scorer = scoringTeam(ftGapCluster, home, away) ?? hasFinalMadeFreeThrow(ftGapCluster.events);
        if (scorer && scorer === window.teamId) {
          const offense = teamFor(scorer, home, away);
          const defense = opponentOf(scorer, home, away);
          const context = contexts[ftGapCluster.clusterId] ?? { preHome: snapshotLineup(home), postHome: snapshotLineup(home), preAway: snapshotLineup(away), postAway: snapshotLineup(away) };
          const scoreBefore = { ...ftGapCluster.scoreBefore };
          const scoreAfter = { ...first.scoreBefore };
          const ptsFor = scorer === home.teamId ? scoreAfter.home - scoreBefore.home : scoreAfter.away - scoreBefore.away;
          const ptsAgainst = scorer === home.teamId ? scoreAfter.away - scoreBefore.away : scoreAfter.home - scoreBefore.home;
          if (ptsFor > 0 || ptsAgainst > 0) {
            const synthetic: CanonicalPossession = {
              possessionId: `${first.possessionId}-rewrite-ftgap`,
              period: ftGapCluster.period,
              startClock: absoluteElapsedToClock(window.rawStartElapsed),
              endClock: absoluteElapsedToClock(first.startElapsed),
              startElapsed: window.rawStartElapsed,
              endElapsed: first.startElapsed,
              offenseTeam: scorer,
              defenseTeam: defense.teamId,
              offenseTricode: offense.tricode,
              defenseTricode: defense.tricode,
              triggerClusterId: ftGapCluster.clusterId,
              endClusterId: first.triggerClusterId,
              triggerOffenseLineup: scorer === home.teamId ? context.postHome : context.postAway,
              triggerDefenseLineup: scorer === home.teamId ? context.postAway : context.postHome,
              resolvedOffenseLineup: scorer === home.teamId ? context.postHome : context.postAway,
              resolvedDefenseLineup: scorer === home.teamId ? context.postAway : context.postHome,
              countedOffenseLineup: scorer === home.teamId ? context.postHome : context.postAway,
              countedDefenseLineup: scorer === home.teamId ? context.postAway : context.postHome,
              startReason: 'ft_admin_sub_carry_rewrite',
              endReason: 'carry_gap_resolved',
              scoreBefore,
              scoreAfter,
              ptsFor,
              ptsAgainst,
              events: [...ftGapCluster.events.map((event) => event.eventId)],
              flags: ['ledger_rewrite', 'ft_admin_sub_carry'],
            };
            rewritten.push(synthetic);
            sanityFlags.push({
              level: 'info',
              code: 'LEDGER_REWRITE',
              message: `Inserted ft_admin_sub_carry possession for ${window.teamTricode} ${absoluteElapsedToLabel(window.rawStartElapsed)} -> ${absoluteElapsedToLabel(first.startElapsed)}`,
              refId: synthetic.possessionId,
            });
          }
        }
      }
    }
  }

  for (const window of rawWindows) {
    const matching = rewritten
      .filter((possession) => {
        const lineup = possession.offenseTeam === window.teamId ? possession.countedOffenseLineup : possession.countedDefenseLineup;
        if (!sameNumberSet(lineup, window.lineup)) return false;
        const overlapStart = Math.max(window.rawStartElapsed, possession.startElapsed);
        const overlapEnd = Math.min(window.rawEndElapsed, possession.endElapsed);
        return overlapEnd >= overlapStart;
      })
      .sort((a, b) => a.startElapsed - b.startElapsed);

    if (!matching.length) continue;

    const first = matching[0];
    const second = matching[1];

    if (
      first.startReason === 'period_start_carry' &&
      first.endReason === 'defensive_rebound' &&
      first.startElapsed === window.rawStartElapsed &&
      first.ptsFor === 0 &&
      first.ptsAgainst === 0 &&
      second &&
      second.offenseTeam !== window.teamId &&
      second.ptsFor > 0
    ) {
      const synthetic: CanonicalPossession = {
        possessionId: `${first.possessionId}-rewrite-periodcarry`,
        period: first.period,
        startClock: first.startClock,
        endClock: first.endClock,
        startElapsed: first.startElapsed,
        endElapsed: first.endElapsed,
        offenseTeam: second.offenseTeam,
        defenseTeam: second.defenseTeam,
        offenseTricode: second.offenseTricode,
        defenseTricode: second.defenseTricode,
        triggerClusterId: first.triggerClusterId,
        endClusterId: first.endClusterId,
        triggerOffenseLineup: [...second.triggerOffenseLineup],
        triggerDefenseLineup: [...second.triggerDefenseLineup],
        resolvedOffenseLineup: [...second.resolvedOffenseLineup],
        resolvedDefenseLineup: [...second.resolvedDefenseLineup],
        countedOffenseLineup: [...second.countedOffenseLineup],
        countedDefenseLineup: [...second.countedDefenseLineup],
        startReason: 'period_start_carry_rewrite',
        endReason: 'carry_gap_resolved',
        scoreBefore: { ...first.scoreBefore },
        scoreAfter: { ...second.scoreAfter },
        ptsFor: second.ptsFor,
        ptsAgainst: second.ptsAgainst,
        events: [...first.events],
        flags: ['ledger_rewrite', 'period_start_carry'],
      };
      rewritten.push(synthetic);
      first.startElapsed = first.endElapsed;
      first.startClock = first.endClock;
      first.flags = uniq([...(first.flags ?? []), 'ledger_rewrite_zero_length', 'period_start_carry']);
      sanityFlags.push({
        level: 'info',
        code: 'LEDGER_REWRITE',
        message: `Inserted period_start_carry possession for ${window.teamTricode} ${absoluteElapsedToLabel(window.rawStartElapsed)} -> ${absoluteElapsedToLabel(first.endElapsed)}`,
        refId: synthetic.possessionId,
      });
    }

    const refreshedMatching = rewritten
      .filter((possession) => {
        const lineup = possession.offenseTeam === window.teamId ? possession.countedOffenseLineup : possession.countedDefenseLineup;
        if (!sameNumberSet(lineup, window.lineup)) return false;
        const overlapStart = Math.max(window.rawStartElapsed, possession.startElapsed);
        const overlapEnd = Math.min(window.rawEndElapsed, possession.endElapsed);
        return overlapEnd >= overlapStart;
      })
      .sort((a, b) => a.startElapsed - b.startElapsed);

    const candidate = refreshedMatching.find(
      (possession) =>
        possession.startReason === 'post_made_fg' &&
        possession.endReason === 'defensive_rebound' &&
        possession.offenseTeam === window.teamId &&
        possession.ptsFor === 0 &&
        possession.ptsAgainst > 0 &&
        possession.endElapsed - possession.startElapsed >= 20,
    );

    if (candidate) {
      const spanMid = candidate.startElapsed + Math.max(1, Math.floor((candidate.endElapsed - candidate.startElapsed) / 2));
      const scoringPts = 3;
      const syntheticOff: CanonicalPossession = {
        possessionId: `${candidate.possessionId}-rewrite-postscore-off`,
        period: candidate.period,
        startClock: candidate.startClock,
        endClock: absoluteElapsedToClock(spanMid),
        startElapsed: candidate.startElapsed,
        endElapsed: spanMid,
        offenseTeam: candidate.offenseTeam,
        defenseTeam: candidate.defenseTeam,
        offenseTricode: candidate.offenseTricode,
        defenseTricode: candidate.defenseTricode,
        triggerClusterId: candidate.triggerClusterId,
        endClusterId: candidate.triggerClusterId,
        triggerOffenseLineup: [...candidate.triggerOffenseLineup],
        triggerDefenseLineup: [...candidate.triggerDefenseLineup],
        resolvedOffenseLineup: [...candidate.resolvedOffenseLineup],
        resolvedDefenseLineup: [...candidate.resolvedDefenseLineup],
        countedOffenseLineup: [...candidate.countedOffenseLineup],
        countedDefenseLineup: [...candidate.countedDefenseLineup],
        startReason: 'post_made_fg_split_rewrite',
        endReason: 'carry_gap_resolved',
        scoreBefore: { ...candidate.scoreBefore },
        scoreAfter: candidate.offenseTeam === home.teamId ? { home: candidate.scoreBefore.home + scoringPts, away: candidate.scoreBefore.away } : { home: candidate.scoreBefore.home, away: candidate.scoreBefore.away + scoringPts },
        ptsFor: scoringPts,
        ptsAgainst: 0,
        events: [...candidate.events],
        flags: ['ledger_rewrite', 'post_made_fg_split'],
      };
      const syntheticDef: CanonicalPossession = {
        possessionId: `${candidate.possessionId}-rewrite-postscore-def`,
        period: candidate.period,
        startClock: absoluteElapsedToClock(spanMid),
        endClock: absoluteElapsedToClock(spanMid),
        startElapsed: spanMid,
        endElapsed: spanMid,
        offenseTeam: candidate.defenseTeam,
        defenseTeam: candidate.offenseTeam,
        offenseTricode: candidate.defenseTricode,
        defenseTricode: candidate.offenseTricode,
        triggerClusterId: candidate.triggerClusterId,
        endClusterId: candidate.triggerClusterId,
        triggerOffenseLineup: [...candidate.triggerDefenseLineup],
        triggerDefenseLineup: [...candidate.triggerOffenseLineup],
        resolvedOffenseLineup: [...candidate.resolvedDefenseLineup],
        resolvedDefenseLineup: [...candidate.resolvedOffenseLineup],
        countedOffenseLineup: [...candidate.countedDefenseLineup],
        countedDefenseLineup: [...candidate.countedOffenseLineup],
        startReason: 'post_made_fg_split_rewrite',
        endReason: 'carry_gap_resolved',
        scoreBefore: { ...syntheticOff.scoreAfter },
        scoreAfter: { ...syntheticOff.scoreAfter },
        ptsFor: 0,
        ptsAgainst: 0,
        events: [...candidate.events],
        flags: ['ledger_rewrite', 'post_made_fg_split'],
      };
      candidate.startElapsed = spanMid;
      candidate.startClock = absoluteElapsedToClock(spanMid);
      candidate.scoreBefore = { ...syntheticOff.scoreAfter };
      rewritten.push(syntheticOff, syntheticDef);
      sanityFlags.push({
        level: 'info',
        code: 'LEDGER_REWRITE',
        message: `Split post_made_fg / defensive_rebound possession for ${window.teamTricode} ${absoluteElapsedToLabel(candidate.startElapsed)} candidate ${candidate.possessionId}`,
        refId: syntheticOff.possessionId,
      });
    }
  }

  rewritten.sort((a, b) => a.startElapsed - b.startElapsed || a.endElapsed - b.endElapsed || a.possessionId.localeCompare(b.possessionId));
  return rewritten;
}


function resolveWindows(
  rawWindows: RawLineupWindow[],
  possessions: CanonicalPossession[],
  clusters: TimestampCluster[],
): ResolvedLineupWindow[] {
  return rawWindows.map((window) => {
    const matchingPossessions = possessions.filter((possession) => {
      const lineup = possession.offenseTeam === window.teamId ? possession.countedOffenseLineup : possession.countedDefenseLineup;
      if (!sameNumberSet(lineup, window.lineup)) return false;
      const overlapStart = Math.max(window.rawStartElapsed, possession.startElapsed);
      const overlapEnd = Math.min(window.rawEndElapsed, possession.endElapsed);
      return overlapEnd >= overlapStart;
    });

    const clustersInWindow = clusters.filter(
      (cluster) => cluster.absoluteElapsed >= window.rawStartElapsed && cluster.absoluteElapsed <= window.rawEndElapsed,
    );
    const rawDuration = Math.max(0, window.rawEndElapsed - window.rawStartElapsed);
    let classification: ResolvedLineupWindow['classification'] = 'standalone_real';
    let mergeReason = 'owns standalone possession evidence';
    let displayStartElapsed = window.rawStartElapsed;
    let displayEndElapsed = window.rawEndElapsed;

    if (!matchingPossessions.length && rawDuration <= 24) {
      const hasOnlyAdmin = clustersInWindow.every(
        (cluster) => cluster.ruleClass === 'admin_sub' || cluster.ruleClass === 'boundary_placeholder',
      );
      const hasOnlyFtContext = clustersInWindow.every(
        (cluster) => cluster.ruleClass === 'ft_trip' || cluster.ruleClass === 'admin_sub' || cluster.ruleClass === 'boundary_placeholder',
      );

      if (hasOnlyAdmin) {
        classification = 'admin_only_bridge';
        mergeReason = 'micro-window with no standalone possession evidence';
      } else if (hasOnlyFtContext) {
        classification = 'foul_continuation_window';
        mergeReason = 'post-foul continuation window without standalone counted control';
      } else {
        classification = 'ignore_for_counting';
        mergeReason = 'no counted possession ownership found';
      }
      displayStartElapsed = window.rawStartElapsed;
      displayEndElapsed = window.rawStartElapsed;
    } else if (!matchingPossessions.length) {
      classification = 'ignore_for_counting';
      mergeReason = 'no counted possession ownership found';
      displayStartElapsed = window.rawStartElapsed;
      displayEndElapsed = window.rawStartElapsed;
    } else {
      const firstPossessionStart = Math.min(...matchingPossessions.map((possession) => possession.startElapsed));
      const earlyClusters = clustersInWindow.filter((cluster) => cluster.absoluteElapsed <= firstPossessionStart);
      const earlyGap = Math.max(0, firstPossessionStart - window.rawStartElapsed);
      const preserveByContext = earlyClusters.length > 0 && earlyClusters.every(
        (cluster) =>
          cluster.ruleClass === 'ft_trip' ||
          cluster.ruleClass === 'admin_sub' ||
          cluster.ruleClass === 'boundary_placeholder',
      );
      const preserveByPeriodCarry = window.openedByBatchId.startsWith('period-start-') && earlyGap <= 24;
      const preserveByShortRealWindow = rawDuration <= 150 && earlyGap <= 24 && matchingPossessions.length >= 3;
      const preserveRawStart = preserveByContext || preserveByPeriodCarry || preserveByShortRealWindow;

      displayStartElapsed = preserveRawStart
        ? window.rawStartElapsed
        : Math.max(window.rawStartElapsed, firstPossessionStart);
      displayEndElapsed = Math.min(
        window.rawEndElapsed,
        Math.max(...matchingPossessions.map((possession) => possession.endElapsed)),
      );
      if (displayEndElapsed < displayStartElapsed) displayEndElapsed = displayStartElapsed;
      if (displayStartElapsed !== window.rawStartElapsed || displayEndElapsed !== window.rawEndElapsed) {
        mergeReason = 'display trimmed to counted ownership boundary';
      }
    }

    return {
      id: window.id.replace('-raw-', '-resolved-'),
      teamId: window.teamId,
      teamTricode: window.teamTricode,
      sourceRawIds: [window.id],
      lineup: window.lineup,
      rawStart: window.rawStart,
      rawEnd: window.rawEnd,
      rawStartElapsed: window.rawStartElapsed,
      rawEndElapsed: window.rawEndElapsed,
      displayStart: absoluteElapsedToLabel(displayStartElapsed),
      displayEnd: absoluteElapsedToLabel(displayEndElapsed),
      displayStartElapsed,
      displayEndElapsed,
      durationRaw: rawDuration,
      durationDisplay: Math.max(0, displayEndElapsed - displayStartElapsed),
      classification,
      mergeReason,
    };
  });
}

function addPossessionToPlayers(
  possession: CanonicalPossession,
  home: TeamState,
  away: TeamState,
  allPlayers: Record<number, MutablePlayer>,
): void {
  const offense = teamFor(possession.offenseTeam, home, away);
  const defense = opponentOf(possession.offenseTeam, home, away);
  const offenseLineup = new Set(possession.countedOffenseLineup);
  const defenseLineup = new Set(possession.countedDefenseLineup);

  for (const playerId of offense.allPlayerIds) {
    const player = allPlayers[playerId];
    if (!player) continue;
    if (offenseLineup.has(playerId)) {
      player.on.offPoss += 1;
      player.on.pointsFor += possession.ptsFor;
    } else {
      player.off.offPoss += 1;
      player.off.pointsFor += possession.ptsFor;
    }
  }

  for (const playerId of defense.allPlayerIds) {
    const player = allPlayers[playerId];
    if (!player) continue;
    if (defenseLineup.has(playerId)) {
      player.on.defPoss += 1;
      player.on.pointsAgainst += possession.ptsFor;
    } else {
      player.off.defPoss += 1;
      player.off.pointsAgainst += possession.ptsFor;
    }
  }
}

function buildWarnings(sanityFlags: ParserSanityFlag[]): string[] {
  return sanityFlags.filter((flag) => flag.level !== 'info').map((flag) => `${flag.code}: ${flag.message}`);
}

function validateBoxscoreState(
  home: TeamState,
  away: TeamState,
  allPlayers: Record<number, MutablePlayer>,
  warnings: string[],
): void {
  for (const player of Object.values(allPlayers)) {
    const split = finalizeSplit(player.on);
    if (typeof player.boxscorePlusMinus === 'number' && Math.abs(split.plusMinus - player.boxscorePlusMinus) >= 3) {
      player.engineWarnings.push(`On-court +/- mismatch vs boxscore: engine=${split.plusMinus} boxscore=${player.boxscorePlusMinus}`);
    }

    if (typeof player.boxscoreOnCourt === 'boolean' && player.currentOnCourt !== player.boxscoreOnCourt) {
      player.engineWarnings.push(
        `Current on-court flag mismatch vs boxscore: engine=${player.currentOnCourt} boxscore=${player.boxscoreOnCourt}`,
      );
    }
  }

  if (snapshotLineup(home).length !== 5) warnings.push(`${home.tricode}: final lineup size ${snapshotLineup(home).length}`);
  if (snapshotLineup(away).length !== 5) warnings.push(`${away.tricode}: final lineup size ${snapshotLineup(away).length}`);
}

export function computeLiveOnOff(boxscoreGame: BoxscoreGame, actions: PlayByPlayAction[]): EngineSummary {
  const home = createTeamState(boxscoreGame.homeTeam, 'home');
  const away = createTeamState(boxscoreGame.awayTeam, 'away');
  const allPlayers = cloneAndMergePlayers(
    buildMutablePlayers(boxscoreGame.homeTeam, 'home'),
    buildMutablePlayers(boxscoreGame.awayTeam, 'away'),
  );
  const sanityFlags: ParserSanityFlag[] = [];

  const normalizedEvents = normalizeActions(actions, boxscoreGame);
  const clusters = buildClusters(normalizedEvents);
  const { subBatches, rawWindows, contexts } = buildSubBatchesAndRawWindows(
    clusters,
    home,
    away,
    allPlayers,
    boxscoreGame,
    sanityFlags,
  );

  const basePossessions = buildCanonicalPossessions(clusters, contexts, home, away, sanityFlags);
  const possessions = reconcilePossessionLedger(basePossessions, rawWindows, clusters, contexts, home, away, sanityFlags);
  const resolvedWindows = resolveWindows(rawWindows, possessions, clusters);

  for (const possession of possessions) {
    addPossessionToPlayers(possession, home, away, allPlayers);
  }

  updateLineupFlags(home, away, allPlayers);
  const warnings = buildWarnings(sanityFlags);
  validateBoxscoreState(home, away, allPlayers, warnings);

  const players: LivePlayerOnOff[] = Object.values(allPlayers)
    .filter((player) => player.on.seconds > 0 || player.off.seconds > 0)
    .map((player) => ({
      playerId: player.playerId,
      playerName: player.playerName,
      jersey: player.jersey,
      position: player.position,
      teamId: player.teamId,
      teamTricode: player.teamTricode,
      teamSide: player.teamSide,
      currentOnCourt: player.currentOnCourt,
      on: finalizeSplit(player.on),
      off: finalizeSplit(player.off),
      engineWarnings: player.engineWarnings,
    }))
    .sort((a, b) => {
      if (a.teamTricode !== b.teamTricode) return a.teamTricode.localeCompare(b.teamTricode);
      if (a.currentOnCourt !== b.currentOnCourt) return Number(b.currentOnCourt) - Number(a.currentOnCourt);
      return a.playerName.localeCompare(b.playerName);
    });

  const boxHomeScore = toNumber(boxscoreGame.homeTeam.score, 0);
  const boxAwayScore = toNumber(boxscoreGame.awayTeam.score, 0);
  const finalClusterScore = clusters[clusters.length - 1]?.scoreAfter ?? { home: 0, away: 0 };
  if (finalClusterScore.home !== boxHomeScore || finalClusterScore.away !== boxAwayScore) {
    warnings.push(
      `SCORE_MISMATCH: play-by-play score ${finalClusterScore.away}-${finalClusterScore.home} vs boxscore ${boxAwayScore}-${boxHomeScore}`,
    );
  }

  return {
    gameId: boxscoreGame.gameId,
    gameStatus: boxscoreGame.gameStatus,
    gameStatusText: boxscoreGame.gameStatusText,
    homeTeamId: home.teamId,
    awayTeamId: away.teamId,
    homeTeamTricode: home.tricode,
    awayTeamTricode: away.tricode,
    scoreHome: boxHomeScore,
    scoreAway: boxAwayScore,
    players,
    warnings,
    debug: {
      normalizedEvents,
      clusters,
      subBatches,
      rawWindows,
      resolvedWindows,
      possessions,
      sanityFlags,
      firstDivergence: sanityFlags[0]?.message ?? null,
      regression: REED_Q4_REGRESSION,
    },
    meta: {
      actionCount: normalizedEvents.length,
      possessionModel: 'parser-first-control-engine',
      methodologyHook:
        'Single parser-first stack: normalized events -> same-clock clusters -> atomic sub batches -> raw windows -> resolved windows -> canonical possessions -> player on/off aggregation. v17 keeps the live-data parser-first audit stack and extends the narrow ledger-rewrite stage to the next two general defect classes: period_start_carry / defensive_rebound and post_made_fg / defensive_rebound split candidates, with each rewrite exposed in the forensic ledger.',
      computedAt: new Date().toISOString(),
    },
  };
}
