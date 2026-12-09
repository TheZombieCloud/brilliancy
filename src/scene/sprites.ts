// Artwork that is drawn once to an off-screen canvas and then stamped every frame:
// tower floors, the rook's crown, storm pawns, clouds and glows. Everything is vector
// drawing code — there are no image files — so it stays crisp at any size.
import { TAU, hashUnit, makeCanvas, rgba } from './util.ts';

export type FloorKind = 'stone' | 'gold' | 'diamond';

/** Half-width of the tower body, in floor heights. */
export const TOWER_HW = 1.55;
/** Half-width of the rook's crown. */
export const CROWN_HW = 2.02;
/** Height of the crown above the last floor. */
export const CROWN_H = 1.42;
/** Height above the last floor at which the king stands. */
export const DECK_Y = 0.9;
/** Sprite resolution: pixels per floor height. */
const PX = 72;

const cache = new Map<string, HTMLCanvasElement>();

function cached(key: string, build: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    c = build();
    cache.set(key, c);
  }
  return c;
}

// ───────────────────────────── lighting ─────────────────────────────
// Each floor is lit for the altitude it sits at: warm dusk near the ground, cool
// moonlight high up. Four baked levels; the renderer cross-fades neighbours.

export const LIGHT_LEVELS = 4;
const LIGHT: { tint: string; alpha: number; rim: string; rimAlpha: number }[] = [
  { tint: '#ff9a7a', alpha: 0.1, rim: '#ffd0b0', rimAlpha: 0.22 },
  { tint: '#2c2874', alpha: 0.22, rim: '#d9c9ff', rimAlpha: 0.16 },
  { tint: '#1b2264', alpha: 0.4, rim: '#c6d6ff', rimAlpha: 0.22 },
  { tint: '#121850', alpha: 0.52, rim: '#bfe6ff', rimAlpha: 0.28 },
];

function applyLight(g: CanvasRenderingContext2D, w: number, h: number, level: number, strength: number): void {
  const L = LIGHT[level];
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = rgba(L.tint, L.alpha * strength);
  g.fillRect(0, 0, w, h);
  // Rim light down one side: the low sun at dusk, the moon at night.
  const rim = g.createLinearGradient(0, 0, w, 0);
  if (level === 0) {
    rim.addColorStop(0.7, rgba(L.rim, 0));
    rim.addColorStop(0.96, rgba(L.rim, L.rimAlpha));
    rim.addColorStop(1, rgba(L.rim, 0));
  } else {
    rim.addColorStop(0, rgba(L.rim, 0));
    rim.addColorStop(0.05, rgba(L.rim, L.rimAlpha));
    rim.addColorStop(0.28, rgba(L.rim, 0));
  }
  g.fillStyle = rim;
  g.fillRect(0, 0, w, h);
  g.restore();
}

// ───────────────────────────── tower floors ─────────────────────────────

const STONE_STOPS: [number, string][] = [
  [0, '#6a6190'],
  [0.09, '#9a8fb8'],
  [0.33, '#ece5f3'],
  [0.56, '#d4cae2'],
  [0.82, '#978cb5'],
  [1, '#615883'],
];
const GOLD_STOPS: [number, string][] = [
  [0, '#7d4d0c'],
  [0.1, '#c98a1e'],
  [0.33, '#fff3b4'],
  [0.56, '#f7c148'],
  [0.82, '#c7831a'],
  [1, '#75470a'],
];
const DIAMOND_STOPS: [number, string][] = [
  [0, '#3157c9'],
  [0.1, '#56a8f0'],
  [0.33, '#f3feff'],
  [0.56, '#9fe6ff'],
  [0.82, '#7c7fe6'],
  [1, '#4a3bb0'],
];

function cylinder(g: CanvasRenderingContext2D, x0: number, x1: number, stops: [number, string][]): CanvasGradient {
  const grad = g.createLinearGradient(x0, 0, x1, 0);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  return grad;
}

/** x position across a cylinder face for an angle in [-1, 1] (edge to edge): bricks narrow toward the sides. */
const wrap = (a: number, w: number) => w / 2 + Math.sin((a * Math.PI) / 2) * (w / 2);

function archPath(g: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number): void {
  const r = w / 2;
  g.beginPath();
  g.moveTo(cx - r, base);
  g.lineTo(cx - r, base - h + r);
  g.arc(cx, base - h + r, r, Math.PI, 0);
  g.lineTo(cx + r, base);
  g.closePath();
}

