import type { NumericLike, SplitStats } from '@/lib/types';

export function toNumber(value: NumericLike, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function parseClockToSeconds(clock?: string): number {
  if (!clock) return 0;
  const match = clock.match(/PT(?:(\d+)M)?([\d.]+)S/);
  if (!match) return 0;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2] ?? 0);
  return Math.round(minutes * 60 + seconds);
}

export function periodLengthSeconds(period: number): number {
  return period <= 4 ? 12 * 60 : 5 * 60;
}

export function formatSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function safeRate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export function finalizeSplit(input: Omit<SplitStats, 'plusMinus' | 'offRating' | 'defRating' | 'netRating'>): SplitStats {
  const plusMinus = input.pointsFor - input.pointsAgainst;
  const offRating = safeRate(input.pointsFor, input.offPoss);
  const defRating = safeRate(input.pointsAgainst, input.defPoss);
  const netRating = offRating !== null && defRating !== null ? Number((offRating - defRating).toFixed(1)) : null;

  return {
    ...input,
    plusMinus,
    offRating,
    defRating,
    netRating,
  };
}

export function byNumberAsc(a?: number, b?: number): number {
  return (a ?? 0) - (b ?? 0);
}

export function uniq<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function sortNumeric(items: number[]): number[] {
  return [...items].sort((a, b) => a - b);
}

export function sameNumberSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const aa = sortNumeric(a);
  const bb = sortNumeric(b);
  return aa.every((value, index) => value === bb[index]);
}

export function absoluteElapsedFromPeriodClock(period: number, clockRemaining: number): number {
  let elapsed = 0;
  for (let p = 1; p < period; p += 1) {
    elapsed += periodLengthSeconds(p);
  }
  return elapsed + (periodLengthSeconds(period) - clockRemaining);
}

export function absoluteElapsedToLabel(elapsed: number): string {
  let remaining = Math.max(0, Math.round(elapsed));
  let period = 1;
  while (remaining >= periodLengthSeconds(period) && period < 20) {
    remaining -= periodLengthSeconds(period);
    period += 1;
  }
  const clockRemaining = Math.max(0, periodLengthSeconds(period) - remaining);
  return `P${period} ${formatSeconds(clockRemaining)}`;
}

export function lineupKey(lineup: number[]): string {
  return sortNumeric(lineup).join('-');
}
