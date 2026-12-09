// The scene: camera, draw order, and the choreography for every kind of move.
// The game tells it what happened (floors gained, a blunder, the storm's height) and it
// decides how that looks.
import type { GradeId } from '../shared/config.ts';
import { DEFAULT_LOOK } from '../shared/look.ts';
import type { Look } from '../shared/look.ts';
import { Fx } from './fx.ts';
import { GHOST_H } from './ghost.ts';
import { CAPE_COLORS, FLOURISH_SECONDS } from './king.ts';
import { Sky } from './sky.ts';
import { CROWN_H, DECK_Y, TOWER_HW, drawGlow } from './sprites.ts';
import type { FloorKind } from './sprites.ts';
import { Storm } from './storm.ts';
import { GHOST_X, Tower } from './tower.ts';
import type { Rival } from './tower.ts';
import type { View } from './util.ts';
import { clamp, damp, hashUnit, lerp, makeCanvas, smoothstep } from './util.ts';

export type { FloorKind } from './sprites.ts';

export interface SceneInput {
  /** Height of the storm, in floors (the game's own number). */
  storm: number;
  /** A run is in progress: the storm is live and the king reacts to it. */
  playing: boolean;
  /**
   * On a close-up (see Scene.closeUp), how many px at the top of the scene something else
   * has: the title, on the title screen. Left out, it is the room the readouts take.
   */
  top?: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Resolution steps, as a share of full: a device that drops frames is moved down one at a time. */
const QUALITY = [1, 0.75, 0.6, 0.5];
/** Seconds the storm stays over the top of the rook before it settles and the pawns show on the battlements. */
const TAKEN_AFTER = 1.5;
/**
 * The game counts the storm against the rook's top floor, but the king stands on the
 * battlements above that floor. So the storm is drawn this much higher than the game's
 * number: the leading pawns come over the top of the wall at the very moment the game
 * says they have him, and never while there still looks to be room.
 */
const REACH = CROWN_H;
/**
 * The most floors below the top that the picture ever shows. With a lead bigger than
 * this the pawns drop out of the bottom of it. It is set so that a plain best move played
 * with the pawns at their usual distance (the leash) keeps them just in the picture.
 */
const FAR_VIEW = 16;
/**
 * The same picture on a close-up (see Scene.closeUp). `top`: px kept at the top of the
 * scene for the readouts (the king stands just under them and jumps up among them).
 * `head`: floors of room above the top of the rook, for the battlements, the king and
 * his jump. `tail`, `least` and `most`: how many floors under the top are shown while
 * the pawns are near, as so many below where they have got to, and no fewer or more than
 * that. `far`: the most that is ever shown, in place of FAR_VIEW. With a lead bigger
 * than that the pawns are out of the picture, and the readout says how far down they are.
 * `king`: how much bigger than life the king is drawn.
 */
const CLOSE = { top: 30, head: 3.9, tail: 1.1, least: 3.2, most: 5.4, far: 6, king: 1.5 };

/** A tile of paper grain: fine speckle, lighter and darker, with a few stray fibres. */
function buildGrain(): HTMLCanvasElement {
  const size = 200;
  const [canvas, g] = makeCanvas(size, size);
  const image = g.createImageData(size, size);
  const data = image.data;
  for (let i = 0; i < size * size; i++) {
    const n = hashUnit(i, 811);
    const light = n > 0.5;
    const strength = Math.pow(Math.abs(n - 0.5) * 2, 1.6);
    data[i * 4] = light ? 255 : 14;
    data[i * 4 + 1] = light ? 246 : 8;
    data[i * 4 + 2] = light ? 226 : 34;
    data[i * 4 + 3] = Math.round(strength * (light ? 16 : 22));
  }
  g.putImageData(image, 0, 0);
  g.lineCap = 'round';
  for (let k = 0; k < 46; k++) {
    const x = hashUnit(k, 812) * size;
    const y = hashUnit(k, 813) * size;
    const a = hashUnit(k, 814) * Math.PI;
    const len = 3 + hashUnit(k, 815) * 9;
    g.strokeStyle = hashUnit(k, 816) > 0.5 ? 'rgba(255,246,226,0.07)' : 'rgba(14,8,34,0.08)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  return canvas;
}

export class Scene {
  readonly tower = new Tower();
  readonly fx = new Fx();
  readonly sky = new Sky();
  readonly storm = new Storm();

  /** A floor has just been laid: `step` counts up within the current batch (for rising notes). */
  onFloor: (kind: FloorKind, step: number) => void = () => {};

  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private focus: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private t = 0;
  private camY = 6;
  private u = 28;
  /** `closeUp` as it is on screen. */
  private close = 0;
  /** The px kept at the top of the scene on a close-up. */
  private closeTop = CLOSE.top;
  private stormVis = 0;
  private stormOverride: number | null = null;
  private hold = 0;
  private zoomPunch = 0;
  private batchStep = 0;
  private emberDebt = 0;
  private happyUntil = 0;
  /** The king owes a flourish: he gives it once the floors have stopped landing. */
  private flourishDue = false;
  private timers: { at: number; fn: () => void }[] = [];
  private vignette: HTMLCanvasElement | null = null;
  private dangerVignette: HTMLCanvasElement | null = null;
  private snapCamera = true;
  private grain: CanvasPattern | null = null;
  private visible: Rect[] | null = null;
  /** Index into QUALITY: how much of the full resolution the canvas is drawn at. */
  private step = 0;

  private canvas: HTMLCanvasElement;

  /**
   * 0 to 1: how far the picture closes in on the top of the rook. The game sets it on a
   * phone held upright, where the board has most of the screen and the scene is a strip
   * above it. Framed there as on a big screen, the king, the rook and the pawns all come
   * out too small to see. So it shows fewer floors, each drawn bigger, lets the pawns
   * drop out of the bottom of the picture sooner, and draws the king a size up.
   */
  closeUp = 0;

  /**
   * Px to a floor, when whoever owns the scene has worked it out for itself. The post in
   * the feed does: the rook has a narrow column of its own there and has to fill it. Left
   * null, the scene sizes a floor from its frame and from how far down the pawns are.
   */
  unit: number | null = null;
  /** How much bigger than life the king is drawn when the picture is not a close-up. */
  kingSize = 1;
  /** There is no room beside the rook, so what a move earns is written over the king's head. */
  overhead = false;

  /** The sharpest the canvas is drawn at, in device pixels per CSS pixel. (dev/brand.ts draws its pictures sharper.) */
  static maxDpr = 2;
  /** Whether the paper grain goes over the picture. (dev/brand.ts leaves it off the banner, where it makes the file too heavy for Reddit.) */
  static paper = true;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.grain = Scene.paper ? this.ctx.createPattern(buildGrain(), 'repeat') : null;

    // When the king loses his nerve, his tea goes over the battlements.
    this.tower.onTea = (x, y) => {
      this.fx.emit({ x, y, vx: 3.2, vy: 6.5, gravity: 16, max: 2.2, size: 0.2, shape: 'cup', spin: 9 });
      for (let k = 0; k < 6; k++) {
        this.fx.emit({
          x,
          y,
          vx: 1 + Math.random() * 3.5,
          vy: 3 + Math.random() * 5,
          gravity: 15,
          max: 0.7 + Math.random() * 0.5,
          size: 0.035 + Math.random() * 0.03,
          color: '#b97a45',
          shape: 'dot',
        });
      }
    };
  }

  /**
   * Size the canvas (CSS pixels) and say which part of it the tower should be framed in.
   * `visible` lists the parts of the canvas that can be seen at all; nothing is drawn
   * outside them (the rest is behind the board).
   */
  resize(cssW: number, cssH: number, focus: Rect, visible: Rect[] | null = null): void {
    this.dpr = Math.min(Scene.maxDpr, window.devicePixelRatio || 1) * QUALITY[this.step];
    this.w = Math.max(1, cssW);
    this.h = Math.max(1, cssH);
    this.focus = focus;
    this.visible = visible;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.vignette = this.buildVignette('8,4,22', 0.62);
    this.dangerVignette = this.buildVignette('255,40,90', 0.6);
    this.snapCamera = true;
  }

  /** How many resolution steps there are. */
  static readonly qualitySteps = QUALITY.length;

  /**
   * The resolution step the scene is drawn at: 0 is full, each step up is coarser. For a
   * device that cannot keep up; the picture gets softer, nothing else changes.
   */
  get quality(): number {
    return this.step;
  }

  set quality(step: number) {
    const next = clamp(Math.round(step), 0, QUALITY.length - 1);
    if (next === this.step) return;
    this.step = next;
    const snap = this.snapCamera;
    this.resize(this.w, this.h, this.focus, this.visible);
    this.snapCamera = snap;
  }

  private buildVignette(color: string, strength: number): HTMLCanvasElement {
    const [c, g] = makeCanvas(96, 96);
    const grad = g.createRadialGradient(48, 44, 22, 48, 48, 70);
    grad.addColorStop(0, `rgba(${color},0)`);
    grad.addColorStop(1, `rgba(${color},${strength})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    return c;
  }

  /** Start over: a fresh rook of `height` floors with the storm at `storm`. */
  reset(height: number, storm: number): void {
    this.tower.reset(height, this.t);
    this.fx.clear();
    this.stormVis = storm + REACH;
    this.stormOverride = null;
    this.timers = [];
    this.storm.excite = 0;
    this.storm.stun = 0;
    this.hold = 0;
    this.happyUntil = 0;
    this.flourishDue = false;
    this.snapCamera = true;
  }

  /** How the player's king is turned out. */
  get look(): Look {
    return this.tower.look;
  }

  set look(look: Look) {
    this.tower.look = look;
  }

  private later(seconds: number, fn: () => void): void {
    this.timers.push({ at: this.t + seconds, fn });
  }

  get reducedMotion(): boolean {
    return this.fx.calm;
  }

  set reducedMotion(value: boolean) {
    this.fx.calm = value;
  }

  // ───────────────────────────── events from the game ─────────────────────────────

  /** New floors, laid one after another. Quality floors first, rarity floors on top. */
  addFloors(kinds: FloorKind[]): void {
    if (!kinds.length) return;
    this.batchStep = 0;
    const spacing = clamp(0.62 / kinds.length, 0.055, 0.13);
    this.tower.enqueue(kinds, this.t + 0.12, spacing);
  }

  /** The celebration (or commiseration) for a move. `stone`/`gold` are the floors it earned. */
  celebrate(grade: GradeId, stone: number, gold: number): void {
    const top = this.tower.topY(this.t);
    const deck = top + DECK_Y;
    const fx = this.fx;
    const label = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '+0');

    // The score, in the order it was earned: strength first, then rarity. The numbers ride
    // up with the top of the tower as the floors go on. They go either side of the rook,
    // or over the king's head where there is no room beside it.
    const strengthColor = stone > 1 ? '#fff6e6' : stone === 1 ? '#e8c468' : stone === 0 ? '#f59a4a' : '#ff5470';
    const beside = this.overhead ? (gold > 0 ? 1 : 0) : 2.9;
    const up = this.overhead ? 3.2 : 0.5;
    fx.popup(-beside, up, label(stone), strengthColor, stone >= 6 ? 0.95 : 0.8, 0.05);
    if (gold > 0) fx.popup(beside, up, `+${gold}`, grade === 'brilliant' ? '#6ff3ff' : '#ffd166', 1.0, 0.42, 1.45);

    switch (grade) {
      case 'brilliant': {
        this.hold = 0.1;
        this.zoomPunch = 0.08;
        this.happyUntil = this.t + 2.6;
        fx.flash('#c8fbff', 0.62, 1.9);
        fx.shake(0.5);
        fx.godRays(deck + 1.1, '#8ff3ff', 2.6);
        fx.beam(0, top, '#7af5ff', 2.6, 1.6);
        fx.ring(0, deck, 14, '#7af5ff', 0.95, 0.22);
        this.later(0.16, () => fx.ring(0, deck, 11, '#b9a4ff', 0.9, 0.16));
        this.later(0.34, () => fx.ring(0, deck, 8, '#ffffff', 0.8, 0.1));
        fx.burst(0, deck + 1.3, 46, {
          colors: ['#7af5ff', '#b9a4ff', '#ffffff'],
          shape: 'spark',
          speed: [4, 13],
          size: [0.06, 0.12],
          life: [0.5, 1.1],
          gravity: 3,
          drag: 0.2,
          glow: true,
        });
        for (let k = 0; k < 3; k++) {
          this.later(0.12 + k * 0.22, () =>
            fx.burst(0, this.tower.deckY(this.t) + 1.4, 28, {
              colors: ['#7af5ff', '#b9a4ff', '#ffffff', '#ffd166'],
              shape: 'diamond',
              speed: [2, 8.5],
              size: [0.08, 0.18],
              life: [1.5, 2.8],
              gravity: 6.5,
              drag: 0.32,
              up: 5.5,
            }),
          );
        }
        this.sky.flare = 1;
        for (let k = 0; k < 4; k++) this.later(0.2 + k * 0.28, () => this.sky.shootingStar(this.view(0)));
        this.tower.jump(1.3, true, this.t + 0.1);
        break;
      }
      case 'great': {
        this.zoomPunch = 0.045;
        this.happyUntil = this.t + 2;
        fx.flash('#fff0b8', 0.34, 2.6);
        fx.shake(0.28);
        fx.beam(0, top, '#ffd166', 1.7, 1.15);
        fx.ring(0, deck, 11, '#ffd166', 0.85, 0.18);
        this.later(0.18, () => fx.ring(0, deck, 7.5, '#fff3c4', 0.7, 0.1));
        fx.burst(0, deck + 1.2, 34, {
          colors: ['#ffd166', '#fff3c4', '#ff9f43'],
          shape: 'star',
          speed: [2, 8],
          size: [0.09, 0.18],
          life: [1, 2],
          gravity: 7,
          drag: 0.35,
          up: 5,
        });
        fx.burst(0, deck + 1.2, 22, {
          colors: ['#ffe9a6', '#ffffff'],
          shape: 'spark',
          speed: [4, 10],
          life: [0.4, 0.9],
          gravity: 3,
          drag: 0.25,
          glow: true,
        });
        this.sky.flare = 0.55;
        this.later(0.3, () => this.sky.shootingStar(this.view(0)));
        this.tower.jump(0.95, false, this.t + 0.06);
        break;
      }
      case 'best': {
        this.happyUntil = this.t + 1.4;
        this.zoomPunch = 0.02;
        fx.flash('#b8ffd0', 0.14, 3.5);
        fx.ring(0, deck, 8, '#5fe08a', 0.7, 0.14);
        fx.burst(0, deck + 1.1, 18, {
          colors: ['#5fe08a', '#d6ffe3', '#ffffff'],
          shape: 'star',
          speed: [2, 6.5],
          size: [0.07, 0.14],
          life: [0.8, 1.5],
          gravity: 7,
          drag: 0.35,
          up: 4,
        });
        this.tower.jump(0.62, false, this.t + 0.04);
        break;
      }
      case 'excellent': {
        this.happyUntil = this.t + 1.1;
        fx.ring(0, deck, 5.5, '#8fdc9f', 0.6, 0.1);
        fx.burst(0, deck + 1, 10, {
          colors: ['#8fdc9f', '#e6fff0'],
          shape: 'dot',
          speed: [2, 5],
          size: [0.04, 0.08],
          life: [0.6, 1.1],
          gravity: 6,
          up: 3.5,
          glow: true,
        });
        this.tower.jump(0.42, false, this.t + 0.04);
        break;
      }
      case 'good': {
        this.tower.jump(0.26, false, this.t + 0.04);
        break;
      }
      case 'inaccuracy': {
        fx.burst(0, deck + 0.2, 8, {
          colors: ['#b7a7c9', '#8f84a8'],
          shape: 'smoke',
          speed: [0.5, 1.6],
          size: [0.16, 0.3],
          life: [0.6, 1],
          gravity: -0.6,
          spread: 2.4,
        });
        break;
      }
      case 'mistake':
      case 'miss': {
        fx.flash('#ff9a4a', 0.16, 3);
        fx.shake(0.3);
        break;
      }
      case 'blunder': {
        fx.flash('#ff3355', 0.4, 2.2);
        fx.shake(0.85);
        break;
      }
    }
  }

  /** Floors break off the top of the tower. */
  loseFloors(count: number): void {
    const before = this.tower.floors.length;
    const removed = this.tower.crumble(count);
    for (let i = 0; i < removed; i++) {
      const y = before - i - 0.5;
      this.fx.burst(0, y, 16, {
        colors: ['#ece5f3', '#bfb4d4', '#8f84a8', '#6a6190'],
        shape: 'chunk',
        speed: [2, 7.5],
        size: [0.1, 0.24],
        life: [0.9, 1.7],
        gravity: 15,
        drag: 0.6,
        up: 3,
        spread: TOWER_HW * 2,
      });
      this.fx.burst(0, y, 8, {
        colors: ['#cbbfe0', '#a79bc4'],
        shape: 'smoke',
        speed: [0.6, 2.2],
        size: [0.22, 0.44],
        life: [0.7, 1.2],
        gravity: -0.8,
        spread: TOWER_HW * 2,
      });
    }
    this.storm.strike((Math.random() - 0.5) * 1.6, this.stormVis, 1, true, this.tower.topY(this.t) + CROWN_H);
    this.storm.excite = 1;
  }

  /** The storm lurches upward (after a mistake or blunder). */
  surge(): void {
    this.storm.excite = Math.max(this.storm.excite, 0.8);
    this.storm.strike((Math.random() > 0.5 ? 1 : -1) * (2 + Math.random() * 2.5), this.stormVis, 0.9, false);
  }

  /** A brilliancy blasts the storm back down the tower. */
  knockback(stunSeconds: number): void {
    this.storm.stun = stunSeconds;
    const y = this.stormVis;
    this.fx.ring(0, y - 0.4, 12, '#ffffff', 0.7, 0.16, 0.3, 1.2);
    for (let k = 0; k < 14; k++) {
      const side = k % 2 ? 1 : -1;
      this.fx.emit({
        x: side * (0.3 + Math.random() * 2.6),
        y: y - 0.4,
        vx: side * (2.5 + Math.random() * 5.5),
        vy: 3 + Math.random() * 5.5,
        gravity: 17,
        drag: 0.75,
        max: 1.3 + Math.random() * 0.5,
        size: 0.85 + Math.random() * 0.3,
        shape: 'pawn',
        rot: Math.random() * 6,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  /**
   * The run has just gone past another player. Their king is knocked out of the air where
   * it hung, and once the floors are down the player's own king marks the occasion.
   */
  passed(rival: Rival): void {
    const y = rival.floor + GHOST_H * 0.5;
    this.tower.tumble(rival, this.t);
    this.fx.burst(GHOST_X, y, 6, {
      colors: ['#f3eeff', '#cfc6ea'],
      shape: 'smoke',
      speed: [0.5, 1.8],
      size: [0.14, 0.26],
      life: [0.4, 0.8],
      gravity: -0.6,
    });
    this.fx.burst(GHOST_X, y, 5, {
      colors: [CAPE_COLORS[(rival.look ?? DEFAULT_LOOK).cape][1], '#fff6e6'],
      shape: 'star',
      speed: [2, 5],
      size: [0.06, 0.11],
      life: [0.5, 0.9],
      gravity: 7,
      up: 2.5,
    });
    this.flourishDue = true;
  }

  /** The king's own flourish, with a handful of confetti in his colours. */
  flourish(): void {
    if (this.tower.mood === 'gone') return;
    this.tower.flourish(this.t);
    this.happyUntil = Math.max(this.happyUntil, this.t + FLOURISH_SECONDS + 0.15);
    const [dark, light] = CAPE_COLORS[this.tower.look.cape];
    this.fx.burst(0, this.tower.deckY(this.t) + 1.3, 16, {
      colors: [light, dark, '#fff6e6'],
      shape: 'diamond',
      speed: [2, 6.5],
      size: [0.07, 0.13],
      life: [0.9, 1.6],
      gravity: 6.5,
      drag: 0.35,
      up: 4.5,
    });
  }

  /**
   * A word beside the rook as a run starts: whether this one counts. (To its left, a few
   * floors down: the flag is on the right, and the readouts are over the king's head.)
   */
  announce(text: string, gold: boolean): void {
    this.fx.popup(-4.8, -3.2, text, gold ? '#ffd166' : '#fff4dc', 0.95, 0.4, 2.8);
  }

  /** New personal best: the pennant turns gold. */
  record(): void {
    this.tower.recordFlag = true;
    const deck = this.tower.deckY(this.t);
    this.fx.popup(0, 3.5, 'New best!', '#ffd166', 0.72, 0.2, 1.9);
    this.fx.burst(1.9, deck + 2.6, 16, {
      colors: ['#ffd166', '#fff3c4'],
      shape: 'star',
      speed: [1.5, 5],
      size: [0.06, 0.12],
      life: [0.8, 1.4],
      gravity: 6,
      up: 3,
    });
  }

  /** The pawns are over the battlements: they have the king. */
  caught(): void {
    const deck = this.tower.deckY(this.t);
    this.tower.mood = 'gone';
    // They were at the top of the wall already. Now they go over it.
    this.stormOverride = this.tower.topY(this.t) + REACH + 0.9;
    this.storm.excite = 1.5;
    this.fx.shake(1);
    this.fx.flash('#2a0b3a', 0.75, 0.9);
    // The crown goes flying.
    this.fx.emit({
      x: 0,
      y: deck + 1.5,
      vx: 1.8,
      vy: 9.5,
      gravity: 13,
      max: 2.4,
      size: 0.62,
      shape: 'crown',
      spin: 7,
    });
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1;
      this.fx.emit({
        x: side * Math.random() * 1.8,
        y: deck - 0.3,
        vx: side * (0.5 + Math.random() * 3),
        vy: 4 + Math.random() * 6,
        gravity: 15,
        max: 1.5 + Math.random() * 0.6,
        size: 0.9,
        shape: 'pawn',
        rot: Math.random() * 6,
        spin: (Math.random() - 0.5) * 10,
      });
    }
    for (let k = 0; k < 3; k++) {
      this.later(k * 0.28, () =>
        this.storm.strike((Math.random() - 0.5) * 3, this.stormVis, 1, true, this.tower.topY(this.t) + CROWN_H + 1),
      );
    }
    // Then the storm settles round the top of the rook, which is theirs now: pawns up on
    // the battlements, their flag on the pole. The tower stays in the picture.
    this.tower.takenAt = this.t + TAKEN_AFTER;
    this.later(TAKEN_AFTER, () => {
      this.stormOverride = this.tower.topY(this.t) - 3.4;
      this.storm.excite = 0.5;
    });
  }

  // ───────────────────────────── frame ─────────────────────────────

  private view(dt: number): View {
    const f = this.focus;
    // Framed wide, the top of the rook is at one height. Close up, it is as near the top
    // of the scene as leaves room for the king, however big a floor is drawn.
    const anchorY = f.y + lerp(f.h * 0.42, this.closeTop + CLOSE.head * this.u, this.close);
    return {
      ctx: this.ctx,
      w: this.w,
      h: this.h,
      focus: f,
      cx: f.x + f.w / 2,
      anchorY,
      u: this.u * (1 + this.zoomPunch),
      camY: this.camY,
      t: this.t,
      dt,
      hero: lerp(this.kingSize, CLOSE.king, this.close),
    };
  }

  frame(realDt: number, input: SceneInput): void {
    // Hit-stop: the biggest moments freeze for a beat before everything lets go.
    let dt = realDt;
    if (this.hold > 0) {
      this.hold -= realDt;
      dt = realDt * 0.04;
    }
    this.t += dt;
    this.zoomPunch = Math.max(0, this.zoomPunch - dt * 0.14 - this.zoomPunch * dt * 2.2);

    this.timers = this.timers.filter((timer) => {
      if (this.t < timer.at) return true;
      timer.fn();
      return false;
    });

    // The storm on screen eases toward the game's number, so knockbacks and surges read as motion.
    const stormTarget = this.stormOverride ?? input.storm + REACH;
    this.stormVis += (stormTarget - this.stormVis) * damp(this.stormOverride !== null ? 3.2 : 9, dt);

    // What is left between the highest pawn and the top of the battlements: the game's gap, as drawn.
    const top = this.tower.topY(this.t);
    const gap = top + REACH - this.stormVis;
    const danger = input.playing ? 1 - smoothstep(1.2, 5.5, gap) : 0;

    // Camera: follow the top of the rook; pull in tight as the storm closes, and pull
    // back when a lead opens, so the pawns can be seen falling behind.
    const f = this.focus;
    const closeTop = input.top ?? CLOSE.top;
    if (this.snapCamera) {
      this.close = this.closeUp;
      this.closeTop = closeTop;
    } else {
      this.close += (this.closeUp - this.close) * damp(2.2, dt);
      this.closeTop += (closeTop - this.closeTop) * damp(2.2, dt);
    }
    const c = this.close;
    const near = clamp(gap + lerp(2.6, CLOSE.tail, c), lerp(6.4, CLOSE.least, c), lerp(10.8, CLOSE.most, c));
    const below = Math.max(near, Math.min(gap - REACH + 1.8, lerp(FAR_VIEW, CLOSE.far, c)));
    // Wide: the top of the rook is 42% of the way down, and a floor is as big as fits
    // both above it (under the readouts) and below. Close up: all the height there is
    // goes to the floors shown.
    const wide = Math.min((f.h * 0.58) / below, (f.h * 0.42 - 50) / 3.5);
    const tight = (f.h - this.closeTop) / (CLOSE.head + below);
    const uTarget = this.unit ?? Math.min(lerp(wide, tight, c), 92);
    if (this.snapCamera) {
      this.camY = top;
      this.u = Math.max(8, uTarget);
      this.snapCamera = false;
    } else {
      this.camY += (top - this.camY) * damp(5.5, dt);
      this.u += (Math.max(8, uTarget) - this.u) * damp(2.2, dt);
    }

    const v = this.view(dt);

    // Floors that appeared this frame kick up dust and ring out.
    for (const landed of this.tower.update(v)) {
      const y = landed.index + 0.15;
      for (const side of [-1, 1]) {
        this.fx.burst(side * TOWER_HW, y, 3, {
          colors: landed.kind === 'gold' ? ['#ffe9a6', '#ffd166'] : landed.kind === 'diamond' ? ['#d8fbff', '#9fe6ff'] : ['#e6ddf0', '#b9aed0'],
          shape: 'smoke',
          speed: [0.4, 1.6],
          size: [0.12, 0.24],
          life: [0.4, 0.8],
          gravity: -0.5,
        });
      }
      if (landed.kind !== 'stone') {
        this.fx.burst(0, y + 0.3, landed.kind === 'diamond' ? 9 : 6, {
          colors: landed.kind === 'diamond' ? ['#7af5ff', '#ffffff', '#b9a4ff'] : ['#ffd166', '#fff3c4'],
          shape: 'spark',
          speed: [2.5, 7],
          size: [0.05, 0.09],
          life: [0.35, 0.8],
          gravity: 4,
          drag: 0.3,
          glow: true,
          spread: TOWER_HW * 2,
        });
      }
      this.onFloor(landed.kind, this.batchStep++);
    }
    if (this.flourishDue && !this.tower.pending) {
      this.flourishDue = false;
      this.later(0.12, () => this.flourish());
    }

    if (this.tower.mood !== 'gone') {
      if (this.t < this.happyUntil) this.tower.mood = 'happy';
      else if (!input.playing) this.tower.mood = 'calm';
      else this.tower.mood = gap < 1.7 ? 'panic' : gap < 3.8 ? 'worried' : 'calm';
    }

    this.storm.update(v, this.stormVis, danger, true);

    // Embers drift up out of the storm.
    const span = this.w / v.u;
    this.emberDebt += dt * span * 0.9;
    while (this.emberDebt >= 1) {
      this.emberDebt -= 1;
      const wx = (Math.random() * this.w - v.cx) / v.u;
      this.fx.emit({
        x: wx,
        y: this.storm.crest(wx, this.stormVis, this.t) + 0.5 + Math.random() * 0.5,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 0.7 + Math.random() * 1.5,
        gravity: -0.2,
        drag: 0.8,
        max: 1.3 + Math.random() * 1.5,
        size: 0.03 + Math.random() * 0.045,
        color: ['#ff7a5c', '#ff4da6', '#b77bff', '#ffb35c'][Math.floor(Math.random() * 4)],
        shape: 'dot',
        glow: true,
      });
    }
    this.fx.update(dt);
    this.fx.deckY = this.tower.deckY(this.t);

    // ── draw ──
    const ctx = this.ctx;
    const [shakeX, shakeY] = this.fx.shakeOffset(v);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    if (this.visible) {
      // Paint only what can be seen: the part behind the board is skipped altogether.
      ctx.beginPath();
      for (const r of this.visible) ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);

    this.sky.drawBack(v);
    this.fx.drawBehind(v);
    this.storm.drawBack(v, this.stormVis);
    this.tower.draw(v, this.stormVis);
    this.sky.drawFront(v);
    this.storm.drawFront(v, this.stormVis, danger);
    this.fx.drawFront(v);
    ctx.restore();

    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, this.w, this.h);
    if (danger > 0.02 && this.dangerVignette) {
      // The edges of the screen throb red as the pawns close in.
      const pulse = 0.55 + 0.45 * Math.sin(this.t * (4 + danger * 5));
      ctx.globalAlpha = danger * 0.55 * pulse;
      ctx.drawImage(this.dangerVignette, 0, 0, this.w, this.h);
      ctx.globalAlpha = 1;
    }
    this.fx.drawOverlay(v);
    // A faint glow where the king stands keeps him readable against any sky.
    if (this.tower.mood === 'happy') drawGlow(ctx, '#fff3c4', v.cx, v.anchorY - (DECK_Y + 1) * v.u, v.u * 2.2, 0.12);

    // Paper grain over the whole picture, so the flat colour has some tooth to it.
    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    ctx.restore();
  }

  /** How far the highest pawn is from the top of the battlements, as drawn. */
  get shownGap(): number {
    return this.tower.topY(this.t) + REACH - this.stormVis;
  }
}