function drawWindow(g: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number, lit: boolean): void {
  archPath(g, cx, base, w + 9, h + 6);
  g.fillStyle = 'rgba(64,48,104,0.55)';
  g.fill();
  archPath(g, cx, base - 1, w + 4, h + 2);
  g.fillStyle = '#f4eef9';
  g.fill();
  archPath(g, cx, base - 2, w, h - 1);
  if (lit) {
    const grad = g.createLinearGradient(0, base - h, 0, base);
    grad.addColorStop(0, '#fff6c2');
    grad.addColorStop(0.55, '#ffc35a');
    grad.addColorStop(1, '#f58a3c');
    g.fillStyle = grad;
  } else {
    g.fillStyle = '#2a1f4d';
  }
  g.fill();
  g.strokeStyle = lit ? 'rgba(120,60,30,0.65)' : 'rgba(120,105,170,0.5)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx, base - h + 2);
  g.lineTo(cx, base - 2);
  g.moveTo(cx - w / 2, base - h * 0.42);
  g.lineTo(cx + w / 2, base - h * 0.42);
  g.stroke();
}

/** Where a floor's window sits (in floor units from the centre line), or null. Used for the live glow. */
export function floorWindow(variant: number): { x: number; lit: boolean } | null {
  if (variant === 3) return { x: 0, lit: true };
  if (variant === 4) return { x: -0.62, lit: true };
  if (variant === 5) return { x: 0.55, lit: false };
  return null;
}

export const STONE_VARIANTS = 7;

