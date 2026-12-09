// The things people have left on the tower: washing, window boxes, a lantern, chalk marks,
// ivy up the first few floors, somebody at a window. Each floor decides what it has from
// its own number, so the tower is the same tower every time you climb it.
//
// Everything here is drawn in floor units with y pointing up, from the bottom centre of
// the floor it belongs to.
import { drawGlow } from './sprites.ts';
import type { View } from './util.ts';
import { INK, TAU, hashUnit, local, noise1, roundRect, sx, sy } from './util.ts';

export type Story = 'none' | 'banner' | 'laundry' | 'chalk' | 'lantern' | 'poster';

/** What a plain stretch of wall carries, if anything. */
export function storyFor(index: number): Story {
  const r = hashUnit(index, 111);
  if (r < 0.09) return 'banner';
  if (r < 0.17) return 'laundry';
  if (r < 0.25) return 'chalk';
  if (r < 0.31) return 'lantern';
  if (r < 0.35) return 'poster';
  return 'none';
}

// ───────────────────────────── windows ─────────────────────────────

/** A box of flowers on the sill of the window at `wx`. */
export function flowerBox(v: View, x: number, y: number, wx: number, index: number): void {
  const ctx = local(v, x + wx, y);
  ctx.fillStyle = '#8a5433';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.03;
  roundRect(ctx, -0.27, 0.0, 0.54, 0.12, 0.025);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4aa87a';
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    ctx.arc(-0.21 + k * 0.105, 0.14 + (k % 2) * 0.025, 0.062, 0, TAU);
    ctx.fill();
  }
  const colors = ['#ff7d9c', '#ffd166', '#fff4dc'];
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = colors[(k + index) % 3];
    ctx.beginPath();
    ctx.arc(-0.19 + k * 0.125 + (hashUnit(index, 150 + k) - 0.5) * 0.04, 0.19 + hashUnit(index, 160 + k) * 0.05, 0.038, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Somebody at a lit window: one of the other pieces, pottering about inside. */
export function resident(v: View, x: number, y: number, wx: number, index: number): void {
  const ctx = local(v, x + wx, y);
  // Keep them behind the glass.
  ctx.beginPath();
  ctx.moveTo(-0.15, 0.12);
  ctx.lineTo(-0.15, 0.53);
  ctx.arc(0, 0.53, 0.15, Math.PI, 0, true);
  ctx.lineTo(0.15, 0.12);
  ctx.closePath();
  ctx.clip();

  // They wander across, out of sight, and back.
  const walk = Math.sin(v.t * (0.22 + hashUnit(index, 171) * 0.2) + index * 1.7);
  ctx.translate(walk * 0.24, Math.abs(Math.sin(v.t * 2.2 + index)) * 0.012);
  ctx.fillStyle = 'rgba(74,34,44,0.82)';
  const who = Math.floor(hashUnit(index, 172) * 3);
  ctx.beginPath();
  if (who === 0) {
    // A knight.
    ctx.moveTo(-0.1, 0.1);
    ctx.lineTo(-0.09, 0.34);
    ctx.quadraticCurveTo(-0.07, 0.5, 0.01, 0.56);
    ctx.lineTo(0.02, 0.61);
    ctx.lineTo(0.06, 0.52);
    ctx.lineTo(0.15, 0.4);
    ctx.lineTo(0.13, 0.33);
    ctx.lineTo(0.04, 0.36);
    ctx.quadraticCurveTo(0.09, 0.22, 0.1, 0.1);
  } else if (who === 1) {
    // A bishop.
    ctx.moveTo(-0.11, 0.1);
    ctx.quadraticCurveTo(-0.03, 0.26, -0.04, 0.38);
    ctx.quadraticCurveTo(-0.09, 0.46, 0, 0.6);
    ctx.quadraticCurveTo(0.09, 0.46, 0.04, 0.38);
    ctx.quadraticCurveTo(0.03, 0.26, 0.11, 0.1);
  } else {
    // A pawn who stayed home.
    ctx.moveTo(-0.11, 0.1);
    ctx.quadraticCurveTo(-0.02, 0.24, -0.04, 0.4);
    ctx.lineTo(0.04, 0.4);
    ctx.quadraticCurveTo(0.02, 0.24, 0.11, 0.1);
    ctx.closePath();
    ctx.moveTo(0.078, 0.45);
    ctx.arc(0, 0.45, 0.078, 0, TAU);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Something awake in a dark window. */
export function eyesInTheDark(v: View, x: number, y: number, wx: number, index: number): void {
  const t = v.t * 0.7 + hashUnit(index, 181) * 9;
  if (t % 4.3 < 0.16) return; // a blink
  const lookX = Math.sin(v.t * 0.45 + index) * 0.035;
  const ex = sx(v, x + wx + lookX);
  const ey = sy(v, y + 0.42);
  const { ctx } = v;
  ctx.fillStyle = '#ffe07a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex + side * v.u * 0.048, ey, Math.max(0.8, v.u * 0.026), 0, TAU);
    ctx.fill();
  }
  drawGlow(ctx, '#ffd166', ex, ey, v.u * 0.3, 0.35);
}

// ───────────────────────────── the wall ─────────────────────────────

/** A line of washing strung across the face of the tower. */
export function laundry(v: View, x: number, y: number, index: number): void {
  const ctx = local(v, x, y);
  const x0 = -1.22;
  const x1 = 1.2;
  const y0 = 0.84;
  const y1 = 0.8;
  const sag = 0.58 + Math.sin(v.t * 1.3 + index) * 0.012;
  ctx.strokeStyle = 'rgba(42,35,68,0.85)';
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(0, sag, x1, y1);
  ctx.stroke();

  const first = Math.floor(hashUnit(index, 191) * 4);
  for (let k = 0; k < 4; k++) {
    const p = 0.17 + k * 0.22;
    const q = 1 - p;
    const px = q * q * x0 + 2 * q * p * 0 + p * p * x1;
    const py = q * q * y0 + 2 * q * p * sag + p * p * y1;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.sin(v.t * 1.9 + k * 1.3 + index) * 0.11);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.024;
    ctx.beginPath();
    switch ((first + k) % 4) {
      case 0: // a sock
        ctx.moveTo(-0.05, 0);
        ctx.lineTo(0.05, 0);
        ctx.lineTo(0.05, -0.16);
        ctx.lineTo(0.13, -0.2);
        ctx.quadraticCurveTo(0.15, -0.28, 0.07, -0.28);
        ctx.lineTo(-0.05, -0.27);
        ctx.closePath();
        ctx.fillStyle = '#ff7d9c';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff4dc';
        ctx.fillRect(-0.05, -0.055, 0.1, 0.04);
        break;
      case 1: // a shirt
        ctx.moveTo(-0.1, 0);
        ctx.lineTo(0.1, 0);
        ctx.lineTo(0.2, -0.1);
        ctx.lineTo(0.15, -0.15);
        ctx.lineTo(0.1, -0.11);
        ctx.lineTo(0.1, -0.27);
        ctx.lineTo(-0.1, -0.27);
        ctx.lineTo(-0.1, -0.11);
        ctx.lineTo(-0.15, -0.15);
        ctx.lineTo(-0.2, -0.1);
        ctx.closePath();
        ctx.fillStyle = '#fff4dc';
        ctx.fill();
        ctx.stroke();
        break;
      case 2: // the royal shorts
        ctx.moveTo(-0.11, 0);
        ctx.lineTo(0.11, 0);
        ctx.lineTo(0.13, -0.19);
        ctx.lineTo(0.03, -0.19);
        ctx.lineTo(0, -0.1);
        ctx.lineTo(-0.03, -0.19);
        ctx.lineTo(-0.13, -0.19);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e8476a';
        for (const [hx, hy] of [
          [-0.06, -0.06],
          [0.05, -0.05],
          [-0.07, -0.14],
          [0.07, -0.14],
          [0, -0.04],
        ]) {
          ctx.beginPath();
          ctx.arc(hx, hy, 0.016, 0, TAU);
          ctx.fill();
        }
        break;
      default: // a towel
        ctx.rect(-0.09, -0.26, 0.18, 0.26);
        ctx.fillStyle = '#45b9a8';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff4dc';
        ctx.fillRect(-0.078, -0.2, 0.156, 0.03);
        ctx.fillRect(-0.078, -0.1, 0.156, 0.03);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Chalk on the stones: somebody keeping score, or just passing the time. */
export function chalk(v: View, x: number, y: number, index: number): void {
  const ctx = local(v, x + (hashUnit(index, 201) - 0.5) * 1.3, y);
  ctx.rotate((hashUnit(index, 202) - 0.5) * 0.3);
  ctx.strokeStyle = 'rgba(255,250,240,0.72)';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  switch (Math.floor(hashUnit(index, 203) * 5)) {
    case 0: // a tally of five
      for (let k = 0; k < 4; k++) {
        const tx = -0.15 + k * 0.1;
        ctx.moveTo(tx + (hashUnit(index, 210 + k) - 0.5) * 0.02, 0.3);
        ctx.lineTo(tx + (hashUnit(index, 220 + k) - 0.5) * 0.03, 0.62);
      }
      ctx.moveTo(-0.24, 0.36);
      ctx.lineTo(0.24, 0.58);
      break;
    case 1: // a heart
      ctx.moveTo(0, 0.3);
      ctx.bezierCurveTo(-0.3, 0.5, -0.12, 0.72, 0, 0.56);
      ctx.bezierCurveTo(0.12, 0.72, 0.3, 0.5, 0, 0.3);
      break;
    case 2: // a crown
      ctx.moveTo(-0.2, 0.3);
      ctx.lineTo(-0.22, 0.56);
      ctx.lineTo(-0.1, 0.43);
      ctx.lineTo(0, 0.62);
      ctx.lineTo(0.1, 0.43);
      ctx.lineTo(0.22, 0.56);
      ctx.lineTo(0.2, 0.3);
      ctx.closePath();
      break;
    case 3: // this way up
      ctx.moveTo(0, 0.24);
      ctx.lineTo(0.01, 0.68);
      ctx.moveTo(-0.11, 0.55);
      ctx.lineTo(0.01, 0.68);
      ctx.lineTo(0.12, 0.56);
      break;
    default: // a pawn, with a cross through it
      ctx.arc(0, 0.56, 0.07, 0, TAU);
      ctx.moveTo(-0.1, 0.28);
      ctx.lineTo(-0.03, 0.48);
      ctx.moveTo(0.1, 0.28);
      ctx.lineTo(0.03, 0.48);
      ctx.moveTo(-0.13, 0.28);
      ctx.lineTo(0.13, 0.28);
      ctx.moveTo(-0.2, 0.26);
      ctx.lineTo(0.2, 0.68);
  }
  ctx.stroke();
  ctx.restore();
}

/** A lantern on a hook. */
export function lantern(v: View, x: number, y: number, index: number): void {
  const lx = x + (hashUnit(index, 231) > 0.5 ? 0.7 : -0.7);
  const sway = Math.sin(v.t * 1.5 + index) * 0.07;
  const ctx = local(v, lx, y + 0.86);
  ctx.rotate(sway);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffc35a';
  roundRect(ctx, -0.085, -0.4, 0.17, 0.24, 0.03);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-0.11, -0.16);
  ctx.lineTo(0, -0.09);
  ctx.lineTo(0.11, -0.16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff6c2';
  ctx.beginPath();
  ctx.arc(0, -0.29, 0.04, 0, TAU);
  ctx.fill();
  ctx.restore();
  const flick = 0.8 + 0.2 * Math.sin(v.t * 9 + index * 3);
  drawGlow(v.ctx, '#ffb24d', sx(v, lx + sway * 0.3), sy(v, y + 0.57), v.u * 0.8, 0.6 * flick);
}

/** A notice somebody has pinned up. It has a pawn on it. */
export function poster(v: View, x: number, y: number, index: number): void {
  const ctx = local(v, x + (hashUnit(index, 241) - 0.5) * 1.1, y);
  ctx.translate(0, 0.47);
  ctx.rotate((hashUnit(index, 242) - 0.5) * 0.16);
  ctx.fillStyle = '#f0e2bf';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.026;
  ctx.beginPath();
  ctx.rect(-0.2, -0.27, 0.4, 0.54);
  ctx.fill();
  ctx.stroke();
  // The mugshot.
  ctx.fillStyle = '#3b2b6b';
  ctx.beginPath();
  ctx.arc(0, 0.09, 0.07, 0, TAU);
  ctx.moveTo(-0.11, -0.12);
  ctx.quadraticCurveTo(0, 0.1, 0.11, -0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff5d7c';
  ctx.fillRect(-0.045, 0.085, 0.03, 0.022);
  ctx.fillRect(0.015, 0.085, 0.03, 0.022);
  // Two lines of writing nobody will read.
  ctx.strokeStyle = 'rgba(42,35,68,0.6)';
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.moveTo(-0.13, -0.17);
  ctx.lineTo(0.13, -0.17);
  ctx.moveTo(-0.09, -0.22);
  ctx.lineTo(0.08, -0.22);
  ctx.stroke();
  ctx.fillStyle = '#d9415f';
  ctx.beginPath();
  ctx.arc(0, 0.23, 0.025, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** A banner hanging from the wall. */
export function banner(v: View, x: number, y: number, index: number): void {
  const side = hashUnit(index, 112) > 0.5 ? 0.72 : -0.72;
  const sway = Math.sin(v.t * 2.2 + index) * 0.04;
  const ctx = local(v, x + side, y + 0.92);
  ctx.fillStyle = hashUnit(index, 113) > 0.5 ? '#7b5cf0' : '#d6507c';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.028;
  ctx.beginPath();
  ctx.moveTo(-0.25, 0);
  ctx.lineTo(0.25, 0);
  ctx.lineTo(0.25 + sway, -0.78);
  ctx.lineTo(sway, -0.6);
  ctx.lineTo(-0.25 + sway, -0.78);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffdc82';
  ctx.fillRect(-0.27, -0.03, 0.54, 0.07);
  ctx.translate(sway * 0.4, -0.32);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-0.05, -0.05, 0.1, 0.1);
  ctx.restore();
}

// ───────────────────────────── ivy ─────────────────────────────

/** How far up each side of the tower the ivy has got (floors). */
const IVY = [
  { side: -1, top: 9.4, seed: 71 },
  { side: 1, top: 5.2, seed: 83 },
];

/** Ivy growing up the first floors. Drawn per floor so it grows in (and crumbles) with them. */
export function ivy(v: View, x: number, y: number, index: number): void {
  for (const vine of IVY) {
    if (index >= vine.top) continue;
    // It keeps to the edge of the wall, clear of the windows.
    const at = (h: number) => vine.side * (1.42 - noise1(h * 0.85, vine.seed) * 0.34);
    const ctx = local(v, x, y);
    const top = Math.min(1, vine.top - index);
    ctx.strokeStyle = '#2c6a5c';
    ctx.lineWidth = 0.026;
    ctx.beginPath();
    for (let k = 0; k <= 5; k++) {
      const h = (k / 5) * top;
      if (k === 0) ctx.moveTo(at(index + h), h);
      else ctx.lineTo(at(index + h), h);
    }
    ctx.stroke();
    // Leaves, thinning out toward the top of the vine.
    const leaves = Math.round(10 * (1 - (index / vine.top) * 0.55));
    for (let k = 0; k < leaves; k++) {
      const h = hashUnit(index * 13 + k, vine.seed + 1) * top;
      const out = (hashUnit(index * 13 + k, vine.seed + 2) - 0.5) * 0.34;
      const size = 0.065 + hashUnit(index * 13 + k, vine.seed + 3) * 0.055;
      ctx.fillStyle = ['#3f9c7a', '#5cbf8f', '#2f7f6b'][k % 3];
      ctx.beginPath();
      ctx.ellipse(at(index + h) + out, h, size, size * 0.66, out * 4 + k, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}
