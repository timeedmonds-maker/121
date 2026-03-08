'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import type {
  CombinedGameResponse,
  LivePlayerOnOff,
  ParserSanityFlag,
  RawLineupWindow,
  ResolvedLineupWindow,
  ScoreboardGame,
  ScoreboardResponse,
  SubstitutionBatch,
  TimestampCluster,
} from '@/lib/types';
import { absoluteElapsedFromPeriodClock, formatSeconds } from '@/lib/utils';
import { ORL_MIN_ANTHONY_STRETCHES, type AnchoredStretch } from '@/lib/forensic-regression';

type AsyncState<T> = {
  loading: boolean;
  error: string | null;
  data: T | null;
};

type DebugTab = 'players' | 'possessions' | 'clusters' | 'windows' | 'subs' | 'regression' | 'forensics';

function initialState<T>(): AsyncState<T> {
  return { loading: true, error: null, data: null };
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' ? value : typeof value === 'string' ? Number(value) || fallback : fallback;
}

function score(game: ScoreboardGame, side: 'homeTeam' | 'awayTeam'): number {
  return asNumber(game[side].score, 0);
}

function gameLabel(game: ScoreboardGame): string {
  return `${game.awayTeam.teamTricode} @ ${game.homeTeam.teamTricode}`;
}

function statusLabel(game: ScoreboardGame): string {
  const period = game.period ? `P${game.period}` : '';
  const clock = game.gameClock ? game.gameClock.replace(/^PT/, '').replace('M', ':').replace(/\.\d+S$/, '').replace('S', '') : '';
  if (game.gameStatus === 2) return [game.gameStatusText, period, clock].filter(Boolean).join(' · ');
  return game.gameStatusText ?? 'Status unavailable';
}

function decimal(value: number | null): string {
  return value === null ? '—' : value.toFixed(1);
}

function sortGames(games: ScoreboardGame[]): ScoreboardGame[] {
  return [...games].sort((a, b) => {
    const liveDelta = Number(b.gameStatus === 2) - Number(a.gameStatus === 2);
    if (liveDelta !== 0) return liveDelta;
    return a.gameId.localeCompare(b.gameId);
  });
}

function chooseDefaultGame(games: ScoreboardGame[]): string | null {
  const sorted = sortGames(games);
  return sorted[0]?.gameId ?? null;
}

