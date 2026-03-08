import type {
  BoxscoreResponse,
  PlayByPlayResponse,
  ScoreboardGame,
  ScoreboardResponse,
} from '@/lib/types';

const LIVE_BASE = 'https://cdn.nba.com/static/json/liveData';

const NBA_HEADERS: HeadersInit = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
  Referer: 'https://www.nba.com/',
  Accept: 'application/json,text/plain,*/*',
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: NBA_HEADERS,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`NBA fetch failed: ${response.status} ${response.statusText} for ${url}`);
  }

  return (await response.json()) as T;
}

export async function getScoreboard(): Promise<ScoreboardResponse> {
  return fetchJson<ScoreboardResponse>(`${LIVE_BASE}/scoreboard/todaysScoreboard_00.json`);
}

export async function getScoreboardGame(gameId: string): Promise<ScoreboardGame | null> {
  const scoreboard = await getScoreboard();
  return scoreboard.scoreboard.games.find((game) => game.gameId === gameId) ?? null;
}

export async function getPlayByPlay(gameId: string): Promise<PlayByPlayResponse> {
  return fetchJson<PlayByPlayResponse>(`${LIVE_BASE}/playbyplay/playbyplay_${gameId}.json`);
}

export async function getBoxscore(gameId: string): Promise<BoxscoreResponse> {
  return fetchJson<BoxscoreResponse>(`${LIVE_BASE}/boxscore/boxscore_${gameId}.json`);
}
