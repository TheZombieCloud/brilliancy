import { describe, expect, it } from 'vitest';
import { STORM } from '../src/shared/config.ts';
import { Climb } from '../src/shared/climb.ts';
import { gradeMove, withCrowd } from '../src/shared/scoring.ts';
import type { MoveEval } from '../src/shared/scoring.ts';
import { stormPace } from '../src/shared/storm.ts';

const brilliant = gradeMove({ uci: 'a1a2', loss: 0, share: 0.02 });
const great = gradeMove({ uci: 'a1a2', loss: 0, share: 0.1 });
const best = gradeMove({ uci: 'a1a2', loss: 0, share: 0.5 });
const mistake = gradeMove({ uci: 'a1a2', loss: 15, share: 0.5 });
const blunder = gradeMove({ uci: 'a1a2', loss: 40, share: 0.5 });
// The same loss where the best move was winning: the player is still level or better.
const missedWin = gradeMove({ uci: 'a1a2', loss: 40, share: 0.5 }, 0, 95);

/** Run the clock forward in small steps, as the game does. */
function run(climb: Climb, seconds: number, judging = false): void {
  for (let t = 0; t < seconds; t += 0.05) climb.tick(0.05, judging);
}

describe('the climb', () => {
  it('starts with the rook clear of the storm', () => {
    const c = new Climb();
    expect(c.height).toBe(STORM.startHeight);
    expect(c.gap).toBe(STORM.startHeight - STORM.startStorm);
    expect(c.caught).toBe(false);
  });

  it('the storm keeps rising on its own until it takes the rook', () => {
    const c = new Climb();
    let last = c.storm;
    let rises = 0;
    for (let i = 0; i < 12000 && !c.caught; i++) {
      c.tick(0.05, false);
      expect(c.storm).toBeGreaterThanOrEqual(last);
      if (c.storm > last) rises++;
      last = c.storm;
    }
    expect(c.caught).toBe(true);
    expect(rises).toBeGreaterThan(100);
  });

  it('never stops while a move is being judged, it only slows', () => {
    const thinking = new Climb();
    const judging = new Climb();
    run(thinking, STORM.grace + 4, false);
    run(judging, STORM.grace, false);
    run(judging, 4, true);
    expect(judging.storm).toBeGreaterThan(STORM.startStorm);
    expect(judging.storm).toBeLessThan(thinking.storm);
  });

  it('climbs faster the higher the rook stands, however long that took', () => {
    const at = (height: number, seconds: number) => {
      const c = new Climb();
      c.seconds = seconds;
      c.height = height;
      c.storm = height - STORM.leash; // the same lead each time, so only the height differs
      return c.speed(false);
    };
    expect(at(30, 60)).toBeGreaterThan(at(STORM.startHeight, 60));
    expect(at(100, 60)).toBeGreaterThan(at(30, 60));
    expect(at(30, 600)).toBe(at(30, 60));
  });

  it('goes easy while the opening moves are played, and only then', () => {
    const c = new Climb();
    c.seconds = 60;
    c.storm = c.height - 5; // inside the leash: only its own pace counts
    expect(c.speed(false)).toBeCloseTo(stormPace(c.height) * STORM.easePace, 9);
    c.moves = STORM.easeMoves - 1;
    expect(c.speed(false)).toBeCloseTo(stormPace(c.height) * STORM.easePace, 9);
    c.moves = STORM.easeMoves;
    expect(c.speed(false)).toBeCloseTo(stormPace(c.height), 9);

    // Playing a move is what counts them, and a bad opening move costs at the easy pace.
    const fresh = new Climb();
    const later = new Climb();
    later.moves = STORM.easeMoves;
    const early = fresh.apply(blunder).surge;
    expect(fresh.moves).toBe(1);
    expect(early).toBeGreaterThan(0);
    expect(early).toBeCloseTo(later.apply(blunder).surge * STORM.easePace, 9);
  });

  it('closes a big lead bit by bit: about half of what is left at a time', () => {
    const c = new Climb();
    c.seconds = 60;
    c.height = 60;
    c.peak = 60;
    c.storm = 30; // thirty floors clear
    const extra = () => c.gap - STORM.leash;
    const before = extra();
    const halfLife = Math.LN2 / STORM.sprint;
    run(c, halfLife);
    // Half of it is gone, and a little more for the storm's own climbing meanwhile.
    expect(extra()).toBeLessThan(before / 2);
    expect(extra()).toBeGreaterThan(before / 4);
    // Left alone it all goes in the end. The floors are still there: only the lead is gone.
    run(c, halfLife * 8);
    expect(c.gap).toBeLessThan(STORM.leash + 1);
    expect(c.height).toBe(60);
  });

  it('leaves some of the lead from a good move for the next one', () => {
    // Eight seconds of thinking after a best move, past the opening.
    const c = new Climb();
    c.moves = STORM.easeMoves;
    c.seconds = 60;
    c.height = 40;
    c.peak = 40;
    c.storm = 40 - STORM.leash;
    c.apply(best);
    run(c, 1.45, true);
    run(c, 4);
    expect(c.gap).toBeGreaterThan(STORM.leash + 1);
  });

  it('catches even perfect, fast play in the end', () => {
    // The best move every time, found in two seconds. With a top speed on the storm this
    // player would never be caught; without one, every run ends.
    const c = new Climb();
    let moves = 0;
    while (!c.caught && moves < 2000) {
      run(c, 2);
      if (c.caught) break;
      c.apply(best);
      moves++;
      run(c, 1.45, true);
    }
    expect(c.caught).toBe(true);
    expect(moves).toBeLessThan(500);
  });

  it('builds floors for a strong move and remembers the peak', () => {
    const c = new Climb();
    const r = c.apply(best);
    expect(c.height).toBe(STORM.startHeight + best.floors);
    expect(c.peak).toBe(c.height);
    expect(r).toEqual({ lost: 0, knockback: 0, stun: 0, surge: 0 });
  });

  it('a brilliancy throws the storm back and dazes it, but does not stop it', () => {
    const c = new Climb();
    run(c, 30);
    const before = c.storm;
    const r = c.apply(brilliant);
    expect(r.knockback).toBeGreaterThan(0);
    expect(c.storm).toBeLessThan(before);
    expect(r.stun).toBe(STORM.reactions.brilliant.slowFor);
    const dazed = c.speed(false);
    expect(dazed).toBeGreaterThan(0);
    run(c, STORM.reactions.brilliant.slowFor + 0.2);
    expect(c.speed(false)).toBeGreaterThan(dazed);
  });

  it('rewards the rarer of two equally strong moves with a bigger shove', () => {
    const a = new Climb();
    const b = new Climb();
    run(a, 30);
    run(b, 30);
    expect(a.apply(brilliant).knockback).toBeGreaterThan(b.apply(great).knockback);
    expect(a.height).toBeGreaterThan(b.height);
  });

  it('a mistake lets the storm surge; a blunder also crumbles floors', () => {
    const c = new Climb();
    run(c, 10);
    const s = c.storm;
    const pace = stormPace(c.height, c.moves);
    const m = c.apply(mistake);
    expect(m.surge).toBeCloseTo(STORM.reactions.mistake.lunge * pace);
    expect(c.storm).toBeGreaterThan(s);
    expect(c.height).toBe(STORM.startHeight);

    const b = c.apply(blunder);
    expect(b.lost).toBe(2);
    expect(c.height).toBe(STORM.startHeight - 2);
    expect(c.peak).toBe(STORM.startHeight);
  });

  it('a missed win does to the run what a mistake does', () => {
    expect(missedWin.grade).toBe('miss');
    const a = new Climb();
    const b = new Climb();
    for (const c of [a, b]) {
      c.moves = STORM.easeMoves;
      c.height = c.peak = 70;
      c.storm = 62;
    }
    expect(a.apply(missedWin)).toEqual(b.apply(mistake));
    expect(a.height).toBe(b.height);
    expect(a.storm).toBe(b.storm);
    // A blunder there costs floors as well, and more seconds.
    const c = new Climb();
    c.moves = STORM.easeMoves;
    c.height = c.peak = 70;
    c.storm = 62;
    c.apply(blunder);
    expect(c.gap).toBeLessThan(a.gap);
  });

  it('a bad move hands the storm more the higher the rook stands', () => {
    const low = new Climb();
    const high = new Climb();
    low.moves = high.moves = STORM.easeMoves; // both past the opening
    high.height = 110;
    high.peak = 110;
    high.storm = 100;
    const lowDown = low.apply(blunder).surge;
    const highUp = high.apply(blunder).surge;
    expect(lowDown).toBeGreaterThan(0);
    expect(highUp).toBeGreaterThan(lowDown * 3);
    // Seconds of climbing, at the pace it has where the rook now stands.
    expect(highUp).toBeCloseTo(STORM.reactions.blunder.lunge * stormPace(high.height));
  });

  it('a blunder with the storm at your heels ends the run', () => {
    const c = new Climb();
    c.storm = c.height - 1.5;
    c.apply(blunder);
    expect(c.caught).toBe(true);
    expect(c.storm).toBeLessThanOrEqual(c.height);
  });
});

describe('real answers', () => {
  const moves: MoveEval[] = [
    { uci: 'e2e4', loss: 0, share: 0.04 },
    { uci: 'd2d4', loss: 8, share: 0.7 },
  ];

  it('leave the estimate alone until someone has answered', () => {
    expect(withCrowd(moves, null)).toBe(moves);
    expect(withCrowd(moves, { total: 0, chosen: {} })).toBe(moves);
  });

  it('move rarity toward what players actually chose, and never touch quality', () => {
    const blended = withCrowd(moves, { total: 300, chosen: { e2e4: 150, d2d4: 150 } });
    expect(blended[0].share).toBeGreaterThan(0.4);
    expect(blended[0].loss).toBe(0);
    expect(blended[1].loss).toBe(8);
    // What was a hidden brilliancy is now common knowledge: still best, no rarity bonus.
    expect(gradeMove(moves[0]).grade).toBe('brilliant');
    expect(gradeMove(blended[0]).grade).toBe('best');
    expect(gradeMove(blended[0]).stone).toBe(gradeMove(moves[0]).stone);
  });
});
