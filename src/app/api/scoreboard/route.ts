import { NextResponse } from 'next/server';
import { getScoreboard } from '@/lib/nba';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const scoreboard = await getScoreboard();
    return NextResponse.json(scoreboard, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown scoreboard error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
