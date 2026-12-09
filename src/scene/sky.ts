// Everything behind the tower: the sky itself and the scenery that scrolls past as the
// rook climbs — hills and distant towers at dusk, clouds, birds and balloons, then the
// moon, aurora, floating islands and finally open space.
import { cloudSprite, drawGlow } from './sprites.ts';
import type { View } from './util.ts';
import { TAU, clamp, hashUnit, hex, keyed, mix, noise1, rgb, smoothstep } from './util.ts';
import type { RGB } from './util.ts';

// Sky colours by altitude (floors): top of screen → horizon.
const SKY_KEYS: [number, RGB[]][] = (
  [
    [0, ['#1b1548', '#4d2b88', '#b54c88', '#ffb47c']],
    [20, ['#161347', '#3d2b8c', '#8f4dab', '#f79cb2']],
    [50, ['#0c0e36', '#1d216b', '#3d369a', '#7d65cb']],
    [95, ['#05071f', '#0c1143', '#1b1d66', '#3c3896']],
    [150, ['#02030f', '#060828', '#0d1042', '#201d5f']],
    [260, ['#010108', '#04051b', '#0a0a31', '#1a164a']],
  ] as [number, string[]][]
).map(([alt, colors]) => [alt, colors.map(hex)]);

const blendPalette = (a: RGB[], b: RGB[], t: number) => a.map((c, i) => mix(c, b[i], t));

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  depth: number;
  warm: boolean;
}

interface Flock {
  x: number;
  y: number; // world height
  dir: number;
  speed: number;
  size: number;
  birds: { dx: number; dy: number; phase: number }[];
}

interface Streak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

/** The aurora's three colours. */
const AURORA = ['#6dffcf', '#8f7bff', '#52c8ff'];

/** "The Rook": a small constellation that shows up once the stars are out. */
const ROOK_STARS: [number, number][] = [
  [0.02, 1],
  [0.14, 0.34],
  [0, 0],
  [0.33, 0.12],
  [0.5, 0],
  [0.67, 0.12],
  [1, 0],
  [0.86, 0.34],
  [0.98, 1],
];

export class Sky {
  private stars: Star[] = [];
  private flocks: Flock[] = [];
  private streaks: Streak[] = [];
  private nextFlock = 3;
  private nextStreak = 5;
  /** Brief extra sparkle for the whole sky (set by celebrations), decays on its own. */
  flare = 0;

  constructor() {
    for (let i = 0; i < 170; i++) {
      this.stars.push({
        x: hashUnit(i, 1),
        y: hashUnit(i, 2),
        r: 0.45 + Math.pow(hashUnit(i, 3), 3) * 1.5,
        phase: hashUnit(i, 4) * TAU,
        speed: 0.6 + hashUnit(i, 5) * 2.2,
        depth: 0.25 + hashUnit(i, 6) * 0.75,
        warm: hashUnit(i, 7) > 0.8,
      });
    }
  }

  // ───────────────────────────── far background ─────────────────────────────

  drawBack(v: View): void {
    const { ctx, w, h } = v;
    const alt = Math.max(0, v.camY);
    this.flare = Math.max(0, this.flare - v.dt * 0.9);

    // Sky gradient.
    const pal = keyed(SKY_KEYS, alt, blendPalette);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgb(pal[0]));
    grad.addColorStop(0.36, rgb(pal[1]));
    grad.addColorStop(0.7, rgb(pal[2]));
    grad.addColorStop(1, rgb(pal[3]));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    this.drawNebula(v, alt);
    this.drawStars(v, alt);
    this.drawConstellation(v, alt);
    this.drawStreaks(v, alt);
    this.drawMoon(v, alt);
    this.drawPlanet(v, alt);
    this.drawAurora(v, alt);

    // The last light of the sun, low on the horizon.
    const dusk = 1 - smoothstep(8, 60, alt);
    if (dusk > 0.01) {
      // It sits on the horizon and sinks slowly as the rook climbs away from it.
      const glowY = Math.min(h * 1.1, v.anchorY + (alt * 0.2 + 5.2) * v.u);
      const r = Math.max(w, h) * 0.75;
      drawGlow(ctx, '#ff9a62', w * 0.3, glowY, r, 0.55 * dusk);
      drawGlow(ctx, '#ffd9a0', w * 0.3, glowY, r * 0.34, 0.6 * dusk);
    }

