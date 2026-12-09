// Frame pacing. Watches how long frames take and, on a device that cannot keep up, has the
// scene drawn at a lower resolution: a softer picture, the same game.
//
// Two things keep it from spoiling the picture for nothing:
//  - A browser that is saving power holds every page to 30 frames a second however little
//    there is to draw. So before the first step the scene holds still for a few frames: if
//    frames come no quicker with nothing to draw, the scene is not the problem.
//  - A step down is kept only if frames really got quicker with it.

/** The part of the scene this needs: its resolution step (0 is full, higher is coarser). */
export interface Paced {
  quality: number;
}

/** Frames in one sample. */
const SAMPLE = 90;
/** An average frame longer than this (fewer than 40 a second) is too slow. */
const SLOW_MS = 25;
/** Frames to let pass after loading, and after a change of resolution, before sampling. */
const WARM_UP = 150;
const SETTLE = 30;
/** Frames the scene holds still for, to see how fast frames come without it. */
const PROBE = 12;
/** With nothing to draw, frames must take less than this share of the time to blame the scene. */
const IDLE_SHARE = 0.8;
/** A step is worth keeping if frames take less than this share of the time they took before. */
const HELPED = 0.88;

export class Pace {
  private scene: Paced;
  private steps: number;
  private skip = WARM_UP;
  private frames = 0;
  private total = 0;
  /** Average frame time before the step on trial; 0 when none is. */
  private before = 0;
  /** The coarsest step so far that was worth it. */
  private kept = 0;
  private probe = 0;
  private probed = false;
  private settled = false;

  constructor(scene: Paced, steps: number) {
    this.scene = scene;
    this.steps = steps;
  }

  /** The scene should not be drawn this frame. */
  get holding(): boolean {
    return this.probe > 0;
  }

  /** Once a frame: `ms` since the last one, and whether the page is hidden. */
  frame(ms: number, hidden: boolean): void {
    if (this.settled) return;
    if (this.skip > 0) {
      this.skip--;
      return;
    }
    if (hidden || ms <= 0 || ms > 250) {
      // A pause (another tab, a long task), not a slow frame: start the sample again.
      this.frames = 0;
      this.total = 0;
      if (this.probe > 0) {
        this.probe = 0;
        this.probed = false;
        this.before = 0;
      }
      return;
    }

    if (this.probe > 0) {
      // Holding still. The first two frames still carry the last picture, so they don't count.
      this.probe--;
      if (this.probe < PROBE - 2) {
        this.total += ms;
        this.frames++;
      }
      if (this.probe > 0) return;
      const idle = this.total / this.frames;
      this.frames = 0;
      this.total = 0;
      if (idle > this.before * IDLE_SHARE) this.settled = true;
      else this.lower();
      return;
    }

    this.total += ms;
    if (++this.frames < SAMPLE) return;
    const average = this.total / this.frames;
    this.frames = 0;
    this.total = 0;

    if (this.before > 0) {
      if (average < this.before * HELPED) {
        this.kept = this.scene.quality;
        this.before = 0;
      } else {
        if (!this.lower()) {
          // No step made frames quicker: back to the last one that did, for good.
          this.scene.quality = this.kept;
          this.settled = true;
        }
        return;
      }
    }
    if (average <= SLOW_MS) return;
    if (this.scene.quality >= this.steps - 1) {
      this.settled = true;
      return;
    }
    this.before = average;
    if (this.probed) {
      this.lower();
    } else {
      this.probed = true;
      this.probe = PROBE;
    }
  }

  private lower(): boolean {
    if (this.scene.quality >= this.steps - 1) return false;
    this.scene.quality++;
    this.skip = SETTLE;
    return true;
  }
}
