import { describe, expect, it } from 'vitest';
import { playThrough } from '../src/game/clock.ts';
import { Climb } from '../src/shared/climb.ts';

const STEP = 0.05;

/** Run a gap through and report what the game was given. */
function run(seconds: number, stillRunning: (ticks: number) => boolean = () => true) {
  const pieces: number[] = [];
  const last = playThrough(
    seconds,
    STEP,
    () => stillRunning(pieces.length),
    (dt) => pieces.push(dt),
  );
  return { pieces, last, total: pieces.reduce((a, b) => a + b, 0) + last };
}

describe('the clock (there is no pause)', () => {
  it('gives an ordinary frame to the game as it is', () => {
    const { pieces, last } = run(0.0167);
    expect(pieces).toEqual([]);
    expect(last).toBeCloseTo(0.0167, 6);
  });

  it('plays every second of a gap through, in small pieces', () => {
    for (const gap of [0.2, 3.21, 47.5]) {
      const { pieces, last, total } = run(gap);
      expect(total).toBeCloseTo(gap, 6);
      expect(Math.max(last, ...pieces)).toBeLessThanOrEqual(STEP + 1e-9);
    }
  });

  it('stops when the run ends, and drops what was left', () => {
    const { pieces, last } = run(60, (ticks) => ticks < 10);
    expect(pieces).toHaveLength(10);
    expect(last).toBeLessThanOrEqual(STEP);
  });

  it('never runs time backward', () => {
    expect(run(-5)).toEqual({ pieces: [], last: 0, total: 0 });
  });

  it('means the storm has the rook by the time you come back', () => {
    // Away for ten minutes in the middle of a run: the storm did not wait.
    const climb = new Climb();
    const last = playThrough(
      600,
      STEP,
      () => !climb.caught,
      (dt) => climb.tick(dt, false),
    );
    expect(climb.caught).toBe(true);
    expect(last).toBeLessThanOrEqual(STEP);
    // And it took the storm exactly as long as it would have taken with the game in view.
    const watched = new Climb();
    while (!watched.caught) watched.tick(STEP, false);
    expect(climb.seconds).toBeCloseTo(watched.seconds, 6);
  });
});