    this.drawMountains(v, alt);
    this.drawCloudSea(v, alt);
    this.drawIslands(v, alt);
    this.drawClouds(v, alt, false);
    this.drawBalloons(v, alt);
    this.drawLanterns(v, alt);
    this.drawBirds(v, alt);
  }

  /** Thin clouds that pass in front of the tower. */
  drawFront(v: View): void {
    this.drawClouds(v, Math.max(0, v.camY), true);
  }

  // ───────────────────────────── stars and space ─────────────────────────────

  private drawStars(v: View, alt: number): void {
    const { ctx, w, h } = v;
    const boost = this.flare;
    for (const s of this.stars) {
      // Stars near the top of the sky come out first; lower ones as it gets darker.
      const vis = smoothstep(4 + 62 * s.y, 26 + 86 * s.y, alt + boost * 40);
      if (vis <= 0.01) continue;
      const twinkle = 0.62 + 0.38 * Math.sin(v.t * s.speed + s.phase);
      const a = vis * twinkle * (0.55 + s.r * 0.3) + boost * 0.35;
      const x = s.x * w;
      const y = (((s.y * h + alt * 1.1 * s.depth) % h) + h) % h;
      const r = s.r * (1 + boost * 0.8);
      ctx.fillStyle = s.warm ? `rgba(255,228,190,${Math.min(1, a).toFixed(3)})` : `rgba(226,232,255,${Math.min(1, a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      if (s.r > 1.25) {
        // The brightest stars get a four-point sparkle.
        const len = r * (3.2 + twinkle * 2.2);
        ctx.strokeStyle = `rgba(235,240,255,${(Math.min(1, a) * 0.5).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - len, y);
        ctx.lineTo(x + len, y);
        ctx.moveTo(x, y - len);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
    }
  }

  private drawConstellation(v: View, alt: number): void {
    const vis = smoothstep(70, 110, alt) * 0.9;
    if (vis <= 0.01) return;
    const { ctx, w, h } = v;
    const size = Math.min(w, h) * 0.2;
    const x0 = v.focus.x + v.focus.w * 0.1;
    const y0 = (((h * 0.16 + alt * 0.5) % (h * 1.5)) + h * 1.5) % (h * 1.5) - h * 0.2;
    ctx.strokeStyle = `rgba(190,205,255,${(0.2 * vis).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ROOK_STARS.forEach(([px, py], i) => {
      const x = x0 + px * size * 0.72;
      const y = y0 + py * size;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    ROOK_STARS.forEach(([px, py], i) => {
      const tw = 0.7 + 0.3 * Math.sin(v.t * 1.3 + i * 1.7);
      const x = x0 + px * size * 0.72;
      const y = y0 + py * size;
      ctx.fillStyle = `rgba(240,244,255,${(vis * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, TAU);
      ctx.fill();
      drawGlow(ctx, '#aebfff', x, y, 9, 0.35 * vis * tw);
    });
  }

  private drawStreaks(v: View, alt: number): void {
    const { ctx, w, h } = v;
    this.nextStreak -= v.dt;
    if (this.nextStreak <= 0) {
      this.nextStreak = 3.5 + Math.random() * 6;
      if (alt > 45 || this.flare > 0.2) {
        const dir = Math.random() > 0.5 ? 1 : -1;
        this.streaks.push({
          x: Math.random() * w,
          y: Math.random() * h * 0.5,
          vx: dir * (w * 0.5 + Math.random() * w * 0.4),
          vy: h * 0.22 + Math.random() * h * 0.2,
          life: 0,
          max: 0.6 + Math.random() * 0.4,
        });
      }
    }
    if (!this.streaks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    this.streaks = this.streaks.filter((s) => {
      s.life += v.dt;
      if (s.life >= s.max) return false;
      const p = s.life / s.max;
      const x = s.x + s.vx * p;
      const y = s.y + s.vy * p;
      const tail = 0.16 * (1 - p * 0.5);
      const g = ctx.createLinearGradient(x, y, x - s.vx * tail, y - s.vy * tail);
      const a = Math.sin(p * Math.PI);
      g.addColorStop(0, `rgba(255,255,255,${(0.95 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(160,190,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - s.vx * tail, y - s.vy * tail);
      ctx.stroke();
      return true;
    });
    ctx.restore();
  }

  /** Called by celebrations: a shooting star, right now. */
  shootingStar(v: View): void {
    const dir = Math.random() > 0.5 ? 1 : -1;
    this.streaks.push({
      x: v.w * (dir > 0 ? 0.1 + Math.random() * 0.3 : 0.6 + Math.random() * 0.3),
      y: v.h * (0.05 + Math.random() * 0.2),
      vx: dir * v.w * 0.55,
      vy: v.h * 0.22,
      life: 0,
      max: 0.7,
    });
  }

  private drawMoon(v: View, alt: number): void {
    const { ctx, h } = v;
    const R = clamp(Math.min(v.focus.w, v.focus.h) * 0.085, 22, 58);
    const x = v.focus.x + v.focus.w * 0.82;
    const y = v.focus.y + v.focus.h * 0.2 + alt * 0.42;
    if (y - R * 5 > h) return;
    const night = smoothstep(0, 60, alt);
    drawGlow(ctx, '#c9d2ff', x, y, R * (4.2 + night * 1.6), 0.2 + night * 0.26);
    ctx.save();
    ctx.globalAlpha = 0.78 + night * 0.22;
    const disc = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R);
    disc.addColorStop(0, '#fffef6');
    disc.addColorStop(0.7, '#eeeaff');
    disc.addColorStop(1, '#cfc8f5');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.fill();
    // Craters.
    ctx.fillStyle = 'rgba(150,140,205,0.2)';
    for (const [cx, cy, cr] of [
      [0.28, -0.22, 0.2],
      [-0.34, 0.26, 0.26],
      [0.12, 0.44, 0.13],
      [-0.12, -0.4, 0.11],
      [0.5, 0.2, 0.09],
    ]) {
      ctx.beginPath();
      ctx.arc(x + cx * R, y + cy * R, cr * R, 0, TAU);
      ctx.fill();
    }
    // A face, asleep. It has seen all this before — though a brilliancy will open one eye.
    ctx.strokeStyle = 'rgba(104,92,170,0.62)';
    ctx.fillStyle = 'rgba(104,92,170,0.62)';
    ctx.lineWidth = Math.max(1.2, R * 0.055);
    ctx.lineCap = 'round';
    const awake = this.flare > 0.25;
    ctx.beginPath();
    ctx.arc(x - R * 0.3, y - R * 0.1, R * 0.13, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.beginPath();
    if (awake) {
      ctx.arc(x + R * 0.2, y - R * 0.04, R * 0.09, 0, TAU);
      ctx.fill();
    } else {
      ctx.arc(x + R * 0.2, y - R * 0.1, R * 0.13, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x - R * 0.05, y + R * 0.26, R * 0.1, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
    // Soft shadow on the far limb.
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.clip();
    const limb = ctx.createRadialGradient(x - R * 0.35, y - R * 0.35, R * 0.7, x - R * 0.35, y - R * 0.35, R * 1.7);
    limb.addColorStop(0, 'rgba(60,50,130,0)');
    limb.addColorStop(1, 'rgba(60,50,130,0.5)');
    ctx.fillStyle = limb;
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.restore();
  }

  private drawNebula(v: View, alt: number): void {
    const vis = smoothstep(120, 200, alt);
    if (vis <= 0.01) return;
    const { ctx, w, h } = v;
    const drift = alt * 0.25;
    const blobs: [string, number, number, number, number][] = [
      ['#a44cff', 0.22, 0.3, 0.75, 0.2],
      ['#27c6c0', 0.78, 0.55, 0.6, 0.15],
      ['#ff5fa8', 0.6, 0.12, 0.5, 0.12],
      ['#4a6bff', 0.3, 0.8, 0.7, 0.16],
    ];
    for (const [color, fx, fy, fr, a] of blobs) {
      const y = (((fy * h + drift) % (h * 1.6)) + h * 1.6) % (h * 1.6) - h * 0.3;
      drawGlow(ctx, color, fx * w + Math.sin(v.t * 0.05 + fx * 9) * 20, y, Math.max(w, h) * fr, a * vis);
    }
  }

  private drawPlanet(v: View, alt: number): void {
    const vis = smoothstep(150, 190, alt);
    if (vis <= 0.01) return;
    const { ctx, h } = v;
    const R = clamp(Math.min(v.focus.w, v.focus.h) * 0.07, 18, 46);
    const x = v.focus.x + v.focus.w * 0.17;
    const y = (((h * 0.3 + (alt - 150) * 0.5) % (h * 1.8)) + h * 1.8) % (h * 1.8) - h * 0.25;
    ctx.save();
    ctx.globalAlpha = vis;
    drawGlow(ctx, '#ffb0d0', x, y, R * 3, 0.25);
    const ring = (front: boolean) => {
      ctx.strokeStyle = 'rgba(255,214,170,0.75)';
      ctx.lineWidth = R * 0.14;
      ctx.beginPath();
      ctx.ellipse(x, y, R * 1.9, R * 0.5, -0.35, front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    };
    ring(false);
    const disc = ctx.createLinearGradient(x - R, y - R, x + R, y + R);
    disc.addColorStop(0, '#ffd3a8');
    disc.addColorStop(0.45, '#f08fb0');
    disc.addColorStop(1, '#5a3aa8');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x - R, y - R * 0.35, R * 2, R * 0.2);
    ctx.fillRect(x - R, y + R * 0.2, R * 2, R * 0.14);
    ctx.restore();
    ring(true);
    ctx.restore();
  }

  /**
   * High up, the aurora: three soft ribbons of light that sway across the sky, each a row
   * of glows that run together. (It used to be drawn in upright strips, and the seams
   * between them left a thin bright line every few pixels, which read as rain.)
   */
  private drawAurora(v: View, alt: number): void {
    const vis = smoothstep(58, 90, alt) * (1 - smoothstep(170, 230, alt)) + this.flare * 0.5;
    if (vis <= 0.01) return;
    const { ctx, w, h } = v;
    const step = 18;
    for (let band = 0; band < 3; band++) {
      const base = h * (0.1 + band * 0.11) + ((alt * 0.5) % (h * 0.2));
      for (let x = -step; x < w + step; x += step) {
        const n = noise1(x * 0.006 + v.t * 0.07 + band * 10, band);
        const wave = Math.sin(x * 0.012 + v.t * 0.32 + band * 2.1) * 26 + Math.sin(x * 0.031 - v.t * 0.21) * 12;
        const r = h * (0.08 + n * 0.1);
        drawGlow(ctx, AURORA[band], x, base + wave + r * 0.6, r, clamp(vis * (0.05 + n * 0.12) * (band === 1 ? 0.75 : 1)));
      }
    }
  }

  // ───────────────────────────── land ─────────────────────────────

  private drawMountains(v: View, alt: number): void {
    if (alt > 70) return;
    const { ctx, w, h } = v;
    const fade = 1 - smoothstep(42, 66, alt);
    const layers = [
      { p: 0.16, lift: 2.5, amp: 4.4, f: 0.11, top: '#7a55a8', base: '#d583a8', seed: 3, towers: false },
      { p: 0.3, lift: 1.5, amp: 3.2, f: 0.17, top: '#553a8e', base: '#9a5c9c', seed: 5, towers: true },
      { p: 0.56, lift: 0.55, amp: 1.7, f: 0.26, top: '#38286f', base: '#5a3a86', seed: 9, towers: false },
    ];
    ctx.save();
    ctx.globalAlpha = fade;
    for (const L of layers) {
      const baseY = v.anchorY + (v.camY * L.p + 6 * (1 - L.p) - L.lift) * v.u;
      if (baseY - L.amp * v.u > h) continue;
      const ridge = (x: number) => {
        const wx = (x - v.cx) / v.u;
        const n = noise1(wx * L.f + 40, L.seed) * 0.6 + noise1(wx * L.f * 2.7 + 9, L.seed + 1) * 0.28 + noise1(wx * L.f * 6.1, L.seed + 2) * 0.12;
        return baseY - n * L.amp * v.u;
      };
      const g = ctx.createLinearGradient(0, baseY - L.amp * v.u, 0, baseY + v.u * 2);
      g.addColorStop(0, L.top);
      g.addColorStop(1, L.base);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h + 2);
      const step = Math.max(6, w / 90);
      for (let x = 0; x <= w + step; x += step) ctx.lineTo(x, ridge(x));
      ctx.lineTo(w, h + 2);
      ctx.closePath();
      ctx.fill();

      if (L.towers) {
        // Other rooks, far away, each with its own climb to make.
        for (const [off, height] of [
          [-7.5, 2.1],
          [6.2, 3.0],
          [11.5, 1.5],
          [-13, 2.6],
        ]) {
          const x = v.cx + off * v.u;
          if (x < -40 || x > w + 40) continue;
          const footY = ridge(x) + v.u * 0.15;
          const tw = v.u * 0.34;
          const th = height * v.u * 0.8;
          ctx.fillStyle = '#4a3382';
          ctx.fillRect(x - tw / 2, footY - th, tw, th);
          ctx.fillRect(x - tw * 0.72, footY - th - tw * 0.4, tw * 1.44, tw * 0.42);
          for (let k = -1; k <= 1; k++) ctx.fillRect(x + k * tw * 0.5 - tw * 0.14, footY - th - tw * 0.72, tw * 0.28, tw * 0.34);
          ctx.fillStyle = `rgba(255,214,130,${(0.6 + 0.3 * Math.sin(v.t * 2 + off)).toFixed(3)})`;
          ctx.fillRect(x - tw * 0.1, footY - th * 0.7, tw * 0.2, tw * 0.3);
          ctx.fillRect(x - tw * 0.1, footY - th * 0.32, tw * 0.2, tw * 0.3);
        }
      }
    }
    ctx.restore();
  }

  // ───────────────────────────── clouds ─────────────────────────────

  private drawClouds(v: View, alt: number, front: boolean): void {
    const { ctx, w, h } = v;
    const spacing = 3.1;
    const from = Math.floor((alt - 46) / spacing);
    const to = Math.ceil((alt + 46) / spacing);
    for (let k = Math.max(0, from); k <= to; k++) {
      const y = 6 + k * spacing + hashUnit(k, 61) * 2.4;
      if (y > 150) break;
      // Dense through the cloud deck (around floors 28–40), thinner above.
      const density = y < 26 ? 0.62 : y < 42 ? 1 : y < 80 ? 0.5 : 0.28;
      if (hashUnit(k, 62) > density) continue;
      const isFront = hashUnit(k, 63) < 0.16;
      if (isFront !== front) continue;
      const depth = isFront ? 1.18 : 0.36 + hashUnit(k, 64) * 0.6;
      const screenY = v.anchorY - (y - v.camY) * v.u * depth;
      const cw = v.u * (5.4 + hashUnit(k, 65) * 3.6) * (isFront ? 1.5 : depth * 1.15);
      const ch = cw * (170 / 360);
      if (screenY < -ch || screenY > h + ch) continue;
      const theme = y < 24 ? 0 : y < 58 ? 1 : 2;
      const speed = (4 + hashUnit(k, 66) * 9) * depth * (hashUnit(k, 67) > 0.5 ? 1 : -1);
      const span = w + cw;
      const x = ((((hashUnit(k, 68) * span + v.t * speed) % span) + span) % span) - cw;
      ctx.globalAlpha = isFront ? 0.3 : 0.5 + depth * 0.45;
      ctx.drawImage(cloudSprite(k % 5, theme), x, screenY - ch / 2, cw, ch);
    }
    ctx.globalAlpha = 1;
  }

  /** Once above the cloud deck, the clouds become a floor far below. */
  private drawCloudSea(v: View, alt: number): void {
    const vis = smoothstep(40, 52, alt) * (1 - smoothstep(110, 150, alt));
    if (vis <= 0.01) return;
    const { ctx, w, h } = v;
    const sink = (alt - 46) * v.u * 0.06;
    const top = h - Math.min(h * 0.3, v.u * 4.2) + sink;
    if (top > h) return;
    ctx.save();
    ctx.globalAlpha = vis;
    const fill = ctx.createLinearGradient(0, top, 0, h);
    fill.addColorStop(0, 'rgba(120,110,200,0)');
    fill.addColorStop(0.35, 'rgba(110,104,196,0.85)');
    fill.addColorStop(1, 'rgba(70,66,150,1)');
    ctx.fillStyle = fill;
    ctx.fillRect(0, top + v.u * 0.6, w, h - top);
    for (let row = 0; row < 2; row++) {
      const cw = v.u * (8 - row * 1.5);
      const ch = cw * (170 / 360);
      const drift = v.t * (3 + row * 2.5) * (row ? -1 : 1);
      const n = Math.ceil(w / (cw * 0.6)) + 2;
      for (let i = 0; i < n; i++) {
        const x = ((((i * cw * 0.6 + drift) % (n * cw * 0.6)) + n * cw * 0.6) % (n * cw * 0.6)) - cw;
        ctx.drawImage(cloudSprite((i + row * 2) % 5, row ? 1 : 2), x, top - ch * 0.45 + row * v.u * 0.9 + Math.sin(i * 2.3) * v.u * 0.2, cw, ch);
      }
    }
    ctx.restore();
  }

  // ───────────────────────────── things in the air ─────────────────────────────

  private drawBirds(v: View, alt: number): void {
    const { ctx, w } = v;
    this.nextFlock -= v.dt;
    if (this.nextFlock <= 0) {
      this.nextFlock = 5 + Math.random() * 8;
      if (alt < 70 && this.flocks.length < 2) {
        const dir = Math.random() > 0.5 ? 1 : -1;
        const count = 4 + Math.floor(Math.random() * 5);
        this.flocks.push({
          x: dir > 0 ? -60 : w + 60,
          y: v.camY + (Math.random() * 6 - 1.5),
          dir,
          speed: 34 + Math.random() * 30,
          size: 0.75 + Math.random() * 0.5,
          birds: Array.from({ length: count }, (_, i) => {
            const rank = Math.ceil(i / 2);
            const side = i % 2 ? 1 : -1;
            return { dx: -rank * 15, dy: side * rank * 9, phase: Math.random() * TAU };
          }),
        });
      }
    }
    if (!this.flocks.length) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(40,26,84,0.85)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.flocks = this.flocks.filter((f) => {
      f.x += f.dir * f.speed * v.dt;
      if (f.x < -200 || f.x > w + 200) return false;
      const baseY = v.anchorY - (f.y - v.camY) * v.u * 0.8;
      const s = v.u * 0.2 * f.size;
      ctx.lineWidth = Math.max(1.1, s * 0.22);
      for (const b of f.birds) {
        const x = f.x + b.dx * f.dir * f.size * (v.u / 26);
        const y = baseY + b.dy * f.size * (v.u / 26) + Math.sin(v.t * 2 + b.phase) * 2;
        const flap = Math.sin(v.t * 9 + b.phase) * 0.6;
        ctx.beginPath();
        ctx.moveTo(x - s, y - s * flap);
        ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.55 * (0.6 + flap), x, y);
        ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.55 * (0.6 + flap), x + s, y - s * flap);
        ctx.stroke();
      }
      return true;
    });
    ctx.restore();
  }

  private drawBalloons(v: View, alt: number): void {
    const { ctx, w, h } = v;
    const spacing = 17;
    for (let k = Math.floor((alt - 30) / spacing); k <= Math.ceil((alt + 30) / spacing); k++) {
      if (k < 0) continue;
      const y = 15 + k * spacing + hashUnit(k, 71) * 7;
      if (y > 135) continue;
      const depth = 0.55 + hashUnit(k, 72) * 0.3;
      const screenY = v.anchorY - (y - v.camY) * v.u * depth + Math.sin(v.t * 0.7 + k) * v.u * 0.18;
      const s = v.u * (1.25 + hashUnit(k, 73) * 0.7) * depth;
      if (screenY < -s * 3 || screenY > h + s * 3) continue;
      const side = hashUnit(k, 74) > 0.5 ? 1 : -1;
      const range = Math.max(v.focus.w * 0.5 - v.u * 3.2, v.u * 2);
      const x = v.cx + side * (v.u * 3.4 + hashUnit(k, 75) * range * 0.8) + Math.sin(v.t * 0.12 + k * 3) * v.u * 0.8;
      if (x < -s * 2 || x > w + s * 2) continue;
      const palettes = [
        ['#f6efe2', '#e86a8f'],
        ['#ffd166', '#6f5ad6'],
        ['#f6efe2', '#2fb8a8'],
        ['#ff9f6b', '#fff3d6'],
      ];
      const [a, b] = palettes[Math.floor(hashUnit(k, 76) * palettes.length)];
      ctx.save();
      ctx.translate(x, screenY);
      ctx.rotate(Math.sin(v.t * 0.5 + k) * 0.04);
      // Envelope: gores of alternating colour, narrowing toward the mouth.
      const gores = 7;
      for (let i = 0; i < gores; i++) {
        const a0 = -1 + (2 * i) / gores;
        const a1 = -1 + (2 * (i + 1)) / gores;
        const x0 = Math.sin((a0 * Math.PI) / 2) * s;
        const x1 = Math.sin((a1 * Math.PI) / 2) * s;
        ctx.fillStyle = i % 2 ? b : a;
        ctx.beginPath();
        ctx.moveTo(x0 * 0.2, s * 1.18);
        ctx.bezierCurveTo(x0 * 1.02, s * 0.5, x0 * 1.05, -s * 0.9, 0, -s * 1.05);
        ctx.bezierCurveTo(x1 * 1.05, -s * 0.9, x1 * 1.02, s * 0.5, x1 * 0.2, s * 1.18);
        ctx.closePath();
        ctx.fill();
      }
      // Shading across the envelope.
      const shade = ctx.createLinearGradient(-s, 0, s, 0);
      shade.addColorStop(0, 'rgba(255,255,255,0.22)');
      shade.addColorStop(0.45, 'rgba(255,255,255,0)');
      shade.addColorStop(1, 'rgba(30,20,80,0.4)');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, s * 1.18);
      ctx.bezierCurveTo(-s * 1.02, s * 0.5, -s * 1.05, -s * 0.9, 0, -s * 1.05);
      ctx.bezierCurveTo(s * 1.05, -s * 0.9, s * 1.02, s * 0.5, s * 0.2, s * 1.18);
      ctx.closePath();
      ctx.fill();
      // Ropes, burner glow and basket.
      ctx.strokeStyle = 'rgba(40,28,80,0.7)';
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, s * 1.18);
      ctx.lineTo(-s * 0.16, s * 1.55);
      ctx.moveTo(s * 0.2, s * 1.18);
      ctx.lineTo(s * 0.16, s * 1.55);
      ctx.stroke();
      // Somebody is up there: a bishop, out for the evening.
      ctx.fillStyle = '#35285f';
      ctx.beginPath();
      ctx.arc(s * 0.03, s * 1.5, s * 0.085, 0, TAU);
      ctx.moveTo(-s * 0.02, s * 1.44);
      ctx.lineTo(s * 0.03, s * 1.33);
      ctx.lineTo(s * 0.08, s * 1.44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6a4326';
      ctx.fillRect(-s * 0.2, s * 1.55, s * 0.4, s * 0.28);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(-s * 0.2, s * 1.55, s * 0.4, s * 0.06);
      ctx.restore();
      drawGlow(ctx, '#ffb347', x, screenY + s * 1.25, s * (0.55 + 0.12 * Math.sin(v.t * 11 + k)), 0.8);
    }
  }

  private drawIslands(v: View, alt: number): void {
    const { ctx, w, h } = v;
    const spacing = 24;
    for (let k = Math.floor((alt - 40) / spacing); k <= Math.ceil((alt + 40) / spacing); k++) {
      const y = 58 + k * spacing + hashUnit(k, 81) * 9;
      if (k < 0 || y > 210) continue;
      const depth = 0.5 + hashUnit(k, 82) * 0.2;
      const screenY = v.anchorY - (y - v.camY) * v.u * depth + Math.sin(v.t * 0.4 + k * 2) * v.u * 0.12;
      const s = v.u * (2 + hashUnit(k, 83) * 1.2) * depth;
      if (screenY < -s * 3 || screenY > h + s * 3) continue;
      const side = hashUnit(k, 84) > 0.5 ? 1 : -1;
      const range = Math.max(v.focus.w * 0.5 - v.u * 4, v.u * 2);
      const x = v.cx + side * (v.u * 4 + hashUnit(k, 85) * range * 0.7);
      if (x < -s * 2 || x > w + s * 2) continue;
      ctx.save();
      ctx.translate(x, screenY);
      // Rock underside.
      const rock = ctx.createLinearGradient(0, 0, 0, s * 1.3);
      rock.addColorStop(0, '#5a4f9a');
      rock.addColorStop(1, '#231c52');
      ctx.fillStyle = rock;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.lineTo(-s * 0.62, s * 0.5);
      ctx.lineTo(-s * 0.3, s * 0.72);
      ctx.lineTo(-s * 0.08, s * 1.3);
      ctx.lineTo(s * 0.22, s * 0.8);
      ctx.lineTo(s * 0.6, s * 0.55);
      ctx.lineTo(s, 0);
      ctx.closePath();
      ctx.fill();
      // Grass cap.
      ctx.fillStyle = '#4fd0a0';
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.2, -s * 0.05, s * 0.6, s * 0.08, 0, 0, TAU);
      ctx.fill();
      // A tiny tree and a lit hut.
      ctx.fillStyle = '#2f9c84';
      ctx.beginPath();
      ctx.arc(-s * 0.35, -s * 0.42, s * 0.26, 0, TAU);
      ctx.arc(-s * 0.18, -s * 0.3, s * 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3a2a66';
      ctx.fillRect(-s * 0.37, -s * 0.2, s * 0.06, s * 0.2);
      ctx.fillStyle = '#efe6f6';
      ctx.fillRect(s * 0.2, -s * 0.3, s * 0.3, s * 0.3);
      ctx.fillStyle = '#e86a8f';
      ctx.beginPath();
      ctx.moveTo(s * 0.14, -s * 0.3);
      ctx.lineTo(s * 0.35, -s * 0.52);
      ctx.lineTo(s * 0.56, -s * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(s * 0.3, -s * 0.2, s * 0.1, s * 0.12);
      // Waterfall off the edge.
      const fall = ctx.createLinearGradient(0, 0, 0, s * 1.6);
      fall.addColorStop(0, 'rgba(190,235,255,0.85)');
      fall.addColorStop(1, 'rgba(190,235,255,0)');
      ctx.fillStyle = fall;
      const wob = Math.sin(v.t * 6 + k) * s * 0.01;
      ctx.fillRect(s * 0.66 + wob, s * 0.02, s * 0.09, s * 1.6);
      ctx.restore();
    }
  }

  private drawLanterns(v: View, alt: number): void {
    const vis = 1 - smoothstep(55, 85, alt);
    if (vis <= 0.01) return;
    const { ctx, w, h } = v;
    const span = 26;
    for (let i = 0; i < 16; i++) {
      // Each lantern rises steadily and wraps around a tall window centred on the camera.
      const rise = 0.28 + hashUnit(i, 91) * 0.3;
      const raw = hashUnit(i, 92) * span + v.t * rise;
      const rel = (((raw - v.camY * 0.75) % span) + span) % span - span / 2;
      const depth = 0.5 + hashUnit(i, 93) * 0.45;
      const y = v.anchorY - rel * v.u * depth;
      if (y < -20 || y > h + 20) continue;
      const x = hashUnit(i, 94) * w + Math.sin(v.t * 0.5 + i * 1.9) * v.u * 0.5;
      const s = v.u * 0.16 * depth;
      const flick = 0.75 + 0.25 * Math.sin(v.t * 7 + i * 2.3);
      drawGlow(ctx, '#ffb65c', x, y, s * 5.5, 0.55 * vis * flick);
      ctx.fillStyle = `rgba(255,214,150,${(0.95 * vis).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.7, y + s);
      ctx.lineTo(x - s, y - s * 0.7);
      ctx.quadraticCurveTo(x, y - s * 1.5, x + s, y - s * 0.7);
      ctx.lineTo(x + s * 0.7, y + s);
      ctx.closePath();
      ctx.fill();
    }
  }
}
