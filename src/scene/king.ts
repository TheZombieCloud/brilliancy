// The king on the battlements. While things are calm he drinks his tea; a good move gets
// a toast; when the pawns get close he clutches the cup, and when they are nearly on him
// the cup goes over the side and he runs up and down with his arms in the air.
import { DEFAULT_LOOK } from '../shared/look.ts';
import type { BodyId, CapeId, CrownId, FlourishId, Look } from '../shared/look.ts';
import type { View } from './util.ts';
import { INK, TAU, clamp, damp, easeInOut, easeOutBack, easeOutCubic, keyed, lerp, roundRect, sy } from './util.ts';

export type KingMood = 'calm' | 'happy' | 'worried' | 'panic' | 'gone';

interface Pt {
  x: number;
  y: number;
}

/** Where his arms join the robe. Everything here is in king-heights, y up from his feet. */
const SHOULDER_L: Pt = { x: -0.19, y: 0.82 };
const SHOULDER_R: Pt = { x: 0.19, y: 0.82 };
const SIP_SECONDS = 1.5;
/** How long his flourish lasts when the run passes another player. */
export const FLOURISH_SECONDS = 1.4;
/** How long he takes to show off something he has just been given to wear. */
export const FITTING_SECONDS = 0.8;

/** What a body is painted with. */
export interface BodyPaint {
  /** Across the robe, left to right: shade, light, mid, shade. */
  robe: [string, string, string, string];
  /** His head: where the light falls, then the rest. */
  head: [string, string];
  sleeve: string;
  hand: string;
  /** His eyes and mouth, the glint in his eyes, and his cheeks. */
  face: string;
  glint: string;
  cheek: string;
  /** The same piece as a ghost: robe, then head. */
  ghost: [string, string];
}

/** The pieces he can be: turned from ivory, boxwood, jade, frosted glass, rosewood or ebony. */
export const BODY_COLORS: Record<BodyId, BodyPaint> = {
  ivory: {
    robe: ['#cfc3e2', '#fffaf0', '#efe6ee', '#bcb0d4'],
    head: ['#fffdf6', '#eadfee'],
    sleeve: '#efe6ee',
    hand: '#fffaf0',
    face: INK,
    glint: 'rgba(255,255,255,0.9)',
    cheek: 'rgba(240,120,150,0.4)',
    ghost: ['#f3eeff', '#fbf8ff'],
  },
  boxwood: {
    robe: ['#c08a4c', '#f8dca4', '#eec98c', '#b07a3e'],
    head: ['#fdeac0', '#eec98c'],
    sleeve: '#eec98c',
    hand: '#f8dca4',
    face: INK,
    glint: 'rgba(255,255,255,0.9)',
    cheek: 'rgba(226,96,96,0.42)',
    ghost: ['#f6e6c6', '#fbf0d8'],
  },
  jade: {
    robe: ['#4f9c80', '#c9f2df', '#a6e2c8', '#438a70'],
    head: ['#dcf8ea', '#a6e2c8'],
    sleeve: '#a6e2c8',
    hand: '#c9f2df',
    face: INK,
    glint: 'rgba(255,255,255,0.9)',
    cheek: 'rgba(240,120,150,0.42)',
    ghost: ['#d2f0e2', '#e2f8ee'],
  },
  frost: {
    robe: ['#6d97d8', '#d6e8ff', '#b4d0f7', '#5c86c8'],
    head: ['#e6f1ff', '#b4d0f7'],
    sleeve: '#b4d0f7',
    hand: '#d6e8ff',
    face: INK,
    glint: 'rgba(255,255,255,0.9)',
    cheek: 'rgba(240,120,150,0.4)',
    ghost: ['#cfe0fa', '#e0ecff'],
  },
  rosewood: {
    robe: ['#70282c', '#d2705c', '#b55347', '#5e2024'],
    head: ['#de8a72', '#b55347'],
    sleeve: '#b55347',
    hand: '#d2705c',
    face: INK,
    glint: 'rgba(255,240,230,0.85)',
    cheek: 'rgba(255,170,130,0.45)',
    ghost: ['#e2b2aa', '#edc8c0'],
  },
  ebony: {
    robe: ['#2b2444', '#6a5f92', '#51477a', '#241d3a'],
    head: ['#7d72a6', '#51477a'],
    sleeve: '#51477a',
    hand: '#6a5f92',
    face: '#fff3d6',
    glint: 'rgba(42,35,68,0.75)',
    cheek: 'rgba(255,140,170,0.42)',
    ghost: ['#aaa2cc', '#bcb5da'],
  },
};

/** Each cape's two colours: the fold in shadow, then the cloth in the light. */
export const CAPE_COLORS: Record<CapeId, [string, string]> = {
  rose: ['#8e2c6e', '#d6507c'],
  ember: ['#9c2f1d', '#ee6a3c'],
  saffron: ['#b3640f', '#f2b03a'],
  moss: ['#3b6a2e', '#86b84c'],
  sea: ['#15606c', '#2fa9a0'],
  sky: ['#2c4da6', '#6a96f2'],
};

/**
 * A crown, in king-heights, sitting on the top of his head (y = 1.33). `metal` is what it
 * is made of, `line` the pen it is outlined with.
 */
