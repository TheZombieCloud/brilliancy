// One run of the game as plain state: how tall the rook is, how high the storm has
// climbed, and what a judged move does to both. No rendering and no timers — the client
// (or the balance simulator) drives it by calling tick() and apply().
import { STORM } from './config.ts';
import type { Verdict } from './scoring.ts';
import { knockedBack, stormPace, stormSpeed } from './storm.ts';

/** What the storm and the rook did in response to a move (for the scene to act out). */
export interface Reaction {
  /** Floors that broke off the top of the rook. */
  lost: number;
  /** Floors the storm was thrown back down. */
  knockback: number;
  /** Seconds of the player's next think that the storm stays dazed. */
  stun: number;
  /** Floors the storm lunged upward. */
  surge: number;
}

export class Climb {
  /** Floors in the rook right now. */
  height: number = STORM.startHeight;
  /** Height the storm has reached, in floors. */
  storm: number = STORM.startStorm;
  /** The highest floor reached this run: the score. */
  peak: number = STORM.startHeight;
  /** Seconds of play so far. */
  seconds = 0;
  /** Moves played so far. */
  moves = 0;

  private slowLeft = 0;
  private slowTo = 1;

  /** Floors of clear rook above the storm. */
  get gap(): number {
    return this.height - this.storm;
  }

  /** The storm has reached the top: the run is over. */
  get caught(): boolean {
    return this.storm >= this.height;
  }

  /** Floors per second the storm is climbing at this instant. */
  speed(judging: boolean): number {
    let speed = stormSpeed(this.seconds, this.height, this.gap, this.moves);
    // The storm never stops. While a move is being judged it only eases off.
    if (judging) speed *= STORM.feedbackFactor;
    if (this.slowLeft > 0) speed *= this.slowTo;
    return speed;
  }

  /** Advance time. `judging` is true while the result of a move is on screen. */
  tick(dt: number, judging: boolean): void {
    if (this.caught) return;
    this.storm = Math.min(this.height, this.storm + this.speed(judging) * dt);
    this.seconds += dt;
    // A daze is counted in the player's own thinking time: it does not run out while the
    // verdict is up (when the storm is eased off already).
    if (this.slowLeft > 0 && !judging) this.slowLeft = Math.max(0, this.slowLeft - dt);
  }

  /** Apply a judged move: floors first, then the storm's reaction to it. */
  apply(verdict: Verdict): Reaction {
    const before = this.height;
    this.height = Math.max(0, this.height + verdict.floors);
    this.peak = Math.max(this.peak, this.height);

    const rule = STORM.reactions[verdict.grade];
    const stormBefore = this.storm;
    if (rule.knockback > 0) this.storm = knockedBack(this.storm, this.height, rule.knockback);
    // A bad move hands the storm a few seconds of climbing, at the pace it has up here
    // (which is the easy pace if this was one of the opening moves).
    if (rule.lunge > 0) this.storm += rule.lunge * stormPace(this.height, this.moves);
    this.storm = Math.min(this.storm, this.height);
    if (rule.slowFor > 0) {
      this.slowLeft = rule.slowFor;
      this.slowTo = rule.slowTo;
    }
    this.moves++;

    return {
      lost: Math.max(0, before - this.height),
      knockback: Math.max(0, stormBefore - this.storm),
      stun: rule.slowFor,
      surge: Math.max(0, this.storm - stormBefore),
    };
  }
}
