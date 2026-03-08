import { NextResponse } from 'next/server';
import { getBoxscore, getPlayByPlay, getScoreboardGame } from '@/lib/nba';
import { computeLiveOnOff } from '@/lib/onoff-engine';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Context = {
  params: Promise<{ gameId: string }>;
};

export async function GET(_: Request, context: Context) {
  const { gameId } = await context.params;

  try {
    const [scoreboardGame, boxscore, playByPlay] = await Promise.all([
      getScoreboardGame(gameId),
      getBoxscore(gameId),
      getPlayByPlay(gameId),
    ]);

    const summary = computeLiveOnOff(boxscore.game, playByPlay.game.actions ?? []);

    return NextResponse.json(
      {
        scoreboardGame,
        boxscoreGame: boxscore.game,
        summary,
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown game error';
    return NextResponse.json({ error: message, gameId }, { status: 500 });
  }
}
