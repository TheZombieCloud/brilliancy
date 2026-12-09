// Maths, easing and colour helpers for the scene renderer.

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach: fraction of the remaining distance to cover this frame. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number) => t * t * t;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const easeOutElastic = (t: number) =>
  t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;

export type RGB = [number, number, number];

export function hex(color: string): RGB {
  const h = color.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function rgb(c: RGB, alpha = 1): string {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

export function rgba(color: string, alpha: number): string {
  return rgb(hex(color), alpha);
}

/** Interpolate through a list of [position, value] keys. */
export function keyed<T>(keys: [number, T][], x: number, blend: (a: T, b: T, t: number) => T): T {
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const t = (x - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
      return blend(keys[i - 1][1], keys[i][1], t);
    }
  }
  return keys[keys.length - 1][1];
}

/** Smooth 1D value noise in [0, 1]. */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hashUnit(i, seed);
  const b = hashUnit(i + 1, seed);
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

/** Stable pseudo-random value in [0, 1) for an integer. */
export function hashUnit(n: number, seed = 0): number {
  let h = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return [canvas, canvas.getContext('2d')!];
}

/** Everything a draw routine needs to know about the current frame. */
export interface View {
  ctx: CanvasRenderingContext2D;
  /** Canvas size in CSS pixels. */
  w: number;
  h: number;
  /** The part of the canvas the tower is framed in (the rest may sit under the board). */
  focus: { x: number; y: number; w: number; h: number };
  /** Screen x of the tower's centre line. */
  cx: number;
  /** Screen y at which world height `camY` is drawn. */
  anchorY: number;
  /** Pixels per floor. */
  u: number;
  /** World height (in floors) the camera is centred on. */
  camY: number;
  /** Seconds since the scene started. */
  t: number;
  /** Frame time in seconds. */
  dt: number;
  /** How much bigger than life the king is drawn: 1, or left out, is life size. */
  hero?: number;
}

export const sx = (v: View, wx: number) => v.cx + wx * v.u;
export const sy = (v: View, wy: number) => v.anchorY - (wy - v.camY) * v.u;

/** The outline colour of everything drawn with a pen: the king, the bird, the things on the wall. */
export const INK = '#2a2344';

/**
 * Draw in floor units with y pointing up, from a point given in world coordinates.
 * Remember to `ctx.restore()` afterwards.
 */
export function local(v: View, wx: number, wy: number, scale = 1): CanvasRenderingContext2D {
  const { ctx } = v;
  ctx.save();
  ctx.translate(sx(v, wx), sy(v, wy));
  ctx.scale(v.u * scale, -v.u * scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return ctx;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** A four-point sparkle. */
export function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  if (r <= 0.3) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.12, y - r * 0.12, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.12, y + r * 0.12, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.12, y - r * 0.12, x, y - r);
  ctx.fill();
  ctx.restore();
}