export default function HomePage() {
  const [scoreboardState, setScoreboardState] = useState<AsyncState<ScoreboardResponse>>(initialState());
  const [gameState, setGameState] = useState<AsyncState<CombinedGameResponse>>({ loading: false, error: null, data: null });
  const [selectedGameId, setSelectedGameId] = useState<string>('');
  const [manualGameId, setManualGameId] = useState<string>('');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [tab, setTab] = useState<DebugTab>('players');
  const BUILD_TAG = 'forensic-v17-live-data';

  const loadScoreboard = useCallback(async () => {
    setScoreboardState((prev: AsyncState<ScoreboardResponse>) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await fetch('/api/scoreboard', { cache: 'no-store' });
      const json = (await response.json()) as ScoreboardResponse & { error?: string };
      if (!response.ok) throw new Error(json.error ?? 'Failed to load scoreboard');
      setScoreboardState({ loading: false, error: null, data: json });
      setLastUpdated(new Date().toLocaleTimeString());
      setSelectedGameId((current: string) => current || chooseDefaultGame(json.scoreboard.games) || '');
    } catch (error) {
      setScoreboardState({ loading: false, error: error instanceof Error ? error.message : 'Unknown scoreboard error', data: null });
    }
  }, []);

  const loadGame = useCallback(async (gameId: string) => {
    if (!gameId) return;
    setGameState((prev: AsyncState<CombinedGameResponse>) => ({ ...prev, loading: true, error: null }));
    try {
      const response = await fetch(`/api/game/${gameId}`, { cache: 'no-store' });
      const json = (await response.json()) as CombinedGameResponse & { error?: string };
      if (!response.ok) throw new Error(json.error ?? `Failed to load game ${gameId}`);
      setGameState({ loading: false, error: null, data: json });
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (error) {
      setGameState({ loading: false, error: error instanceof Error ? error.message : 'Unknown game error', data: null });
    }
  }, []);

  useEffect(() => {
    loadScoreboard();
    const scoreboardTimer = window.setInterval(loadScoreboard, 10000);
    return () => window.clearInterval(scoreboardTimer);
  }, [loadScoreboard]);

  useEffect(() => {
    if (!selectedGameId) return;
    loadGame(selectedGameId);
    const gameTimer = window.setInterval(() => loadGame(selectedGameId), 5000);
    return () => window.clearInterval(gameTimer);
  }, [loadGame, selectedGameId]);

  const games = useMemo(() => sortGames(scoreboardState.data?.scoreboard.games ?? []), [scoreboardState.data]);
  const selectedGame = useMemo(
    () => games.find((game: ScoreboardGame) => game.gameId === selectedGameId) ?? gameState.data?.scoreboardGame ?? null,
    [games, selectedGameId, gameState.data],
  );
  const selectedBoxscore = gameState.data?.boxscoreGame ?? null;
  const displayAwayTricode = selectedGame?.awayTeam.teamTricode ?? selectedBoxscore?.awayTeam.teamTricode ?? '—';
  const displayHomeTricode = selectedGame?.homeTeam.teamTricode ?? selectedBoxscore?.homeTeam.teamTricode ?? '—';
  const displayAwayScore = selectedGame ? score(selectedGame, 'awayTeam') : asNumber(selectedBoxscore?.awayTeam.score, 0);
  const displayHomeScore = selectedGame ? score(selectedGame, 'homeTeam') : asNumber(selectedBoxscore?.homeTeam.score, 0);
  const displayStatus = selectedGame?.gameStatusText ?? selectedBoxscore?.gameStatusText ?? 'Status unavailable';
  const displayStatusDetail = selectedGame
    ? statusLabel(selectedGame)
    : selectedBoxscore
      ? [selectedBoxscore.gameStatusText, selectedBoxscore.period ? `P${selectedBoxscore.period}` : '', selectedBoxscore.gameClock]
          .filter(Boolean)
          .join(' · ')
      : '';

  const summary = gameState.data?.summary ?? null;
  const players = summary?.players ?? [];
  const warnings = summary?.warnings ?? [];
  const clusters = summary?.debug.clusters ?? [];
  const possessions = summary?.debug.possessions ?? [];
  const resolvedWindows = summary?.debug.resolvedWindows ?? [];
  const subBatches = summary?.debug.subBatches ?? [];
  const sanityFlags = summary?.debug.sanityFlags ?? [];
  const regression = summary?.debug.regression ?? null;

  const nameMap = useMemo(() => Object.fromEntries(players.map((player) => [player.playerId, player.playerName])), [players]);
  const forensicStretches = useMemo(() => ORL_MIN_ANTHONY_STRETCHES.filter((stretch) => stretch.gameId === selectedGameId), [selectedGameId]);

  useEffect(() => {
    if (selectedGameId === '0022500915' && forensicStretches.length && tab === 'players') {
      setTab('forensics');
    }
  }, [selectedGameId, forensicStretches.length, tab]);

  return (
    <main className="page-shell">
      <section className="hero-card">
        <div>
          <p className="eyebrow">Private dashboard</p>
          <h1>NBA live on/off</h1>
          <p className="subcopy">
            Parser-first live dashboard using the NBA live play-by-play and boxscore feeds. This build uses live NBA data only and now exposes a forensic reconciliation surface for anchored PivotFade stretches alongside the normal audit stack: same-clock clusters, atomic sub batches, lineup windows, canonical possessions, and player on/off outputs.
          </p>
        </div>
        <div className="hero-meta">
          <span className="badge">Poll: 5s game / 10s scoreboard</span>
          <span className="badge">Engine: parser-first-control-engine</span>
          <span className="badge">Build: {BUILD_TAG}</span>
          <span className="badge">Data: live NBA feeds only</span>
          <span className="badge muted">Last updated {lastUpdated || '—'}</span>
        </div>
      </section>

      <section className="controls-grid">
        <div className="panel">
          <div className="panel-header">
            <h2>Games today</h2>
            <button className="button secondary" onClick={() => loadScoreboard()}>
              Refresh
            </button>
          </div>

          {scoreboardState.error ? <p className="error-text">{scoreboardState.error}</p> : null}

          <div className="game-list">
            {games.map((game: ScoreboardGame) => (
              <button
                key={game.gameId}
                className={`game-row ${selectedGameId === game.gameId ? 'active' : ''}`}
                onClick={() => {
                  setSelectedGameId(game.gameId);
                  setManualGameId(game.gameId);
                }}
              >
                <div>
                  <strong>{gameLabel(game)}</strong>
                  <div className="row-subtle">{statusLabel(game)}</div>
                </div>
                <div className="score-line">
                  <span>{score(game, 'awayTeam')}</span>
                  <span>-</span>
                  <span>{score(game, 'homeTeam')}</span>
                </div>
              </button>
            ))}
            {!games.length && !scoreboardState.loading ? <p className="row-subtle">No games returned for today.</p> : null}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Manual game ID</h2>
          </div>
          <div className="manual-row">
            <input
              className="input"
              placeholder="e.g. 0022500156"
              value={manualGameId}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setManualGameId(event.target.value)}
            />
            <button
              className="button"
              onClick={() => {
                const value = manualGameId.trim();
                if (!value) return;
                setSelectedGameId(value);
              }}
            >
              Load
            </button>
          </div>
          <p className="row-subtle">
            Use this for any live or completed game if it is not the default scoreboard selection.
          </p>
        </div>
      </section>

      <section className="panel scoreboard-panel">
        <div className="panel-header">
          <h2>Selected game</h2>
          {selectedGameId ? (
            <button className="button secondary" onClick={() => loadGame(selectedGameId)}>
              Refresh game
            </button>
          ) : null}
        </div>

        {selectedGame || selectedBoxscore ? (
          <div className="selected-game-grid">
            <div className="team-card">
              <span className="team-tag">Away</span>
              <strong>{displayAwayTricode}</strong>
              <div className="big-score">{displayAwayScore}</div>
            </div>
            <div className="center-status">
              <div className="status-title">{displayStatus}</div>
              <div className="row-subtle">{displayStatusDetail}</div>
              <div className="row-subtle">Game ID: {selectedGameId || selectedGame?.gameId || selectedBoxscore?.gameId}</div>
            </div>
            <div className="team-card">
              <span className="team-tag">Home</span>
              <strong>{displayHomeTricode}</strong>
              <div className="big-score">{displayHomeScore}</div>
            </div>
          </div>
        ) : (
          <p className="row-subtle">Choose a game to begin.</p>
        )}

        {gameState.error ? <p className="error-text">{gameState.error}</p> : null}

        {summary ? (
          <div className="meta-grid">
            <MetaBox label="Actions processed" value={summary.meta.actionCount} />
            <MetaBox label="Clusters" value={clusters.length} />
            <MetaBox label="Canonical possessions" value={possessions.length} />
            <MetaBox label="Resolved windows" value={resolvedWindows.length} />
            <MetaBox label="Sub batches" value={subBatches.length} />
            <MetaBox label="First divergence" value={summary.debug.firstDivergence ?? 'None currently flagged'} wide />
          </div>
        ) : null}
      </section>


      {selectedGameId === '0022500915' ? (
        <section className="panel warning-panel" style={{ borderColor: '#4f46e5' }}>
          <div className="panel-header">
            <h2>Forensic regression surface</h2>
          </div>
          <p className="row-subtle" style={{ marginBottom: 12 }}>
            Live-data forensic build for the ORL-MIN Anthony Edwards regression game. Open the <strong>Forensics</strong> tab to compare anchored PivotFade stretches against the computed possession ledger and resolved windows.
          </p>
          <div className="mini-grid">
            <MetaBox label="Build" value={BUILD_TAG} />
            <MetaBox label="Anchored stretches" value={forensicStretches.length} />
            <MetaBox label="Game" value={selectedGameId} />
          </div>
        </section>
      ) : null}

      {warnings.length ? (
        <section className="panel warning-panel">
          <div className="panel-header">
            <h2>Engine warnings</h2>
          </div>
          <ul className="warning-list">
            {warnings.map((warning: string) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel table-panel">
        <div className="panel-header panel-header-stack">
          <div>
            <h2>Engine output</h2>
            <div className="row-subtle">Same live-data parser stack for dashboard, audit layers, and forensic reconciliation.</div>
          </div>
          <div className="tab-row">
            {(['players', 'possessions', 'clusters', 'windows', 'subs', 'regression', 'forensics'] as DebugTab[]).map((value) => (
              <button key={value} className={`tab-button ${tab === value ? 'active' : ''}`} onClick={() => setTab(value)}>
                {tabLabel(value)}
              </button>
            ))}
          </div>
        </div>

        {tab === 'players' ? <PlayersTable players={players} /> : null}
        {tab === 'possessions' ? <PossessionsTable possessions={possessions} nameMap={nameMap} /> : null}
        {tab === 'clusters' ? <ClustersTable clusters={clusters} sanityFlags={sanityFlags} /> : null}
        {tab === 'windows' ? <WindowsTable rawWindows={summary?.debug.rawWindows ?? []} resolvedWindows={resolvedWindows} nameMap={nameMap} /> : null}
        {tab === 'subs' ? <SubBatchTable subBatches={subBatches} nameMap={nameMap} /> : null}
        {tab === 'regression' && regression ? <RegressionPanel regression={regression} /> : null}
        {tab === 'forensics' ? <ForensicsPanel selectedGameId={selectedGameId} players={players} possessions={possessions} clusters={clusters} resolvedWindows={resolvedWindows} stretches={forensicStretches} /> : null}
      </section>
    </main>
  );
}

function tabLabel(tab: DebugTab): string {
  switch (tab) {
    case 'players':
      return 'Players';
    case 'possessions':
      return 'Possessions';
    case 'clusters':
      return 'Clusters';
    case 'windows':
      return 'Windows';
    case 'subs':
      return 'Sub batches';
    case 'regression':
      return 'Regression';
    case 'forensics':
      return 'Forensics ★';
  }
}



function MetaBox({ label, value, wide = false }: { label: string; value: string | number; wide?: boolean }) {
  return (
    <div className={`meta-box ${wide ? 'meta-span-2' : ''}`}>
      <span className="meta-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PlayersTable({ players }: { players: LivePlayerOnOff[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>On</th>
            <th>Team</th>
            <th>Player</th>
            <th>On Min</th>
            <th>On PF</th>
            <th>On PA</th>
            <th>On +/-</th>
            <th>On OffPoss</th>
            <th>On DefPoss</th>
            <th>On ORtg</th>
            <th>On DRtg</th>
            <th>On Net</th>
            <th>Off Min</th>
            <th>Off PF</th>
            <th>Off PA</th>
            <th>Off +/-</th>
            <th>Off OffPoss</th>
            <th>Off DefPoss</th>
            <th>Off ORtg</th>
            <th>Off DRtg</th>
            <th>Off Net</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player: LivePlayerOnOff) => (
            <PlayerRow key={player.playerId} player={player} />
          ))}
          {!players.length ? (
            <tr>
              <td colSpan={21} className="empty-cell">
                No player rows yet.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function PlayerRow({ player }: { player: LivePlayerOnOff }) {
  return (
    <>
      <tr className={player.currentOnCourt ? 'is-live' : ''}>
        <td>{player.currentOnCourt ? '●' : ''}</td>
        <td>{player.teamTricode}</td>
        <td>
          <div className="player-cell">
            <strong>{player.playerName}</strong>
            <span className="row-subtle">
              {player.jersey ? `#${player.jersey}` : ''} {player.position ?? ''}
            </span>
          </div>
        </td>
        <td>{formatSeconds(player.on.seconds)}</td>
        <td>{player.on.pointsFor}</td>
        <td>{player.on.pointsAgainst}</td>
        <td>{player.on.plusMinus}</td>
        <td>{player.on.offPoss}</td>
        <td>{player.on.defPoss}</td>
        <td>{decimal(player.on.offRating)}</td>
        <td>{decimal(player.on.defRating)}</td>
        <td>{decimal(player.on.netRating)}</td>
        <td>{formatSeconds(player.off.seconds)}</td>
        <td>{player.off.pointsFor}</td>
        <td>{player.off.pointsAgainst}</td>
        <td>{player.off.plusMinus}</td>
        <td>{player.off.offPoss}</td>
        <td>{player.off.defPoss}</td>
        <td>{decimal(player.off.offRating)}</td>
        <td>{decimal(player.off.defRating)}</td>
        <td>{decimal(player.off.netRating)}</td>
      </tr>
      {player.engineWarnings.length ? (
        <tr className="warning-row">
          <td colSpan={21}>{player.engineWarnings.join(' | ')}</td>
        </tr>
      ) : null}
    </>
  );
}

function PossessionsTable({ possessions, nameMap }: { possessions: CombinedGameResponse['summary']['debug']['possessions']; nameMap: Record<number, string> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Period</th>
            <th>Span</th>
            <th>Offense</th>
            <th>Defense</th>
            <th>Trigger lineup</th>
            <th>Counted lineup</th>
            <th>Start</th>
            <th>End</th>
            <th>Pts For</th>
            <th>Pts Against</th>
            <th>Flags</th>
          </tr>
        </thead>
        <tbody>
          {possessions.slice(0, 120).map((possession) => (
            <tr key={possession.possessionId}>
              <td>{possession.possessionId}</td>
              <td>{possession.period}</td>
              <td>
                {possession.startClock} → {possession.endClock}
              </td>
              <td>{possession.offenseTricode}</td>
              <td>{possession.defenseTricode}</td>
              <td>{lineupNames(possession.triggerOffenseLineup, nameMap)}</td>
              <td>{lineupNames(possession.countedOffenseLineup, nameMap)}</td>
              <td>{possession.startReason}</td>
              <td>{possession.endReason}</td>
              <td>{possession.ptsFor}</td>
              <td>{possession.ptsAgainst}</td>
              <td>{possession.flags.join(', ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClustersTable({ clusters, sanityFlags }: { clusters: TimestampCluster[]; sanityFlags: ParserSanityFlag[] }) {
  return (
    <>
      <div className="mini-grid">
        <MetaBox label="Sanity flags" value={sanityFlags.length} />
        <MetaBox label="Admin-only clusters" value={clusters.filter((cluster) => cluster.containsAdminOnly).length} />
        <MetaBox label="Control-change clusters" value={clusters.filter((cluster) => cluster.containsControlChangeEvidence).length} />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Clock</th>
              <th>Rule class</th>
              <th>Outcome</th>
              <th>Teams</th>
              <th>Score before</th>
              <th>Score after</th>
              <th>Possession team</th>
              <th>Events</th>
            </tr>
          </thead>
          <tbody>
            {clusters.slice(0, 120).map((cluster) => (
              <tr key={cluster.clusterId}>
                <td>{cluster.clusterId}</td>
                <td>
                  P{cluster.period} {cluster.clock}
                </td>
                <td>{cluster.ruleClass}</td>
                <td>{cluster.outcome}</td>
                <td>{cluster.teamTags.join(', ') || '—'}</td>
                <td>
                  {cluster.scoreBefore.away}-{cluster.scoreBefore.home}
                </td>
                <td>
                  {cluster.scoreAfter.away}-{cluster.scoreAfter.home}
                </td>
                <td>{cluster.possessionTeamId ?? '—'}</td>
                <td>{cluster.events.map((event) => event.description || event.actionType).join(' | ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function WindowsTable({
  rawWindows,
  resolvedWindows,
  nameMap,
}: {
  rawWindows: RawLineupWindow[];
  resolvedWindows: ResolvedLineupWindow[];
  nameMap: Record<number, string>;
}) {
  return (
    <div className="two-panel-grid">
      <div>
        <h3 className="subheading">Resolved windows</h3>
        <div className="table-wrap compact-table">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Team</th>
                <th>Lineup</th>
                <th>Raw</th>
                <th>Display</th>
                <th>Raw sec</th>
                <th>Disp sec</th>
                <th>Class</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {resolvedWindows.slice(0, 120).map((window) => (
                <tr key={window.id}>
                  <td>{window.id}</td>
                  <td>{window.teamTricode}</td>
                  <td>{lineupNames(window.lineup, nameMap)}</td>
                  <td>
                    {window.rawStart} → {window.rawEnd}
                  </td>
                  <td>
                    {window.displayStart} → {window.displayEnd}
                  </td>
                  <td>{window.durationRaw}</td>
                  <td>{window.durationDisplay}</td>
                  <td>{window.classification}</td>
                  <td>{window.mergeReason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 className="subheading">Raw windows</h3>
        <div className="table-wrap compact-table">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Team</th>
                <th>Lineup</th>
                <th>Raw span</th>
                <th>Open</th>
                <th>Close</th>
              </tr>
            </thead>
            <tbody>
              {rawWindows.slice(0, 120).map((window) => (
                <tr key={window.id}>
                  <td>{window.id}</td>
                  <td>{window.teamTricode}</td>
                  <td>{lineupNames(window.lineup, nameMap)}</td>
                  <td>
                    {window.rawStart} → {window.rawEnd}
                  </td>
                  <td>{window.openedByBatchId}</td>
                  <td>{window.closedByBatchId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SubBatchTable({ subBatches, nameMap }: { subBatches: SubstitutionBatch[]; nameMap: Record<number, string> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Batch</th>
            <th>Clock</th>
            <th>Team</th>
            <th>Out</th>
            <th>In</th>
            <th>Before</th>
            <th>After</th>
            <th>Fallback</th>
          </tr>
        </thead>
        <tbody>
          {subBatches.slice(0, 120).map((batch) => (
            <tr key={batch.batchId}>
              <td>{batch.batchId}</td>
              <td>
                P{batch.period} {batch.clock}
              </td>
              <td>{batch.teamTricode}</td>
              <td>{lineupNames(batch.playersOut, nameMap)}</td>
              <td>{lineupNames(batch.playersIn, nameMap)}</td>
              <td>{lineupNames(batch.lineupBefore, nameMap)}</td>
              <td>{lineupNames(batch.lineupAfter, nameMap)}</td>
              <td>{batch.fallbackReason ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RegressionPanel({ regression }: { regression: NonNullable<CombinedGameResponse['summary']>['debug']['regression'] }) {
  return (
    <div className="regression-grid">
      <div className="meta-box">
        <span className="meta-label">Regression block</span>
        <strong>{regression.name}</strong>
        <span className="row-subtle">{regression.note}</span>
      </div>
      <div className="meta-box">
        <span className="meta-label">Locked aggregate ON</span>
        <strong>
          {regression.lockedAggregate.onMinutes} · {regression.lockedAggregate.onOffPoss} Off Poss · {regression.lockedAggregate.onDefPoss} Def Poss
        </strong>
        <span className="row-subtle">
          {regression.lockedAggregate.onPtsFor}-{regression.lockedAggregate.onPtsAgainst}
        </span>
      </div>
      <div className="meta-box">
        <span className="meta-label">Locked aggregate OFF</span>
        <strong>
          {regression.lockedAggregate.offMinutes} · {regression.lockedAggregate.offOffPoss} Off Poss · {regression.lockedAggregate.offDefPoss} Def Poss
        </strong>
        <span className="row-subtle">
          {regression.lockedAggregate.offPtsFor}-{regression.lockedAggregate.offPtsAgainst}
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lineup</th>
              <th>Minutes</th>
              <th>Off Poss</th>
              <th>Def Poss</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {regression.lockedRows.map((row) => (
              <tr key={`${row.lineupNames.join('-')}-${row.minutes}`}>
                <td>{row.lineupNames.join(', ')}</td>
                <td>{row.minutes}</td>
                <td>{row.offPoss}</td>
                <td>{row.defPoss}</td>
                <td>
                  {row.ptsFor}-{row.ptsAgainst}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}



function reverseNameMap(players: LivePlayerOnOff[]): Record<string, number> {
  return Object.fromEntries(players.map((player) => [player.playerName, player.playerId]));
}

function elapsedForLabel(period: number, clockLabel: string): number {
  const [mins, secs] = clockLabel.split(':').map((value) => Number(value));
  return absoluteElapsedFromPeriodClock(period, mins * 60 + secs);
}

function clockLabelFromElapsed(period: number, elapsed: number): string {
  const periodLength = period <= 4 ? 12 * 60 : 5 * 60;
  const periodStart = (period - 1) * periodLength;
  const intoPeriod = Math.max(0, elapsed - periodStart);
  const remaining = Math.max(0, periodLength - intoPeriod);
  const mins = Math.floor(remaining / 60);
  const secs = Math.floor(remaining % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function sameLineupByIds(lineup: number[], expected: number[]): boolean {
  if (lineup.length !== expected.length) return false;
  const a = [...lineup].sort((x, y) => x - y);
  const b = [...expected].sort((x, y) => x - y);
  return a.every((value, index) => value === b[index]);
}

type CarryResolution = {
  kind: string;
  detail: string;
};

type SplitCandidate = {
  possessionId: string;
  span: string;
  detail: string;
};

function clustersForGap(clusters: CombinedGameResponse["summary"]["debug"]["clusters"], period: number, spanStart: number, firstPossessionStart: number | null) {
  const gapEnd = firstPossessionStart ?? spanStart;
  return clusters.filter((cluster) =>
    cluster.period === period &&
    cluster.absoluteElapsed >= spanStart &&
    cluster.absoluteElapsed < gapEnd,
  );
}

function previousStretchPossession(possessions: CombinedGameResponse['summary']['debug']['possessions'], period: number, spanStart: number) {
  const candidates = possessions.filter((possession) =>
    possession.period === period && possession.endElapsed <= spanStart,
  );
  return candidates.length ? candidates[candidates.length - 1] : null;
}

function inferCarryResolution(params: {
  stretch: AnchoredStretch;
  carryGapSeconds: number;
  gapClusters: CombinedGameResponse['summary']['debug']['clusters'];
  previousPossession: CombinedGameResponse['summary']['debug']['possessions'][number] | null;
}): CarryResolution {
  const { stretch, carryGapSeconds, gapClusters, previousPossession } = params;
  if (!carryGapSeconds) {
    return { kind: 'none', detail: 'No pre-first-possession carry gap detected.' };
  }
  const hasFtTrip = gapClusters.some((cluster) => cluster.ruleClass === 'ft_trip');
  const hasAdmin = gapClusters.some((cluster) => cluster.containsAdminOnly || cluster.containsSubs);
  const hasBoundary = gapClusters.some((cluster) => cluster.ruleClass === 'boundary_placeholder');
  const priorMadeBasket = previousPossession?.endReason === 'made_fg' || previousPossession?.endReason === 'final_ft';
  if (stretch.startClockLabel === '12:00' || hasBoundary) {
    return { kind: 'period_start_carry', detail: 'Seed a counted carry possession from the period boundary using the first control-establishing cluster, rather than waiting for the first emitted possession row.' };
  }
  if (hasFtTrip || hasAdmin) {
    return { kind: 'ft_admin_sub_carry', detail: 'Resolve the early gap as foul/FT/admin continuity across same-clock subs until explicit post-trip control is established.' };
  }
  if (priorMadeBasket) {
    return { kind: 'post_score_inbound_carry', detail: 'Convert the post-score inbound/control segment into a counted possession instead of starting only at the later rebound/control event.' };
  }
  return { kind: 'unresolved_carry', detail: 'Carry gap preserved at the lineup-window layer, but no canonical possession has been seeded inside it yet.' };
}

function findSplitCandidate(possessions: CombinedGameResponse['summary']['debug']['possessions'], teamTricode: string): SplitCandidate | null {
  for (const possession of possessions) {
    const zeroScore = possession.ptsFor === 0 && possession.ptsAgainst === 0;
    const shortSpan = Math.max(0, possession.endElapsed - possession.startElapsed) <= 6;
    const turnoverBoundary = possession.endReason === 'turnover' || possession.startReason === 'turnover_change' || possession.startReason === 'post_turnover';
    const reboundBoundary = possession.endReason === 'defensive_rebound' || possession.startReason === 'post_defensive_rebound';
    if (possession.offenseTricode === teamTricode && (zeroScore || shortSpan || turnoverBoundary || reboundBoundary)) {
      return {
        possessionId: possession.possessionId,
        span: `${possession.startClock} → ${possession.endClock}`,
        detail: `${possession.startReason} / ${possession.endReason}`,
      };
    }
  }
  return null;
}

function ForensicsPanel({
  selectedGameId,
  players,
  possessions,
  clusters,
  resolvedWindows,
  stretches,
}: {
  selectedGameId: string;
  players: LivePlayerOnOff[];
  possessions: CombinedGameResponse['summary']['debug']['possessions'];
  clusters: CombinedGameResponse['summary']['debug']['clusters'];
  resolvedWindows: ResolvedLineupWindow[];
  stretches: AnchoredStretch[];
}) {
  if (!selectedGameId) return <p className="row-subtle">Load a game to inspect anchored stretches.</p>;
  if (!stretches.length) {
    return <p className="row-subtle">No anchored forensic stretches loaded for this game yet. Live data is still being used from the NBA feed.</p>;
  }

  const reverse = reverseNameMap(players);

  const analyses = stretches.map((stretch) => {
    const lineupIds = stretch.lineupNames.map((name) => reverse[name]).filter((value): value is number => typeof value === 'number');
    const startElapsed = elapsedForLabel(stretch.period, stretch.startClockLabel);
    const endElapsed = elapsedForLabel(stretch.period, stretch.endClockLabel);
    const spanStart = Math.min(startElapsed, endElapsed);
    const spanEnd = Math.max(startElapsed, endElapsed);

    const matchingWindows = resolvedWindows.filter((window) =>
      window.teamTricode === stretch.teamTricode &&
      sameLineupByIds(window.lineup, lineupIds) &&
      window.displayStartElapsed >= spanStart &&
      window.displayEndElapsed <= spanEnd,
    );

    const offensePoss = possessions.filter((possession) =>
      possession.period === stretch.period &&
      possession.offenseTricode === stretch.teamTricode &&
      sameLineupByIds(possession.countedOffenseLineup, lineupIds) &&
      possession.startElapsed >= spanStart &&
      possession.endElapsed <= spanEnd,
    );

    const defensePoss = possessions.filter((possession) =>
      possession.period === stretch.period &&
      possession.defenseTricode === stretch.teamTricode &&
      sameLineupByIds(possession.countedDefenseLineup, lineupIds) &&
      possession.startElapsed >= spanStart &&
      possession.endElapsed <= spanEnd,
    );

    const actualOffPoss = offensePoss.length;
    const actualDefPoss = defensePoss.length;
    const actualPtsFor = offensePoss.reduce((sum, item) => sum + item.ptsFor, 0);
    const actualPtsAgainst = defensePoss.reduce((sum, item) => sum + item.ptsFor, 0);
    const deltaOffPoss = actualOffPoss - stretch.expectedOffPoss;
    const deltaDefPoss = actualDefPoss - stretch.expectedDefPoss;
    const deltaPtsFor = actualPtsFor - stretch.expectedPtsFor;
    const deltaPtsAgainst = actualPtsAgainst - stretch.expectedPtsAgainst;

    const allPoss = [...offensePoss, ...defensePoss].sort((a, b) => a.startElapsed - b.startElapsed || a.endElapsed - b.endElapsed);
    const earliestPossession = allPoss[0] ?? null;
    const latestPossession = allPoss.length ? allPoss[allPoss.length - 1] : null;
    const earliestWindow = matchingWindows.length
      ? [...matchingWindows].sort((a, b) => a.displayStartElapsed - b.displayStartElapsed)[0]
      : null;
    const carryGapSeconds = earliestPossession ? Math.max(0, earliestPossession.startElapsed - spanStart) : Math.max(0, spanEnd - spanStart);
    const carryGapLabel = carryGapSeconds > 0 ? `${clockLabelFromElapsed(stretch.period, spanStart)} → ${earliestPossession ? earliestPossession.startClock : clockLabelFromElapsed(stretch.period, spanEnd)}` : 'none';
    const missingClassification =
      carryGapSeconds > 0
        ? 'pre-first-possession carry gap'
        : deltaOffPoss < 0 || deltaDefPoss < 0 || deltaPtsFor < 0 || deltaPtsAgainst < 0
          ? 'in-window missing counted possession'
          : 'no anchored mismatch detected';
    const gapClusters = clustersForGap(clusters, stretch.period, spanStart, earliestPossession?.startElapsed ?? null);
    const previousPossession = previousStretchPossession(possessions, stretch.period, spanStart);
    const carryResolution = inferCarryResolution({ stretch, carryGapSeconds, gapClusters, previousPossession });
    const splitCandidate = missingClassification === 'in-window missing counted possession' ? findSplitCandidate(allPoss, stretch.teamTricode) : null;

    return {
      stretch,
      matchingWindows,
      offensePoss,
      defensePoss,
      allPoss,
      actualOffPoss,
      actualDefPoss,
      actualPtsFor,
      actualPtsAgainst,
      deltaOffPoss,
      deltaDefPoss,
      deltaPtsFor,
      deltaPtsAgainst,
      earliestPossession,
      latestPossession,
      earliestWindow,
      carryGapSeconds,
      carryGapLabel,
      missingClassification,
      gapClusters,
      previousPossession,
      carryResolution,
      splitCandidate,
    };
  });
  return (
    <div className="regression-grid">
      <div className="meta-box">
        <span className="meta-label">Forensic mode</span>
        <strong>Anchored PivotFade stretches against live NBA data</strong>
        <span className="row-subtle">This panel compares the live fetched possession ledger to locked PivotFade stretch windows. No fake game feed is used.</span>
        <span className="row-subtle">v17 adds a narrow ledger-rewrite pass for the next two general defect classes: period_start_carry / defensive_rebound and post_made_fg / defensive_rebound split candidates.</span>
      </div>
      {analyses.map(({ stretch, matchingWindows, offensePoss, defensePoss, allPoss, actualOffPoss, actualDefPoss, actualPtsFor, actualPtsAgainst, deltaOffPoss, deltaDefPoss, deltaPtsFor, deltaPtsAgainst, earliestPossession, latestPossession, earliestWindow, carryGapSeconds, carryGapLabel, missingClassification, gapClusters, previousPossession, carryResolution, splitCandidate }) => (
        <div key={stretch.id} className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-header panel-header-stack">
            <div>
              <h3>{stretch.lineupNames.join(', ')}</h3>
              <div className="row-subtle">P{stretch.period} {stretch.startClockLabel} → {stretch.endClockLabel} · {stretch.note}</div>
            </div>
          </div>
          <div className="mini-grid">
            <MetaBox label="Expected" value={`${stretch.expectedPtsFor}-${stretch.expectedPtsAgainst} · ${stretch.expectedOffPoss}/${stretch.expectedDefPoss}`} />
            <MetaBox label="Computed" value={`${actualPtsFor}-${actualPtsAgainst} · ${actualOffPoss}/${actualDefPoss}`} />
            <MetaBox label="Delta" value={`PF ${deltaPtsFor}, PA ${deltaPtsAgainst}, O ${deltaOffPoss}, D ${deltaDefPoss}`} wide />
            <MetaBox label="Carry gap" value={carryGapSeconds ? `${carryGapSeconds}s · ${carryGapLabel}` : '0s · none'} />
            <MetaBox label="Carry resolver" value={carryResolution.kind} />
            <MetaBox label="First missing class" value={missingClassification} wide />
            <MetaBox label="Possession span" value={earliestPossession && latestPossession ? `${earliestPossession.startClock} → ${latestPossession.endClock}` : 'No matched possessions'} wide />
            <MetaBox label="Split candidate" value={splitCandidate ? `${splitCandidate.possessionId} · ${splitCandidate.span}` : 'none flagged'} wide />
          </div>
          <div className="two-panel-grid">
            <div>
              <h3 className="subheading">Carry segment audit</h3>
              <div className="table-wrap compact-table">
                <table>
                  <thead><tr><th>Window start</th><th>First possession</th><th>Gap</th><th>Classification</th></tr></thead>
                  <tbody>
                    <tr>
                      <td>{stretch.startClockLabel}</td>
                      <td>{earliestPossession ? earliestPossession.startClock : '—'}</td>
                      <td>{carryGapSeconds ? `${carryGapSeconds}s` : '0s'}</td>
                      <td>{missingClassification}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="meta-box" style={{ marginTop: 8 }}>
                <span className="meta-label">Resolution suggestion</span>
                <strong>{carryResolution.kind}</strong>
                <span className="row-subtle">{carryResolution.detail}</span>
                <span className="row-subtle">Prior possession: {previousPossession ? `${previousPossession.possessionId} (${previousPossession.offenseTricode} ${previousPossession.startClock} → ${previousPossession.endClock}, ${previousPossession.startReason} / ${previousPossession.endReason})` : 'none in same period before this stretch'}</span>
              </div>
            </div>
            <div>
              <h3 className="subheading">Resolved windows inside stretch</h3>
              <div className="table-wrap compact-table">
                <table>
                  <thead><tr><th>ID</th><th>Display</th><th>Sec</th><th>Class</th></tr></thead>
                  <tbody>
                    {matchingWindows.length ? matchingWindows.map((window) => (
                      <tr key={window.id}><td>{window.id}</td><td>{window.displayStart} → {window.displayEnd}</td><td>{window.durationDisplay}</td><td>{window.classification}</td></tr>
                    )) : <tr><td colSpan={4} className="empty-cell">No resolved windows matched this exact stretch.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="subheading">Gap clusters</h3>
              <div className="table-wrap compact-table">
                <table>
                  <thead><tr><th>Clock</th><th>Rule</th><th>Outcome</th><th>Flags</th></tr></thead>
                  <tbody>
                    {gapClusters.length ? gapClusters.map((cluster) => (
                      <tr key={cluster.clusterId}>
                        <td>{cluster.clock}</td>
                        <td>{cluster.ruleClass}</td>
                        <td>{cluster.outcome}</td>
                        <td>{[cluster.containsSubs ? 'subs' : '', cluster.containsAdminOnly ? 'admin' : '', cluster.containsScoringEvidence ? 'scoring' : '', cluster.containsControlChangeEvidence ? 'control' : ''].filter(Boolean).join(', ') || '—'}</td>
                      </tr>
                    )) : <tr><td colSpan={4} className="empty-cell">No clusters inside the carry gap.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="subheading">Possession ledger</h3>
              <div className="table-wrap compact-table">
                <table>
                  <thead><tr><th>ID</th><th>Span</th><th>Team</th><th>Score</th><th>Reason</th></tr></thead>
                  <tbody>
                    {allPoss.slice(0,40).map((possession) => (
                      <tr key={possession.possessionId}>
                        <td>{possession.possessionId}</td>
                        <td>{possession.startClock} → {possession.endClock}</td>
                        <td>{possession.offenseTricode}</td>
                        <td>{possession.ptsFor}-{possession.ptsAgainst}</td>
                        <td>{possession.startReason} / {possession.endReason}</td>
                      </tr>
                    ))}
                    {!offensePoss.length && !defensePoss.length ? <tr><td colSpan={5} className="empty-cell">No possessions matched this exact stretch.</td></tr> : null}
                  </tbody>
                </table>
              </div>
              {splitCandidate ? <div className="meta-box" style={{ marginTop: 8 }}><span className="meta-label">Likely first split candidate</span><strong>{splitCandidate.possessionId} · {splitCandidate.span}</strong><span className="row-subtle">{splitCandidate.detail}</span></div> : null}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function lineupNames(lineup: number[], nameMap: Record<number, string>): string {
  if (!lineup.length) return '—';
  return lineup.map((playerId) => nameMap[playerId] ?? String(playerId)).join(', ');
}
