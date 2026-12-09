import { describe, expect, it } from 'vitest';
import { Pace } from '../src/game/pace.ts';

const STEPS = 4;
/** Share of the full picture's pixels at each resolution step (the scene's 1, 0.75, 0.6, 0.5, squared). */
const PIXELS = [1, 0.5625, 0.36, 0.25];

/**
 * A pretend device. `frameMs` says how long a frame takes given the share of pixels drawn
 * (0 when the scene holds still). Returns the quality it ends on, the coarsest it went to,
 * and how many frames the scene sat out.
 */
function play(frameMs: (pixels: number) => number, frames = 4000): { quality: number; worst: number; held: number } {
  const scene = { quality: 0 };
  const pace = new Pace(scene, STEPS);
  let worst = 0;
  let held = 0;
  let drew = true;
  for (let i = 0; i < frames; i++) {
    pace.frame(frameMs(drew ? PIXELS[scene.quality] : 0), false);
    drew = !pace.holding;
    if (!drew) held++;
    worst = Math.max(worst, scene.quality);
  }
  return { quality: scene.quality, worst, held };
}

describe('frame pacing', () => {
  it('leaves a device that keeps up alone', () => {
    expect(play(() => 16.7)).toEqual({ quality: 0, worst: 0, held: 0 });
  });

  it('does not soften the picture for a browser held to 30 frames a second', () => {
    // Power saving: 33 ms a frame whatever is drawn. The scene sits out a few frames, once.
    const r = play(() => 33.3);
    expect(r.quality).toBe(0);
    expect(r.worst).toBe(0);
    expect(r.held).toBeGreaterThan(0);
    expect(r.held).toBeLessThan(20);
  });

  it('steps down just far enough when drawing the scene is what is slow', () => {
    // 8 ms of everything else, 30 ms for the full picture: one step (24.9 ms) is enough.
    expect(play((pixels) => 8 + 30 * pixels).quality).toBe(1);
    // A much slower device goes further.
    expect(play((pixels) => 8 + 70 * pixels).quality).toBe(3);
  });

  it('stops at the coarsest step on a device nothing can save', () => {
    expect(play((pixels) => 20 + 200 * pixels).quality).toBe(STEPS - 1);
  });

  it('goes back to the full picture when lowering it buys nothing', () => {
    // Slow whenever the scene draws at all, however coarse.
    const r = play((pixels) => (pixels > 0 ? 40 : 10));
    expect(r.worst).toBe(STEPS - 1);
    expect(r.quality).toBe(0);
  });

  it('ignores a pause', () => {
    const scene = { quality: 0 };
    const pace = new Pace(scene, STEPS);
    for (let i = 0; i < 1000; i++) pace.frame(i % 50 === 0 ? 4000 : 16.7, i % 50 === 1);
    expect(scene.quality).toBe(0);
  });
});