function buildFloor(kind: FloorKind, variant: number, level: number): HTMLCanvasElement {
  const w = Math.round(TOWER_HW * 2 * PX);
  const h = PX;
  const [canvas, g] = makeCanvas(w, h);
  const stops = kind === 'gold' ? GOLD_STOPS : kind === 'diamond' ? DIAMOND_STOPS : STONE_STOPS;
  g.fillStyle = cylinder(g, 0, w, stops);
  g.fillRect(0, 0, w, h);
  const seed = variant * 31 + (kind === 'gold' ? 500 : kind === 'diamond' ? 900 : 0);

  if (kind === 'diamond') {
    // Facets: a band of triangles that catch the light, like a cut gem.
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a0 = -1 + (2 * i) / n;
      const a1 = -1 + (2 * (i + 1)) / n;
      const x0 = wrap(a0, w);
      const x1 = wrap(a1, w);
      const xm = (x0 + x1) / 2;
      g.beginPath();
      g.moveTo(x0, 0);
      g.lineTo(x1, 0);
      g.lineTo(xm, h * 0.52);
      g.closePath();
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.34)' : 'rgba(40,60,190,0.16)';
      g.fill();
      g.beginPath();
      g.moveTo(x0, h);
      g.lineTo(x1, h);
      g.lineTo(xm, h * 0.52);
      g.closePath();
      g.fillStyle = i % 2 ? 'rgba(50,40,180,0.2)' : 'rgba(255,255,255,0.24)';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0, 0);
      g.lineTo(xm, h * 0.52);
      g.lineTo(x0, h);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(0, 0, w, 2.5);
    g.fillStyle = 'rgba(40,40,150,0.4)';
    g.fillRect(0, h - 2.5, w, 2.5);
  } else {
    // Two courses of bricks, staggered, wrapped around the cylinder — laid by hand, so the
    // courses are not quite the same height and no joint is quite straight.
    const rows = 2;
    const perRow = 7;
    const mortar = kind === 'gold' ? 'rgba(110,62,6,0.5)' : 'rgba(62,48,104,0.38)';
    const split = h / 2 + (hashUnit(seed, 41) - 0.5) * 5;
    const bounds = [0, split, h];
    g.lineCap = 'round';
    /** A line from left to right that wanders a little above and below `y`. */
    const course = (y: number, key: number, amp: number) => {
      g.beginPath();
      g.moveTo(0, y + (hashUnit(seed, key) - 0.5) * amp);
      const steps = 9;
      for (let k = 1; k <= steps; k++) g.lineTo((k / steps) * w, y + (hashUnit(seed + k, key) - 0.5) * amp);
    };
    for (let r = 0; r < rows; r++) {
      const y0 = bounds[r];
      const y1 = bounds[r + 1];
      const shift = (r % 2 ? 0.5 : 0) + hashUnit(seed, r) * 0.3;
      let prev = 0;
      for (let k = 0; k <= perRow; k++) {
        const a = -1 + (2 * (k + shift)) / perRow + (hashUnit(seed + k, r + 7) - 0.5) * 0.07;
        const x = k === perRow ? w : wrap(Math.max(-1, Math.min(1, a)), w);
        const tone = hashUnit(seed * 3 + k, r + 11);
        if (tone > 0.72) {
          g.fillStyle = kind === 'gold' ? 'rgba(255,255,220,0.2)' : 'rgba(255,255,255,0.13)';
          g.fillRect(prev, y0, x - prev, y1 - y0);
        } else if (tone < 0.2) {
          g.fillStyle = kind === 'gold' ? 'rgba(110,60,0,0.16)' : 'rgba(70,55,120,0.13)';
          g.fillRect(prev, y0, x - prev, y1 - y0);
        }
        if (k < perRow) {
          // The joint leans a touch one way or the other.
          const slant = (hashUnit(seed + k, r + 51) - 0.5) * 3.2;
          g.strokeStyle = mortar;
          g.lineWidth = 1.5 + hashUnit(seed + k, r + 52) * 0.9;
          g.beginPath();
          g.moveTo(x - slant, y0);
          g.lineTo(x + slant, y1);
          g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.2)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x - slant + 1.5, y0 + 1);
          g.lineTo(x + slant + 1.5, y1 - 1);
          g.stroke();
          // Now and then a corner has been knocked off.
          if (hashUnit(seed + k, r + 53) < 0.22) {
            g.fillStyle = mortar;
            g.beginPath();
            g.moveTo(x + slant - 4.5, y1);
            g.lineTo(x + slant, y1 - 4);
            g.lineTo(x + slant + 3.5, y1);
            g.closePath();
            g.fill();
          }
        }
        prev = x;
      }
      g.strokeStyle = mortar;
      g.lineWidth = 2;
      course(y1 - (r === rows - 1 ? 0.5 : 0), 60 + r, r === rows - 1 ? 0.8 : 2.4);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.lineWidth = 1.2;
      course(y0 + 1.6, 60 + r - 1, r === 0 ? 0.8 : 2.4);
      g.stroke();
    }
    if (kind === 'stone') {
      // A crack or two, and a streak where the rain runs down.
      for (let k = 0; k < 2; k++) {
        if (hashUnit(seed + k, 71) > 0.55) continue;
        let cx = (0.15 + hashUnit(seed + k, 72) * 0.7) * w;
        let cy = hashUnit(seed + k, 73) * h * 0.5;
        g.strokeStyle = 'rgba(62,48,104,0.3)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(cx, cy);
        for (let j = 0; j < 4; j++) {
          cx += (hashUnit(seed + k * 9 + j, 74) - 0.5) * 9;
          cy += 3 + hashUnit(seed + k * 9 + j, 75) * 6;
          g.lineTo(cx, cy);
        }
        g.stroke();
      }
      const sx0 = (0.1 + hashUnit(seed, 76) * 0.8) * w;
      const streak = g.createLinearGradient(0, 0, 0, h);
      streak.addColorStop(0, 'rgba(70,55,120,0.12)');
      streak.addColorStop(1, 'rgba(70,55,120,0)');
      g.fillStyle = streak;
      g.fillRect(sx0, 0, 5 + hashUnit(seed, 77) * 7, h);
    }
    if (kind === 'gold') {
      // Inset studs along the middle course.
      for (let i = 0; i < 5; i++) {
        const x = wrap(-0.72 + i * 0.36, w);
        const s = 5.5 * Math.cos(((-0.72 + i * 0.36) * Math.PI) / 2) + 2;
        g.save();
        g.translate(x, h / 2);
        g.rotate(Math.PI / 4);
        g.fillStyle = 'rgba(120,66,0,0.55)';
        g.fillRect(-s / 2 - 1, -s / 2 - 1, s + 2, s + 2);
        g.fillStyle = '#fffbe0';
        g.fillRect(-s / 2, -s / 2, s, s);
        g.restore();
      }
    } else {
      // A little grit so the stone does not look like plastic.
      for (let i = 0; i < 26; i++) {
        const x = hashUnit(seed + i, 21) * w;
        const y = hashUnit(seed + i, 22) * h;
        g.fillStyle = hashUnit(seed + i, 23) > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(60,45,105,0.16)';
        g.fillRect(x, y, 1.6, 1.6);
      }
    }
  }

  applyLight(g, w, h, level, kind === 'stone' ? 1 : kind === 'gold' ? 0.45 : 0.22);

  // Lit things are drawn after the lighting so they keep glowing at night.
  if (kind === 'stone') {
    const win = floorWindow(variant);
    if (win) drawWindow(g, w / 2 + win.x * PX, h * 0.9, PX * 0.34, PX * 0.6, win.lit);
    if (variant === 6) {
      // Two arrow slits.
      for (const dx of [-0.5, 0.5]) {
        g.fillStyle = 'rgba(64,48,104,0.5)';
        g.fillRect(w / 2 + dx * PX - 4.5, h * 0.2 - 1, 9, h * 0.6 + 2);
        g.fillStyle = '#2a1f4d';
        g.fillRect(w / 2 + dx * PX - 2.5, h * 0.2, 5, h * 0.6);
      }
    }
  }

  if (kind !== 'diamond') {
    // The edge of the wall is not a ruled line either: nicks where the courses meet, and
    // the odd chip.
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < 3; k++) {
        const d = 1 + hashUnit(seed + side, 81 + k) * 1.8;
        g.fillRect(side ? w - d : 0, (k * h) / 2 - 1.6, d, 3.2);
      }
      if (hashUnit(seed + side, 88) < 0.5) {
        const cy = (0.15 + hashUnit(seed + side, 89) * 0.7) * h;
        const d = 2 + hashUnit(seed + side, 90) * 2.6;
        g.beginPath();
        g.moveTo(side ? w : 0, cy - 5);
        g.lineTo(side ? w - d : d, cy);
        g.lineTo(side ? w : 0, cy + 5);
        g.closePath();
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

export function floorSprite(kind: FloorKind, variant: number, level: number): HTMLCanvasElement {
  return cached(`floor:${kind}:${variant}:${level}`, () => buildFloor(kind, variant, level));
}

// ───────────────────────────── the rook's crown ─────────────────────────────

/** The battlements on top of the tower: a flared neck, a band, and five merlons. */
export function crownSprite(level: number): HTMLCanvasElement {
  return cached(`crown:${level}`, () => {
    const w = Math.round(CROWN_HW * 2 * PX);
    const h = Math.round(CROWN_H * PX);
    const [canvas, g] = makeCanvas(w, h);
    const cx = w / 2;
    const body = TOWER_HW * PX;
    const full = CROWN_HW * PX;
    const neckH = 0.34 * PX;
    const bandH = 0.56 * PX;
    const merlonH = h - neckH - bandH;

    g.beginPath();
    // Neck: flares out from the tower body to the full crown width.
    g.moveTo(cx - body, h);
    g.quadraticCurveTo(cx - body - 2, h - neckH * 0.75, cx - full, h - neckH);
    g.lineTo(cx - full, h - neckH - bandH);
    // Merlons across the top.
    const gap = 0.3 * PX;
    const mw = (full * 2 - gap * 4) / 5;
    let x = cx - full;
    for (let i = 0; i < 5; i++) {
      // No two merlons are quite the same height, and their tops are not quite level.
      const t0 = hashUnit(i, 77) * 4.5;
      const t1 = Math.max(0, t0 + (hashUnit(i, 78) - 0.5) * 3);
      g.lineTo(x, t0 + 3);
      g.quadraticCurveTo(x, t0, x + 3, t0);
      g.lineTo(x + mw - 3, t1);
      g.quadraticCurveTo(x + mw, t1, x + mw, t1 + 3);
      g.lineTo(x + mw, merlonH);
      if (i < 4) g.lineTo(x + mw + gap, merlonH);
      x += mw + gap;
    }
    g.lineTo(cx + full, h - neckH);
    g.quadraticCurveTo(cx + body + 2, h - neckH * 0.75, cx + body, h);
    g.closePath();
    g.fillStyle = cylinder(g, cx - full, cx + full, STONE_STOPS);
    g.fill();

    g.save();
    g.clip();
    // Mouldings on the band.
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.fillRect(0, h - neckH - bandH, w, 2.5);
    g.fillStyle = 'rgba(62,48,104,0.34)';
    g.fillRect(0, h - neckH - 3, w, 3);
    g.fillRect(0, h - neckH - bandH * 0.5, w, 1.6);
    // Brick joints on the band and merlons.
    for (let k = 1; k < 9; k++) {
      const jx = wrap(-1 + (2 * k) / 9, w);
      g.fillStyle = 'rgba(62,48,104,0.3)';
      g.fillRect(jx - 0.8, h - neckH - bandH * (k % 2 ? 1 : 0.5), 1.6, bandH * 0.5);
    }
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(0, 0, w, 2.2);
    // Shadow where the neck tucks under the band.
    const under = g.createLinearGradient(0, h - neckH, 0, h);
    under.addColorStop(0, 'rgba(50,36,90,0.42)');
    under.addColorStop(1, 'rgba(50,36,90,0)');
    g.fillStyle = under;
    g.fillRect(0, h - neckH, w, neckH);
    g.restore();

    applyLight(g, w, h, level, 1);
    return canvas;
  });
}

// ───────────────────────────── storm pawns ─────────────────────────────

const PAWN_TONES = [
  { top: '#3b2b6b', bottom: '#0c071d', rim: 'rgba(214,180,255,0.62)', eye: '#ff5d7c', glow: 0.95, brows: true },
  { top: '#3a2d68', bottom: '#150d2e', rim: 'rgba(190,160,245,0.42)', eye: '#f0547a', glow: 0.7, brows: true },
  { top: '#463a78', bottom: '#241a49', rim: 'rgba(170,150,230,0.26)', eye: '#b9547e', glow: 0.4, brows: false },
];

export const PAWN_ASPECT = 100 / 130;

/** A pawn of the storm. tone 0 is nearest the viewer, 2 is furthest. */
export function pawnSprite(tone: number): HTMLCanvasElement {
  return cached(`pawn:${tone}`, () => {
    const scale = 1.25;
    const [canvas, g] = makeCanvas(100 * scale, 130 * scale);
    const t = PAWN_TONES[tone];
    g.scale(scale, scale);

    const silhouette = () => {
      g.beginPath();
      // moveTo before each round part, so no stray line joins one sub-shape to the next.
      g.moveTo(69.5, 31);
      g.arc(50, 31, 19.5, 0, TAU);
      g.closePath();
      g.moveTo(72, 55);
      g.ellipse(50, 55, 22, 7, 0, 0, TAU);
      g.closePath();
      g.moveTo(38, 56);
      g.bezierCurveTo(40, 80, 31, 94, 18, 110);
      g.lineTo(82, 110);
      g.bezierCurveTo(69, 94, 60, 80, 62, 56);
      g.closePath();
      g.moveTo(18, 106);
      g.lineTo(82, 106);
      g.quadraticCurveTo(91, 106, 91, 115);
      g.lineTo(91, 119);
      g.quadraticCurveTo(91, 127, 83, 127);
      g.lineTo(17, 127);
      g.quadraticCurveTo(9, 127, 9, 119);
      g.lineTo(9, 115);
      g.quadraticCurveTo(9, 106, 18, 106);
      g.closePath();
    };

    const body = g.createLinearGradient(0, 8, 0, 128);
    body.addColorStop(0, t.top);
    body.addColorStop(1, t.bottom);
    silhouette();
    g.fillStyle = body;
    g.fill();

    // Volume: light from the upper left, shadow on the lower right.
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const light = g.createRadialGradient(30, 16, 2, 30, 16, 78);
    light.addColorStop(0, t.rim);
    light.addColorStop(1, 'rgba(200,170,255,0)');
    g.fillStyle = light;
    g.fillRect(0, 0, 100, 130);
    const shade = g.createLinearGradient(40, 0, 100, 0);
    shade.addColorStop(0, 'rgba(4,2,12,0)');
    shade.addColorStop(1, 'rgba(4,2,12,0.5)');
    g.fillStyle = shade;
    g.fillRect(0, 0, 100, 130);
    // The collar catches a line of light.
    g.strokeStyle = t.rim;
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(50, 54, 21, 6, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    g.restore();

    // Glowing eyes.
    for (const ex of [42, 59]) {
      const halo = g.createRadialGradient(ex, 31, 0, ex, 31, 12);
      halo.addColorStop(0, rgba(t.eye, 0.75 * t.glow));
      halo.addColorStop(1, rgba(t.eye, 0));
      g.fillStyle = halo;
      g.fillRect(ex - 12, 19, 24, 24);
      g.fillStyle = rgba(t.eye, Math.min(1, 0.6 + t.glow * 0.4));
      g.beginPath();
      g.ellipse(ex, 31, 4.1, 5, 0, 0, TAU);
      g.fill();
      g.fillStyle = rgba('#fff2f5', 0.85 * t.glow);
      g.beginPath();
      g.ellipse(ex - 0.8, 29.6, 1.5, 1.9, 0, 0, TAU);
      g.fill();
    }
    if (t.brows) {
      g.strokeStyle = '#090515';
      g.lineWidth = 3.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(35, 21.5);
      g.lineTo(46.5, 25.5);
      g.moveTo(66, 21.5);
      g.lineTo(54.5, 25.5);
      g.stroke();
    }
    return canvas;
  });
}

// ───────────────────────────── clouds and glows ─────────────────────────────

/** A soft dark billow of the storm front. */
export function stormPuff(variant: number): HTMLCanvasElement {
  return cached(`puff:${variant}`, () => {
    const s = 160;
    const [canvas, g] = makeCanvas(s, s);
    const inner = ['#57448f', '#3d2c72', '#2b1d55'][variant];
    const outer = ['#22163f', '#1a1033', '#130b27'][variant];
    const grad = g.createRadialGradient(s / 2, s * 0.42, s * 0.05, s / 2, s / 2, s / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.62, outer);
    grad.addColorStop(0.9, rgba(outer, 0.75));
    grad.addColorStop(1, rgba(outer, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    g.globalCompositeOperation = 'source-atop';
    const top = g.createLinearGradient(0, 0, 0, s * 0.6);
    top.addColorStop(0, 'rgba(196,160,255,0.34)');
    top.addColorStop(1, 'rgba(196,160,255,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, s, s);
    return canvas;
  });
}

const CLOUD_THEMES = [
  { lobe: '#ffe6d6', shade: 'rgba(168,96,170,0.6)', top: 'rgba(255,250,240,0.5)' }, // dusk
  { lobe: '#ddd4ff', shade: 'rgba(86,74,170,0.62)', top: 'rgba(255,255,255,0.4)' }, // twilight
  { lobe: '#b4c0f2', shade: 'rgba(40,52,128,0.68)', top: 'rgba(235,245,255,0.42)' }, // night
];

/** A fluffy cumulus. theme: 0 dusk, 1 twilight, 2 night. */
export function cloudSprite(shape: number, theme: number): HTMLCanvasElement {
  return cached(`cloud:${shape}:${theme}`, () => {
    const w = 360;
    const h = 170;
    const [canvas, g] = makeCanvas(w, h);
    const th = CLOUD_THEMES[theme];
    const lobes = 7 + (shape % 3);
    const blob = (x: number, y: number, r: number) => {
      const grad = g.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r);
      grad.addColorStop(0, th.lobe);
      grad.addColorStop(0.62, rgba(th.lobe, 0.96));
      grad.addColorStop(1, rgba(th.lobe, 0));
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (let i = 0; i < lobes; i++) {
      const f = i / (lobes - 1);
      const x = 62 + f * (w - 124) + (hashUnit(shape * 17 + i, 1) - 0.5) * 22;
      const arch = Math.sin(f * Math.PI);
      const r = 30 + arch * 30 + hashUnit(shape * 17 + i, 2) * 16;
      const y = h - 44 - arch * 26 - hashUnit(shape * 17 + i, 3) * 12;
      blob(x, y, r);
    }
    // A flatter base so it reads as a cloud and not a ball of cotton.
    for (let i = 0; i < 6; i++) blob(50 + (i * (w - 100)) / 5, h - 40, 34);

    g.globalCompositeOperation = 'source-atop';
    const shade = g.createLinearGradient(0, h * 0.3, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, th.shade);
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    const top = g.createLinearGradient(0, 0, 0, h * 0.5);
    top.addColorStop(0, th.top);
    top.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, w, h);
    return canvas;
  });
}

/** A soft round glow in one colour, for additive light. */
export function glowSprite(color: string): HTMLCanvasElement {
  return cached(`glow:${color}`, () => {
    const s = 128;
    const [canvas, g] = makeCanvas(s, s);
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, rgba(color, 1));
    grad.addColorStop(0.22, rgba(color, 0.6));
    grad.addColorStop(0.55, rgba(color, 0.16));
    grad.addColorStop(1, rgba(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return canvas;
  });
}

/** Stamp a glow centred on (x, y) with the given radius, added to what is already there. */
export function drawGlow(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number, alpha = 1): void {
  if (alpha <= 0.003 || radius <= 0.5) return;
  const prevOp = ctx.globalCompositeOperation;
  const prevAlpha = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(glowSprite(color), x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalCompositeOperation = prevOp;
  ctx.globalAlpha = prevAlpha;
}