export function drawCrown(
  ctx: CanvasRenderingContext2D,
  kind: CrownId,
  metal: string | CanvasGradient,
  line: string,
  width = 0.04,
): void {
  ctx.strokeStyle = line;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';

  if (kind === 'paper') {
    // Cut out of yellow paper with a pair of scissors, and coloured in.
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.moveTo(-0.24, 1.31);
    ctx.lineTo(-0.255, 1.57);
    ctx.lineTo(-0.19, 1.46);
    ctx.lineTo(-0.125, 1.61);
    ctx.lineTo(-0.06, 1.47);
    ctx.lineTo(0.005, 1.6);
    ctx.lineTo(0.065, 1.46);
    ctx.lineTo(0.13, 1.62);
    ctx.lineTo(0.19, 1.47);
    ctx.lineTo(0.25, 1.56);
    ctx.lineTo(0.24, 1.31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (const [x, color] of [
      [-0.13, '#e0506c'],
      [0, '#2fa9a0'],
      [0.13, '#e0506c'],
    ] as [number, string][]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, 1.385, 0.03, 0, TAU);
      ctx.fill();
    }
    return;
  }

  ctx.fillStyle = metal;
  if (kind === 'pearls') {
    // Five points, a pearl on each.
    const tips: [number, number][] = [
      [-0.26, 1.6],
      [-0.13, 1.68],
      [0, 1.75],
      [0.13, 1.68],
      [0.26, 1.6],
    ];
    ctx.beginPath();
    ctx.moveTo(-0.21, 1.33);
    tips.forEach(([x, y], i) => {
      ctx.lineTo(x, y);
      if (i < tips.length - 1) ctx.lineTo(x + 0.065, 1.47);
    });
    ctx.lineTo(0.21, 1.33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fffaf0';
    ctx.lineWidth = width * 0.8;
    for (const [x, y] of tips) {
      ctx.beginPath();
      ctx.arc(x, y + 0.02, 0.038, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#ff7d9c';
    ctx.beginPath();
    ctx.arc(0, 1.4, 0.036, 0, TAU);
    ctx.fill();
    return;
  }

  // The king's cross.
  ctx.beginPath();
  ctx.moveTo(-0.21, 1.33);
  ctx.lineTo(-0.24, 1.6);
  ctx.lineTo(-0.11, 1.47);
  ctx.lineTo(0, 1.64);
  ctx.lineTo(0.11, 1.47);
  ctx.lineTo(0.24, 1.6);
  ctx.lineTo(0.21, 1.33);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(-0.03, 1.64, 0.06, 0.2);
  ctx.rect(-0.085, 1.72, 0.17, 0.055);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = metal;
  ctx.fillRect(-0.012, 1.655, 0.024, 0.17);
  ctx.fillRect(-0.068, 1.735, 0.136, 0.026);
  ctx.fillStyle = '#6ff3ff';
  ctx.beginPath();
  ctx.moveTo(0, 1.345);
  ctx.lineTo(0.045, 1.4);
  ctx.lineTo(0, 1.455);
  ctx.lineTo(-0.045, 1.4);
  ctx.closePath();
  ctx.fill();
}

// ───────────────────────────── how he moves ─────────────────────────────

type Eyes = 'open' | 'smile' | 'wink' | 'up' | 'shut';

/**
 * How he holds himself at one instant. His moods set his hands; a flourish, or trying
 * something on, is one of these for every moment it lasts, and takes over while it does.
 */
interface Pose {
  /** His top moves this far sideways for every king-height up. His feet stay put. */
  lean: number;
  /** The whole of him tips over, in radians (to the right when positive). */
  tilt: number;
  /** 1 as he is. More: taller and thinner. Less: squashed. */
  stretch: number;
  /** Floors off the deck. */
  hop: number;
  /** How far round he has turned, in radians: 0 facing us, π with his back to us. */
  spin: number;
  /** How far down he is in a bow, 0–1: his head comes down and towards us. */
  bowed: number;
  /** His head tips over, in radians (to the left when positive). */
  nod: number;
  /** How far his cape is flung out, 0–1. */
  flare: number;
  /** The crown: how far off his head it is, how far round it has tumbled, how crooked it sits. */
  crownUp: number;
  crownSpin: number;
  crownTilt: number;
  eyes: Eyes;
  grin: boolean;
  lookX: number;
  lookY: number;
  /** Where his hands go, or null to leave them to his mood. */
  left: Pt | null;
  right: Pt | null;
  cupTilt: number;
  /** How smartly his hands go there. */
  quick: number;
}

const still = (): Pose => ({
  lean: 0,
  tilt: 0,
  stretch: 1,
  hop: 0,
  spin: 0,
  bowed: 0,
  nod: 0,
  flare: 0,
  crownUp: 0,
  crownSpin: 0,
  crownTilt: 0,
  eyes: 'open',
  grin: false,
  lookX: 0,
  lookY: 0,
  left: null,
  right: null,
  cupTilt: 0,
  quick: 15,
});

/** 0 before `a`, 1 after `b`. */
const span = (p: number, a: number, b: number): number => clamp((p - a) / (b - a));
/** Up and back down again between `a` and `b`. */
const arc = (p: number, a: number, b: number): number => Math.sin(span(p, a, b) * Math.PI);
/** A wobble that starts at `at` and dies away. */
const wobble = (p: number, at: number, speed: number, fade: number): number =>
  p < at ? 0 : Math.sin((p - at) * speed) * Math.exp(-(p - at) * fade);
const between = (a: Pt, b: Pt, k: number): Pt => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

/** Where his hands are when nothing is going on: one at his side, one holding the cup. */
const AT_SIDE: Pt = { x: -0.41, y: 0.5 };
const WITH_CUP: Pt = { x: 0.38, y: 0.66 };
/** His head is a ball this big, and his hands are this far in front of his middle. */
const HEAD_R = 0.25;
const HAND_FORWARD = 0.2;
/** Where his cape hangs when he faces us: behind him, and this far round towards our left. */
const CAPE_REST = 1.08;

/**
 * His flourish, `p` of the way through (0–1). Each one winds up, goes, and settles: he
 * dips before he jumps and squashes when he lands, and his cape and crown come along late.
 */
function flourishPose(kind: FlourishId, p: number): Pose {
  const o = still();
  o.grin = true;
  o.quick = 30;
  if (kind === 'toast') {
    // A dip, then up on his toes with the cup as high as it will go.
    const up = easeOutBack(span(p, 0.12, 0.36), 2.2) * (1 - easeInOut(span(p, 0.78, 1)));
    o.stretch = 1 - 0.12 * arc(p, 0, 0.16) + 0.1 * arc(p, 0.12, 0.38) - 0.09 * arc(p, 0.42, 0.56);
    o.hop = 0.2 * arc(p, 0.12, 0.46) + 0.07 * arc(p, 0.52, 0.76);
    o.tilt = 0.05 * Math.sin(p * TAU * 2) * up;
    o.right = { x: 0.3 + 0.05 * up, y: 0.9 + 0.74 * up };
    o.left = { x: -0.36, y: 0.56 };
    o.cupTilt = -0.5 * up + 0.14 * wobble(p, 0.36, 38, 7);
    o.crownTilt = -0.1 * arc(p, 0.12, 0.42);
    o.eyes = up > 0.5 ? 'smile' : 'open';
  } else if (kind === 'twirl') {
    // He winds up, goes round twice with his cape flying, and lands with his arms out.
    o.spin = easeOutCubic(span(p, 0.14, 0.74)) * 2 * TAU;
    o.stretch = 1 - 0.1 * arc(p, 0, 0.18) + 0.08 * arc(p, 0.14, 0.5) - 0.14 * arc(p, 0.72, 0.84) + 0.04 * arc(p, 0.84, 1);
    o.hop = 0.24 * arc(p, 0.14, 0.72);
    o.tilt = 0.09 * arc(p, 0, 0.18);
    o.flare = arc(p, 0.1, 0.86);
    const landed = span(p, 0.72, 0.8) * (1 - span(p, 0.93, 1));
    o.left = { x: -0.58 + 0.08 * landed, y: 0.96 + 0.36 * landed };
    o.right = { x: 0.58 - 0.08 * landed, y: 0.98 + 0.36 * landed };
    o.eyes = landed > 0.5 ? 'smile' : 'open';
  } else if (kind === 'wave') {
    // Up on his toes, leaning out over the side they are on, one arm going like a flag.
    const up = easeOutBack(span(p, 0, 0.22)) * (1 - easeInOut(span(p, 0.8, 1)));
    const swing = Math.sin(p * TAU * 4.5);
    o.lean = -0.1 * up;
    o.tilt = -0.04 * up;
    o.stretch = 1 - 0.06 * arc(p, 0, 0.12) + 0.05 * up;
    o.hop = 0.05 * Math.abs(Math.sin(p * TAU * 3)) * up;
    o.left = between(AT_SIDE, { x: -0.5 + 0.17 * swing, y: 1.42 + 0.04 * Math.abs(swing) }, clamp(up));
    o.right = { x: 0.4, y: 0.62 };
    o.nod = (0.13 + 0.04 * swing) * up;
    o.lookX = -0.03 * up;
    o.lookY = -0.025 * up;
    o.eyes = p > 0.5 && p < 0.78 ? 'wink' : 'open';
    o.quick = 34;
  } else if (kind === 'bow') {
    // One hand to his middle, the tea held out of the way, and down he goes: far enough
    // that the crown slips. He comes up again a little too fast.
    const ready = easeOutCubic(span(p, 0, 0.18)) * (1 - easeInOut(span(p, 0.84, 1)));
    const down = easeInOut(span(p, 0.14, 0.4)) - easeOutBack(span(p, 0.62, 0.86), 1.6);
    o.bowed = clamp(down);
    o.stretch = 1 - 0.16 * down;
    o.lean = -0.05 * down;
    o.nod = 0.1 * clamp(down);
    o.left = between(AT_SIDE, { x: 0.04, y: 0.56 }, clamp(ready * 1.3));
    o.right = { x: 0.38 + 0.26 * ready, y: 0.66 + 0.2 * ready };
    o.cupTilt = -0.15 * ready;
    o.flare = 0.45 * ready;
    o.crownTilt = 0.24 * clamp(down) + 0.16 * wobble(p, 0.74, 40, 6);
    o.eyes = down > 0.3 ? 'shut' : p > 0.7 ? 'smile' : 'open';
    o.quick = 20;
  } else {
    // The crown goes up, turns over twice, and comes down where it belongs. The tea stays put.
    const fly = span(p, 0.2, 0.74);
    o.crownUp = 0.95 * 4 * fly * (1 - fly);
    o.crownSpin = fly < 1 ? fly * 2 * TAU : 0;
    o.crownTilt = 0.2 * wobble(p, 0.74, 38, 7);
    o.stretch = 1 - 0.1 * arc(p, 0, 0.18) + 0.07 * arc(p, 0.16, 0.5) - 0.13 * arc(p, 0.74, 0.86);
    o.hop = 0.1 * arc(p, 0.16, 0.42);
    const onCrown: Pt = { x: -0.2, y: 1.5 };
    const flung: Pt = { x: -0.3, y: 1.74 };
    const waiting: Pt = { x: -0.5, y: 1.42 };
    o.left = keyed<Pt>(
      [
        [0.03, AT_SIDE],
        [0.16, onCrown],
        [0.25, flung],
        [0.36, waiting],
        [0.68, waiting],
        [0.76, onCrown],
        [0.86, onCrown],
        [1, AT_SIDE],
      ],
      p,
      between,
    );
    o.right = { x: 0.4, y: 0.62 };
    o.eyes = fly > 0 && fly < 1 ? 'up' : p >= 0.74 ? 'smile' : 'open';
    o.lookY = fly > 0 && fly < 1 ? 0.03 : 0;
    o.quick = 34;
  }
  return o;
}

/** What he can be given to try on, in the sheet where he is dressed. */
export type Fitting = 'body' | 'cape' | 'crown';

/** Trying something on, `q` of the way through (0–1). */
function fittingPose(part: Fitting, q: number): Pose {
  const o = still();
  o.grin = true;
  if (part === 'cape') {
    // He swishes it out and has a look at it.
    o.flare = 0.9 * arc(q, 0, 0.78);
    o.hop = 0.07 * arc(q, 0.05, 0.5);
    o.stretch = 1 + 0.05 * arc(q, 0.05, 0.4) - 0.05 * arc(q, 0.45, 0.62);
    o.lookX = -0.035 * arc(q, 0, 0.85);
    o.nod = 0.1 * arc(q, 0, 0.85);
  } else if (part === 'crown') {
    // It drops on from above, bounces once, and sits.
    o.crownUp = 0.8 * Math.abs(Math.cos(q * Math.PI * 2.5)) * (1 - q) ** 2;
    o.stretch = 1 - 0.09 * arc(q, 0.2, 0.36) - 0.04 * arc(q, 0.6, 0.72);
    o.crownTilt = 0.18 * wobble(q, 0.2, 30, 5);
    o.eyes = q < 0.2 ? 'up' : 'smile';
    o.lookY = q < 0.2 ? 0.03 : 0;
  } else {
    // A turn on the spot. The new colour comes round with him.
    o.spin = easeInOut(span(q, 0, 0.85)) * TAU;
    o.hop = 0.12 * arc(q, 0, 0.6);
    o.stretch = 1 + 0.08 * arc(q, 0, 0.4) - 0.1 * arc(q, 0.64, 0.86);
    o.flare = 0.7 * arc(q, 0, 0.85);
    o.eyes = q > 0.7 ? 'smile' : 'open';
  }
  return o;
}

/** A four-point twinkle, in king-heights. */
function twinkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1): void {
  if (r <= 0.004 || alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.quadraticCurveTo(x + r * 0.14, y + r * 0.14, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.14, y - r * 0.14, x, y - r);
  ctx.quadraticCurveTo(x - r * 0.14, y - r * 0.14, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.14, y + r * 0.14, x, y + r);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export class King {
  mood: KingMood = 'calm';
  /** His body, cape and crown, and what he does when the run passes somebody. */
  look: Look = DEFAULT_LOOK;

  private flourishKind: FlourishId | null = null;
  private flourishStart = -10;
  private fitPart: Fitting | null = null;
  private fitStart = -10;
  /** The body he is drawn in. It follows `look`: at once, or as he turns round in a fitting. */
  private worn: BodyId = DEFAULT_LOOK.body;
  private pose: Pose = still();
  private jumpStart = -10;
  private jumpPower = 0;
  private jumpSpin = false;
  private nextBlink = 2;
  private blinkUntil = 0;
  /** 0 looking ahead, 1 looking down at the storm. */
  private gaze = 0;
  /** How hard he is pacing, 0–1. */
  private pace = 0;
  private left: Pt = { ...AT_SIDE };
  private right: Pt = { ...WITH_CUP };
  private holding = true;
  private cupSize = 1;
  private cupTilt = 0;
  private calmFor = 0;
  private sipAt = 3.5;
  /** How far the cup is raised to his mouth, 0–1. */
  private sip = 0;

  reset(t: number): void {
    this.mood = 'calm';
    this.jumpStart = -10;
    this.flourishStart = -10;
    this.fitStart = -10;
    this.holding = true;
    this.cupSize = 1;
    this.calmFor = 0;
    this.sipAt = t + 2.5;
    this.sip = 0;
    this.pace = 0;
  }

  jump(power: number, spin: boolean, t: number): void {
    this.jumpStart = t;
    this.jumpPower = power;
    this.jumpSpin = spin;
  }

  /** The run has passed another player: he marks it in his own way. */
  flourish(kind: FlourishId, t: number): void {
    this.flourishKind = kind;
    this.flourishStart = t;
    this.fitStart = -10;
  }

  /** He has been handed something new to wear, and shows it off. (`look` already has it.) */
  fit(part: Fitting, t: number): void {
    this.fitPart = part;
    this.fitStart = t;
    this.flourishStart = -10;
  }

  /** How far through his flourish he is (0–1), or -1 when he is not in one. */
  private flourishing(t: number): number {
    const p = (t - this.flourishStart) / FLOURISH_SECONDS;
    return this.flourishKind && p >= 0 && p < 1 && this.mood !== 'panic' && this.mood !== 'gone' ? p : -1;
  }

  /** The same for something he is trying on. */
  private fitting(t: number): number {
    const q = (t - this.fitStart) / FITTING_SECONDS;
    return this.fitPart && q >= 0 && q < 1 && this.mood !== 'panic' && this.mood !== 'gone' ? q : -1;
  }

  /** How far he is from the middle of the battlements right now (floor units). */
  offset(t: number): number {
    return Math.sin(t * 6.4) * 0.5 * this.pace;
  }

  /** Advance the animation. Returns true on the frame he lets go of his tea. */
  update(v: View): boolean {
    const { t, dt } = v;
    const mood = this.mood;
    if (t > this.nextBlink) {
      this.blinkUntil = t + 0.12;
      this.nextBlink = t + 1.6 + Math.random() * 3.5;
    }
    const scared = mood === 'worried' || mood === 'panic';
    this.gaze += ((scared ? 1 : 0) - this.gaze) * damp(6, dt);
    this.pace += ((mood === 'panic' ? 1 : 0) - this.pace) * damp(5, dt);

    // Tea. It goes flying when he panics and he pours another once things settle.
    let threw = false;
    this.calmFor = mood === 'calm' || mood === 'happy' ? this.calmFor + dt : 0;
    if (this.holding && mood === 'panic') {
      this.holding = false;
      threw = true;
    } else if (!this.holding && this.calmFor > 1.6) {
      this.holding = true;
      this.sipAt = t + 3;
    }
    this.cupSize += ((this.holding ? 1 : 0) - this.cupSize) * damp(this.holding ? 7 : 40, dt);

    const fp = this.flourishing(t);
    const fq = this.fitting(t);
    const pose = fp >= 0 && this.flourishKind ? flourishPose(this.flourishKind, fp) : fq >= 0 && this.fitPart ? fittingPose(this.fitPart, fq) : still();
    this.pose = pose;
    const busy = fp >= 0 || fq >= 0;
    // A new body comes round as he turns to show it (see draw). Otherwise it is simply on.
    const turning = fq >= 0 && this.fitPart === 'body';
    if (this.worn !== this.look.body && (!turning || pose.spin >= Math.PI)) this.worn = this.look.body;

    let raise = 0;
    if (mood === 'calm' && this.holding && !busy) {
      const p = (t - this.sipAt) / SIP_SECONDS;
      if (p >= 1) this.sipAt = t + 4 + Math.random() * 5;
      else if (p > 0) raise = p < 0.22 ? p / 0.22 : p > 0.8 ? (1 - p) / 0.2 : 1;
    } else {
      this.sipAt = Math.max(this.sipAt, t + 2.2);
    }
    this.sip += (raise - this.sip) * damp(16, dt);

    // Where his hands want to be.
    let l: Pt;
    let r: Pt;
    let tilt = 0;
    if (mood === 'happy') {
      // A toast.
      l = { x: -0.5, y: 1.2 + Math.sin(t * 11) * 0.05 };
      r = { x: 0.48, y: 1.26 + Math.sin(t * 11 + 1) * 0.03 };
      tilt = -0.3;
    } else if (mood === 'worried') {
      // Both hands round the cup, and the cup rattling.
      const j = Math.sin(t * 34) * 0.014;
      l = { x: 0.0 + j, y: 0.68 };
      r = { x: 0.15 + j, y: 0.7 - j };
      tilt = Math.sin(t * 34) * 0.16;
    } else if (mood === 'panic') {
      const a = t * 15;
      l = { x: -0.46 + Math.sin(a) * 0.09, y: 1.3 + Math.cos(a) * 0.13 };
      r = { x: 0.46 - Math.sin(a) * 0.09, y: 1.3 - Math.cos(a) * 0.13 };
    } else {
      l = { x: AT_SIDE.x, y: AT_SIDE.y + Math.sin(t * 2.4) * 0.012 };
      r = { x: lerp(WITH_CUP.x, 0.16, this.sip), y: lerp(WITH_CUP.y, 0.98, this.sip) };
      tilt = this.sip * 0.85;
    }
    // A flourish takes over his arms while it lasts.
    if (pose.left) l = pose.left;
    if (pose.right) {
      r = pose.right;
      tilt = pose.cupTilt;
    }
    const k = damp(mood === 'panic' ? 40 : pose.quick, dt);
    this.left.x += (l.x - this.left.x) * k;
    this.left.y += (l.y - this.left.y) * k;
    this.right.x += (r.x - this.right.x) * k;
    this.right.y += (r.y - this.right.y) * k;
    this.cupTilt += (tilt - this.cupTilt) * damp(pose.right ? 24 : 14, dt);
    return threw;
  }

  draw(v: View, cx: number, deck: number): void {
    const { ctx, t } = v;
    const mood = this.mood;
    const pose = this.pose;
    const s = v.u * 0.98 * (v.hero ?? 1);
    const jt = t - this.jumpStart;
    const dur = 0.42 + this.jumpPower * 0.22;
    let lift = 0;
    let squash = 1;
    let spin = 0;
    if (jt >= 0 && jt < dur) {
      const p = jt / dur;
      lift = this.jumpPower * 4 * p * (1 - p);
      squash = 1 + Math.sin(p * Math.PI) * 0.12;
      if (this.jumpSpin) spin = p * TAU;
    } else if (jt >= dur && jt < dur + 0.18) {
      squash = 1 - Math.sin(((jt - dur) / 0.18) * Math.PI) * 0.16;
    } else {
      squash = 1 + Math.sin(t * 2.4) * 0.018; // breathing
    }
    squash *= pose.stretch;
    const panic = mood === 'panic';
    const worried = mood === 'worried';
    const tremble = panic ? Math.sin(t * 46) * s * 0.02 : worried ? Math.sin(t * 30) * s * 0.008 : 0;
    // Pacing: a quick shuffle from one end of the battlements to the other.
    const run = this.offset(t) * v.u;
    const heading = Math.cos(t * 6.4) * this.pace;
    const step = this.pace * Math.abs(Math.sin(t * 19)) * 0.07;
    const x = cx + run + tremble;
    const y = sy(v, deck + lift + step + pose.hop);

    ctx.save();
    ctx.translate(x, y);
    if (spin) {
      ctx.translate(0, -s * 0.85);
      ctx.rotate(spin);
      ctx.translate(0, s * 0.85);
    }
    ctx.rotate(heading * 0.1 + pose.tilt);
    ctx.scale(s, -s); // king-heights, y up from here on
    // He leans from his feet, and is squashed or stretched about them.
    ctx.transform(1, 0, pose.lean, 1, 0, 0);
    ctx.scale(1 / Math.sqrt(squash), squash);
    ctx.lineJoin = 'round';
    this.figure(ctx, t, pose, BODY_COLORS[this.worn], heading);
    if (this.worn !== this.look.body) {
      // Part of the way round in a new body: the side of him coming into view is the new one.
      ctx.save();
      ctx.beginPath();
      ctx.rect(-3, -1, 3 - 0.8 * Math.cos(pose.spin), 6);
      ctx.clip();
      this.figure(ctx, t, pose, BODY_COLORS[this.look.body], heading);
      ctx.restore();
    }
    ctx.restore();

    // What flies off him in a flourish, or as he tries something on.
    const fp = this.flourishing(t);
    const fq = this.fitting(t);
    if (fp >= 0 || fq >= 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, -s);
      ctx.lineCap = 'round';
      if (fp >= 0 && this.flourishKind) this.flourishMarks(ctx, this.flourishKind, fp);
      else if (this.fitPart) this.fittingMarks(ctx, this.fitPart, fq);
      ctx.restore();
    }

    // Beads of sweat when the storm is close.
    if (worried || panic) {
      const rate = panic ? 2.4 : 1.3;
      for (let k = 0; k < (panic ? 3 : 2); k++) {
        const p = (t * rate + k * 0.4) % 1;
        const side = k % 2 ? 1 : -1;
        const dx = side * (0.3 + p * 0.42) * s;
        const dy = -(1.25 + Math.sin(p * Math.PI) * 0.3 - p * 0.35) * s;
        ctx.fillStyle = `rgba(150,220,255,${((1 - p) * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(x + dx, y + dy, s * 0.035, s * 0.055, side * 0.5, 0, TAU);
        ctx.fill();
      }
    }
  }

  /**
   * All of him, in king-heights, in the body `paint`. He is a turned piece, the same all
   * the way round: when he turns, his outline stays as it is, and what is on him (his face,
   * his arms, his cape) goes round.
   */
  private figure(ctx: CanvasRenderingContext2D, t: number, pose: Pose, paint: BodyPaint, heading: number): void {
    const cos = Math.cos(pose.spin);
    const sin = Math.sin(pose.spin);
    /** A point on him, `forward` of his middle: where it shows, and whether it is on our side of him. */
    const turned = (p: Pt, forward: number): Pt & { near: boolean } => ({
      x: p.x * cos + forward * sin,
      y: p.y,
      near: forward * cos - p.x * sin >= 0,
    });
    const arms = [
      { from: turned(SHOULDER_L, 0), to: turned(this.left, HAND_FORWARD), side: -1, cup: false },
      { from: turned(SHOULDER_R, 0), to: turned(this.right, HAND_FORWARD), side: 1, cup: true },
    ];
    const steaming = this.mood === 'calm' && this.sip < 0.15 && pose.right === null;
    /** His arms on our side of him, or the ones on the far side. The cup is in his right hand. */
    const limbs = (near: boolean): void => {
      for (const { from, to, side, cup } of arms) {
        if (to.near !== near) continue;
        this.arm(ctx, from, to, cos < 0 ? -side : side, paint.sleeve);
        if (cup && this.cupSize > 0.03) this.cup(ctx, t, to, steaming);
        this.hand(ctx, to, paint.hand);
      }
    };

    // His cape is pinned at the back of his neck. Facing us it hangs behind him, off to our
    // left; it goes round with him, and with his back to us it is on our side of him.
    const capeAt = pose.spin + CAPE_REST;
    const capeNear = Math.cos(capeAt) < 0;
    const capeSide = -Math.sin(capeAt);
    if (!capeNear) this.cape(ctx, t, capeSide, pose.flare, false);
    limbs(false);

    // Robe.
    const robe = ctx.createLinearGradient(-0.46, 0, 0.46, 0);
    robe.addColorStop(0, paint.robe[0]);
    robe.addColorStop(0.36, paint.robe[1]);
    robe.addColorStop(0.7, paint.robe[2]);
    robe.addColorStop(1, paint.robe[3]);
    ctx.fillStyle = robe;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(-0.46, 0);
    ctx.bezierCurveTo(-0.46, 0.44, -0.2, 0.56, -0.2, 0.93);
    ctx.lineTo(0.2, 0.93);
    ctx.bezierCurveTo(0.2, 0.56, 0.46, 0.44, 0.46, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gold hem and collar, with the cape between them when it is down his back.
    ctx.fillStyle = '#f2b63a';
    roundRect(ctx, -0.5, -0.02, 1, 0.15, 0.07);
    ctx.fill();
    ctx.stroke();
    if (capeNear) this.cape(ctx, t, capeSide, pose.flare, true);
    ctx.fillStyle = '#f2b63a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.ellipse(0, 0.93, 0.27, 0.085, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // His head tips from the neck, and everything on it goes along. In a bow it comes down
    // and towards us.
    ctx.save();
    ctx.translate(0, 0.93 - 0.2 * pose.bowed);
    ctx.rotate(pose.nod);
    ctx.scale(1 + 0.05 * pose.bowed, 1 + 0.05 * pose.bowed);
    ctx.translate(0, -0.93);
    const head = ctx.createRadialGradient(-0.08, 1.2, 0.02, 0, 1.14, 0.26);
    head.addColorStop(0, paint.head[0]);
    head.addColorStop(1, paint.head[1]);
    ctx.fillStyle = head;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.arc(0, 1.14, HEAD_R, 0, TAU);
    ctx.fill();
    ctx.stroke();
    this.face(ctx, t, pose, paint, heading);

    // His crown. It sits a touch crooked (the paper one more than a touch), and can leave his head.
    ctx.save();
    ctx.translate(0, 1.33 + pose.crownUp - 0.03 * pose.bowed);
    ctx.rotate((this.look.crown === 'paper' ? -0.14 : -0.07) + (this.mood === 'panic' ? Math.sin(t * 19) * 0.08 : 0) + pose.crownTilt);
    if (pose.crownSpin) {
      // Turning over in the air, about its own middle.
      ctx.translate(0, 0.2);
      ctx.rotate(pose.crownSpin);
      ctx.translate(0, -0.2);
    }
    ctx.translate(0, -1.33);
    const gold = ctx.createLinearGradient(-0.22, 0, 0.22, 0);
    gold.addColorStop(0, '#d98e1c');
    gold.addColorStop(0.4, '#ffe58a');
    gold.addColorStop(1, '#e09a22');
    drawCrown(ctx, this.look.crown, gold, INK);
    ctx.restore();
    ctx.restore();

    limbs(true);
  }

  /**
   * His cape. `side` is where it hangs: -1 out to our left, 1 out to our right, 0 straight
   * down. `near`: it is on our side of him, down his back.
   */
  private cape(ctx: CanvasRenderingContext2D, t: number, side: number, flare: number, near: boolean): void {
    const wave = Math.sin(t * (4.4 + 5 * flare)) * (0.07 + 0.05 * flare);
    const wave2 = Math.sin(t * (3.1 + 4 * flare) + 1) * (0.05 + 0.04 * flare);
    const [dark, light] = CAPE_COLORS[this.look.cape];
    const out = Math.abs(side);
    // The middle of its hem, and half of how wide the hem is.
    const reach = side * (0.34 + 0.46 * flare);
    const half = 0.36 + 0.06 * flare;
    const lift = 0.05 + 0.3 * flare * out;
    // Its two bottom corners. Flung out, the one further from him flies higher.
    const lx = reach - half + wave2;
    const rx = reach + half - wave2 * (near ? 1 : 0.3);
    const ly = lift + (side < 0 ? 0.2 * flare * out : 0);
    const ry = lift + (side > 0 ? 0.2 * flare * out : 0) + 0.02;
    const cloth = ctx.createLinearGradient(lx, 0, rx, 0);
    cloth.addColorStop(0, side <= 0 ? dark : light);
    cloth.addColorStop(1, side <= 0 ? light : dark);
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.moveTo(-0.18, 0.9);
    ctx.bezierCurveTo(-0.18 + (lx + 0.18) * 0.67, 0.78 + 0.1 * flare * out, lx + (lx + 0.18) * 0.125 + wave, 0.4 + ly * 0.8, lx, ly);
    ctx.quadraticCurveTo((lx + rx) / 2, Math.min(ly, ry) + 0.05 + wave * 0.4, rx, ry);
    ctx.bezierCurveTo(rx + (rx - 0.18) * 0.125 - wave, 0.4 + ry * 0.8, 0.18 + (rx - 0.18) * 0.67, 0.78 + 0.1 * flare * out, 0.18, 0.9);
    ctx.closePath();
    ctx.fill();
    if (near) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.045;
      ctx.stroke();
    }
  }

  /**
   * His face. He glances down at the storm when it gets close, and shuts his eyes to drink.
   * Each part of it sits somewhere round his head and goes round with it.
   */
  private face(ctx: CanvasRenderingContext2D, t: number, pose: Pose, paint: BodyPaint, heading: number): void {
    const mood = this.mood;
    const panic = mood === 'panic';
    const worried = mood === 'worried';
    // In a bow he looks at the floor: the whole of his face is lower on his head.
    const drop = -0.07 * pose.bowed;
    const lookY = -this.gaze * 0.045 + pose.lookY + drop;
    const lookX = heading * 0.04 + pose.lookX;
    /** Something `x` across his face: where it shows now, and how wide. Null when it is round the back. */
    const place = (x: number): { x: number; wide: number } | null => {
      const rest = Math.asin(x / HEAD_R);
      const towards = Math.cos(rest + pose.spin);
      return towards > 0.1 ? { x: HEAD_R * Math.sin(rest + pose.spin), wide: towards / Math.cos(rest) } : null;
    };
    const blinking = t < this.blinkUntil || this.sip > 0.5 || pose.eyes === 'shut';
    const eyeH = (panic ? 0.062 : pose.eyes === 'up' ? 0.058 : 0.05) * (blinking ? 0.15 : 1);
    ctx.lineCap = 'round';
    [-0.095, 0.095].forEach((across, i) => {
      const at = place(across);
      if (!at) return;
      const ex = at.x + lookX;
      // Shut in a smile: an arch. A wink is one of those.
      if (pose.eyes === 'smile' || (pose.eyes === 'wink' && i === 1)) {
        ctx.save();
        ctx.translate(ex, 1.135 + lookY);
        ctx.scale(at.wide, 1);
        ctx.strokeStyle = paint.face;
        ctx.lineWidth = 0.034;
        ctx.beginPath();
        ctx.arc(0, 0, 0.042, Math.PI * 0.14, Math.PI * 0.86);
        ctx.stroke();
        ctx.restore();
        return;
      }
      ctx.fillStyle = paint.face;
      ctx.beginPath();
      ctx.ellipse(ex, 1.155 + lookY, 0.036 * at.wide, eyeH, 0, 0, TAU);
      ctx.fill();
      if (!blinking) {
        ctx.fillStyle = paint.glint;
        ctx.beginPath();
        ctx.arc(ex + 0.01 * at.wide, 1.172 + lookY, 0.012 * at.wide, 0, TAU);
        ctx.fill();
      }
    });
    ctx.fillStyle = paint.cheek;
    for (const across of [-0.172, 0.172]) {
      const at = place(across);
      if (!at) continue;
      ctx.beginPath();
      ctx.ellipse(at.x, 1.085 + drop, 0.04 * Math.min(1, at.wide), 0.04, 0, 0, TAU);
      ctx.fill();
    }
    const middle = place(0);
    if (!middle) return;
    ctx.save();
    ctx.translate(middle.x, drop);
    ctx.scale(middle.wide, 1);
    ctx.strokeStyle = paint.face;
    ctx.fillStyle = paint.face;
    ctx.lineWidth = 0.032;
    ctx.beginPath();
    if (mood === 'happy' || pose.grin) {
      ctx.arc(0, 1.075, 0.075, Math.PI, TAU);
      ctx.closePath();
      ctx.fill();
    } else if (panic) {
      ctx.ellipse(lookX, 1.035, 0.045, 0.06, 0, 0, TAU);
      ctx.fill();
    } else if (worried) {
      ctx.moveTo(-0.06, 1.04);
      ctx.quadraticCurveTo(0, 1.07, 0.06, 1.04);
      ctx.stroke();
    } else {
      ctx.arc(0, 1.08, 0.055, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    if (worried || panic) {
      // Raised brows.
      ctx.beginPath();
      ctx.moveTo(-0.15, 1.235);
      ctx.lineTo(-0.06, 1.265);
      ctx.moveTo(0.15, 1.235);
      ctx.lineTo(0.06, 1.265);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The little things that go with each flourish: spilt tea, a swish of air, dust, stars. */
  private flourishMarks(ctx: CanvasRenderingContext2D, kind: FlourishId, p: number): void {
    const GOLD = '#ffe58a';
    const PALE = '#fff8e0';
    if (kind === 'toast') {
      // A glint off the cup at the top, and a few drops that did not stay in it.
      twinkle(ctx, 0.37, 1.9, 0.13 * arc(p, 0.3, 0.62), PALE);
      for (let k = 0; k < 3; k++) {
        const d = span(p, 0.33 + k * 0.03, 0.8);
        if (d <= 0 || d >= 1) continue;
        const dx = (k - 1) * 0.3 + 0.08;
        ctx.globalAlpha = 1 - d;
        ctx.fillStyle = '#c98a4a';
        ctx.beginPath();
        ctx.ellipse(0.34 + dx * d, 1.8 + 0.5 * d - 1.5 * d * d, 0.022, 0.032, 0, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'twirl') {
      // The air he stirs up going round, and the dust where he comes down.
      const going = arc(p, 0.16, 0.74);
      if (going > 0.02) {
        const round = easeOutCubic(span(p, 0.14, 0.74)) * 2 * TAU;
        ctx.strokeStyle = PALE;
        ctx.lineWidth = 0.034;
        for (let k = 0; k < 2; k++) {
          ctx.globalAlpha = 0.6 * going;
          ctx.beginPath();
          ctx.ellipse(0, 0.5 + k * 0.5, 0.74 - k * 0.14, 0.15, 0, round + k * 2.4, round + k * 2.4 + 1.5);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      const d = span(p, 0.72, 0.98);
      if (d > 0 && d < 1) {
        ctx.fillStyle = '#ece6f8';
        for (const side of [-1, 1]) {
          ctx.globalAlpha = 0.75 * (1 - d);
          ctx.beginPath();
          ctx.arc(side * (0.5 + 0.34 * d), 0.07 + 0.12 * d, 0.06 + 0.07 * d, 0, TAU);
          ctx.arc(side * (0.62 + 0.4 * d), 0.04 + 0.05 * d, 0.04 + 0.05 * d, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      twinkle(ctx, -0.62, 1.5, 0.09 * arc(p, 0.76, 1), GOLD);
      twinkle(ctx, 0.66, 1.56, 0.07 * arc(p, 0.8, 1), PALE);
    } else if (kind === 'wave') {
      // The air on either side of his hand as it goes back and forth.
      const up = arc(p, 0.04, 0.9);
      const swing = Math.sin(p * TAU * 4.5);
      ctx.strokeStyle = PALE;
      ctx.lineWidth = 0.03;
      for (const side of [-1, 1]) {
        ctx.globalAlpha = 0.75 * up * clamp(swing * side);
        ctx.beginPath();
        ctx.arc(-0.66 + side * 0.3, 1.5, 0.12, side > 0 ? -0.9 : Math.PI - 0.9, side > 0 ? 0.9 : Math.PI + 0.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-0.66 + side * 0.38, 1.5, 0.2, side > 0 ? -0.5 : Math.PI - 0.5, side > 0 ? 0.5 : Math.PI + 0.5);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'bow') {
      // A glint or two as he comes back up.
      twinkle(ctx, 0.5, 1.66, 0.1 * arc(p, 0.74, 1), GOLD);
      twinkle(ctx, -0.46, 1.4, 0.07 * arc(p, 0.8, 1), PALE);
    } else {
      // The crown lands: stars off it.
      const d = span(p, 0.74, 1);
      if (d > 0 && d < 1) {
        for (let k = 0; k < 5; k++) {
          const a = 0.35 + (k * Math.PI) / 5.2;
          twinkle(ctx, Math.cos(a) * (0.3 + 0.46 * d), 1.62 + Math.sin(a) * (0.16 + 0.4 * d), 0.085 * (1 - d) + 0.01, k % 2 ? PALE : GOLD, 1 - d * d);
        }
      }
    }
  }

  /** The same, for something he is trying on. */
  private fittingMarks(ctx: CanvasRenderingContext2D, part: Fitting, q: number): void {
    if (part === 'crown') {
      const d = span(q, 0.2, 0.75);
      if (d > 0 && d < 1) {
        twinkle(ctx, -0.34 - 0.2 * d, 1.62 + 0.2 * d, 0.1 * (1 - d), '#ffe58a');
        twinkle(ctx, 0.36 + 0.2 * d, 1.7 + 0.16 * d, 0.08 * (1 - d), '#fff8e0');
      }
    } else if (part === 'body') {
      // A ring of stars opening out as he comes round.
      const d = span(q, 0.05, 0.85);
      if (d > 0 && d < 1) {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU + d * 1.2;
          twinkle(ctx, Math.cos(a) * (0.42 + 0.4 * d), 0.8 + Math.sin(a) * (0.5 + 0.34 * d), 0.08 * (1 - d) + 0.008, k % 2 ? '#fff8e0' : '#ffe58a', 1 - d * d);
        }
      }
    } else {
      const d = span(q, 0.1, 0.8);
      if (d > 0 && d < 1) {
        twinkle(ctx, -0.95 - 0.1 * d, 0.7 + 0.2 * d, 0.09 * (1 - d), CAPE_COLORS[this.look.cape][1]);
        twinkle(ctx, -0.74, 1.02 + 0.2 * d, 0.07 * (1 - d), '#fff8e0');
      }
    }
  }

  /** A sleeve from the shoulder to wherever the hand is. */
  private arm(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, side: number, sleeve: string): void {
    // The elbow sticks out a little, more when the arm is folded.
    const reach = Math.hypot(to.x - from.x, to.y - from.y);
    const bend = Math.max(0, 0.42 - reach) * 0.5 + 0.03;
    const mx = (from.x + to.x) / 2 + side * bend;
    const my = (from.y + to.y) / 2 - bend * 0.8;
    ctx.lineCap = 'round';
    for (const [width, color] of [
      [0.135, INK],
      [0.07, sleeve],
    ] as [number, string][]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(mx, my, to.x, to.y);
      ctx.stroke();
    }
  }

  private hand(ctx: CanvasRenderingContext2D, at: Pt, color: string): void {
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.034;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 0.07, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  private cup(ctx: CanvasRenderingContext2D, t: number, at: Pt, steaming: boolean): void {
    ctx.save();
    ctx.translate(at.x - 0.02, at.y + 0.03);
    ctx.rotate(this.cupTilt);
    ctx.scale(this.cupSize, this.cupSize);
    // Handle first, so the cup sits over where it joins.
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0.1, 0.1, 0.045, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath();
    ctx.moveTo(-0.11, 0.17);
    ctx.lineTo(0.11, 0.17);
    ctx.quadraticCurveTo(0.11, 0.03, 0.05, 0.02);
    ctx.lineTo(-0.05, 0.02);
    ctx.quadraticCurveTo(-0.11, 0.03, -0.11, 0.17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // A stripe round the cup to go with his cape, and the tea.
    ctx.strokeStyle = CAPE_COLORS[this.look.cape][1];
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.moveTo(-0.095, 0.095);
    ctx.lineTo(0.095, 0.095);
    ctx.stroke();
    ctx.fillStyle = '#9a5a2c';
    ctx.beginPath();
    ctx.ellipse(0, 0.168, 0.085, 0.018, 0, 0, TAU);
    ctx.fill();
    if (steaming) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 0.022;
      for (let k = 0; k < 2; k++) {
        const p = (t * 0.55 + k * 0.5) % 1;
        const x0 = (k ? 0.035 : -0.035) + Math.sin(t * 2 + k * 2) * 0.012;
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.75;
        ctx.beginPath();
        ctx.moveTo(x0, 0.2 + p * 0.16);
        ctx.quadraticCurveTo(x0 + 0.04, 0.25 + p * 0.16, x0, 0.3 + p * 0.16);
        ctx.quadraticCurveTo(x0 - 0.04, 0.35 + p * 0.16, x0, 0.4 + p * 0.16);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
