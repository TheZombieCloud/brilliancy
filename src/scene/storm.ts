// The pawn storm: a thunderhead full of pawns that never stops climbing the rook.
// Its crest is highest where the horde piles up against the tower; the leading pawns
// scale the wall itself. Everything here takes `storm` as the height the highest climber
// reaches. (The scene works that out from the game's number: see REACH in scene.ts.)
import { PAWN_ASPECT, TOWER_HW, drawGlow, pawnSprite, stormPuff } from './sprites.ts';
import type { View } from './util.ts';
import { INK, TAU, clamp, hashUnit, sparkle, sx, sy } from './util.ts';

interface Bolt {
  points: [number, number][]; // world units
  life: number;
  max: number;
  width: number;
}

/** The stretch of the world (in floor units across) that is on screen, with a margin. */
const across = (v: View): [number, number] => [-v.cx / v.u - 2, (v.w - v.cx) / v.u + 2];

/** What the mob has written on its placards. */
const SIGNS = ['RESIGN', 'BOO', '0-1', 'GG', 'h4!', '??', 'MATE', 'NO!', 'DOWN!', 'e4 e5'];
const signWidths = new Map<string, number>();

/** Width of a placard's text in ems, measured once. */
function signWidth(ctx: CanvasRenderingContext2D, text: string): number {
  let w = signWidths.get(text);
  if (w === undefined) {
    ctx.save();
    ctx.font = '900 100px Fraunces, Georgia, serif';
    w = ctx.measureText(text).width / 100;
    ctx.restore();
    // Until the typeface has loaded the measurement is of the fallback: do not keep it.
    if (document.fonts?.check('900 100px Fraunces') ?? true) signWidths.set(text, w);
  }
  return w;
}

/**
 * Whatever a pawn has brought with it, drawn behind it. The pawn stands with its feet at
 * the origin and is `H` tall; `kit` is its own random number.
 */
function carry(ctx: CanvasRenderingContext2D, kit: number, H: number, id: number, t: number, far: boolean): void {
  const W = H * PAWN_ASPECT;
  const wood = far ? '#4b3a5e' : '#5d4636';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kit < 0.1) {
    // A placard.
    const text = SIGNS[Math.floor(hashUnit(id, 611) * SIGNS.length)];
    const fs = H * 0.25;
    const bw = signWidth(ctx, text) * fs + H * 0.2;
    const bh = H * 0.42;
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.5, H * 0.055);
    ctx.beginPath();
    ctx.moveTo(W * 0.3, -H * 0.4);
    ctx.lineTo(W * 0.36, -H * 1.2);
    ctx.stroke();
    ctx.save();
    ctx.translate(W * 0.37, -H * 1.36);
    ctx.rotate(Math.sin(t * 3.1 + id) * 0.07 + (hashUnit(id, 612) - 0.5) * 0.16);
    ctx.fillStyle = far ? '#c9bba3' : '#f3e5c5';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.2, H * 0.035);
    ctx.beginPath();
    ctx.rect(-bw / 2, -bh / 2, bw, bh);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `900 ${fs.toFixed(1)}px Fraunces, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, fs * 0.06);
    ctx.restore();
  } else if (kit < 0.21) {
    // A torch.
    const tx = -W * 0.4;
    const ty = -H * 1.08;
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.5, H * 0.06);
    ctx.beginPath();
    ctx.moveTo(-W * 0.3, -H * 0.4);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    const flick = 0.8 + 0.2 * Math.sin(t * 13 + id * 2.1);
    const lean = Math.sin(t * 7 + id) * H * 0.03;
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath();
    ctx.moveTo(tx - H * 0.09, ty);
    ctx.quadraticCurveTo(tx - H * 0.11, ty - H * 0.16 * flick, tx + lean, ty - H * 0.34 * flick);
    ctx.quadraticCurveTo(tx + H * 0.11, ty - H * 0.16 * flick, tx + H * 0.09, ty);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe07a';
    ctx.beginPath();
    ctx.moveTo(tx - H * 0.045, ty);
    ctx.quadraticCurveTo(tx - H * 0.05, ty - H * 0.09 * flick, tx + lean * 0.5, ty - H * 0.19 * flick);
    ctx.quadraticCurveTo(tx + H * 0.05, ty - H * 0.09 * flick, tx + H * 0.045, ty);
    ctx.closePath();
    ctx.fill();
    drawGlow(ctx, '#ff9a4a', tx, ty - H * 0.12, H * (far ? 0.6 : 0.85), (far ? 0.4 : 0.6) * flick);
  } else if (kit < 0.28) {
    // A pitchfork.
    const tx = W * 0.42;
    const ty = -H * 1.06;
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.5, H * 0.05);
    ctx.beginPath();
    ctx.moveTo(W * 0.3, -H * 0.4);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = far ? '#7d7499' : '#b4abcf';
    ctx.lineWidth = Math.max(1.2, H * 0.04);
    ctx.beginPath();
    ctx.moveTo(tx - H * 0.11, ty - H * 0.22);
    ctx.lineTo(tx - H * 0.11, ty);
    ctx.lineTo(tx + H * 0.11, ty);
    ctx.lineTo(tx + H * 0.11, ty - H * 0.22);
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx, ty - H * 0.25);
    ctx.stroke();
  } else if (kit < 0.34) {
    // A pennant.
    const tx = -W * 0.38;
    const ty = -H * 1.36;
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.5, H * 0.05);
    ctx.beginPath();
    ctx.moveTo(-W * 0.3, -H * 0.4);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    const wave = Math.sin(t * 6 + id) * H * 0.04;
    ctx.fillStyle = far ? '#8d2f52' : '#c43a5e';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, H * 0.03);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - H * 0.5, ty + H * 0.13 + wave);
    ctx.lineTo(tx, ty + H * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** Something on a pawn's head, drawn over it. */
function hat(ctx: CanvasRenderingContext2D, pick: number, H: number, far: boolean): void {
  const top = -H * 0.9;
  const r = H * 0.165;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, H * 0.03);
  if (pick < 0.09) {
    // A helmet with a spike.
    ctx.fillStyle = far ? '#8078a0' : '#b1a8cc';
    ctx.beginPath();
    ctx.arc(0, top + r * 0.75, r * 1.08, Math.PI, TAU);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, top - r * 0.25);
    ctx.lineTo(0, top - r * 0.9);
    ctx.lineTo(r * 0.2, top - r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (pick < 0.16) {
    // A saucepan.
    ctx.fillStyle = far ? '#5a5378' : '#7b7399';
    ctx.beginPath();
    ctx.rect(-r * 1.05, top - r * 0.5, r * 2.1, r * 1.15);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, H * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 1.05, top - r * 0.1);
    ctx.lineTo(r * 2.2, top - r * 0.3);
    ctx.stroke();
  } else if (pick < 0.22) {
    // A paper hat.
    ctx.fillStyle = far ? '#c9bba3' : '#f3e5c5';
    ctx.beginPath();
    ctx.moveTo(-r * 1.15, top + r * 0.55);
    ctx.lineTo(0, top - r * 0.95);
    ctx.lineTo(r * 1.15, top + r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

export class Storm {
  /** Lightning flash, 0–1, decays quickly. */
  flash = 0;
  /** Extra bounce in the horde (after a blunder, or when they are about to win). */
  excite = 0;
  /** Seconds of "stunned" visuals left after a brilliancy knocks the storm back. */
  stun = 0;
  /** Set when a bolt strikes, so the game can play thunder. */
  onThunder: (strength: number) => void = () => {};

  private bolts: Bolt[] = [];
  private nextBolt = 2.5;

  /**
   * Height of the surface the horde stands on, at a horizontal position (world units).
   * It heaps up against the tower. Pawns are about one floor tall, so at the tower their
   * heads — and the highest climber — reach exactly `storm`.
   */
  crest(wx: number, storm: number, t: number): number {
    const pile = Math.exp(-((wx / 2.9) * (wx / 2.9)));
    return storm - 1.94 + pile * 1.02 + Math.sin(wx * 0.9 + t * 1.25) * 0.11 + Math.sin(wx * 2.3 - t * 0.8) * 0.06;
  }

  update(v: View, storm: number, danger: number, active: boolean): void {
    this.flash = Math.max(0, this.flash - v.dt * 5.5);
    this.excite = Math.max(0, this.excite - v.dt * 0.6);
    this.stun = Math.max(0, this.stun - v.dt);
    this.bolts = this.bolts.filter((b) => (b.life += v.dt) < b.max);
    this.nextBolt -= v.dt;
    if (this.nextBolt <= 0 && active) {
      // More lightning the closer the storm gets.
      this.nextBolt = (1.6 + Math.random() * 4.2) * (1 - danger * 0.6);
      const [x0, x1] = across(v);
      const wx = x0 + 2 + Math.random() * (x1 - x0 - 4);
      if (sy(v, storm) < v.h + v.u * 3) this.strike(wx, storm, 0.45 + Math.random() * 0.35, false);
    }
  }

  /** A bolt at world x. `toTower` aims it up the tower wall for the big moments. */
  strike(wx: number, storm: number, strength: number, toTower: boolean, topY?: number): void {
    const points: [number, number][] = [];
    const y0 = toTower && topY !== undefined ? topY : storm + 1.2 + Math.random() * 2.6;
    const y1 = storm - 1.2;
    const steps = 9;
    let x = wx;
    for (let i = 0; i <= steps; i++) {
      const p = i / steps;
      points.push([x, y0 + (y1 - y0) * p]);
      x += (Math.random() - 0.5) * 0.9;
    }
    this.bolts.push({ points, life: 0, max: 0.2 + strength * 0.14, width: 0.05 + strength * 0.07 });
    // Sometimes a fork.
    if (Math.random() < 0.55) {
      const from = points[3 + Math.floor(Math.random() * 3)];
      const fork: [number, number][] = [from];
      let fx = from[0];
      let fy = from[1];
      const dir = Math.random() > 0.5 ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        fx += dir * (0.3 + Math.random() * 0.5);
        fy -= 0.3 + Math.random() * 0.35;
        fork.push([fx, fy]);
      }
      this.bolts.push({ points: fork, life: 0, max: 0.16 + strength * 0.1, width: 0.03 + strength * 0.03 });
    }
    this.flash = Math.max(this.flash, strength);
    this.onThunder(strength);
  }

  // ───────────────────────────── behind the tower ─────────────────────────────

  drawBack(v: View, storm: number): void {
    const { ctx, w, h } = v;
    const topY = sy(v, storm + 4);
    if (topY > h) return;

    // The air above the storm darkens as it approaches.
    const loom = ctx.createLinearGradient(0, sy(v, storm + 5.5), 0, sy(v, storm - 0.5));
    loom.addColorStop(0, 'rgba(18,10,40,0)');
    loom.addColorStop(1, 'rgba(18,10,40,0.82)');
    ctx.fillStyle = loom;
    ctx.fillRect(0, sy(v, storm + 5.5), w, h);

    // Thunderheads towering behind the horde.
    const [x0, x1] = across(v);
    const span = x1 - x0 + 4;
    const spacing = 2.3;
    const count = Math.ceil(span / spacing) + 1;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < count; i++) {
        const drift = v.t * (0.12 + row * 0.1) * (row ? -1 : 1);
        const wx = ((((i * spacing + drift + hashUnit(i, 200 + row) * 1.2) % span) + span) % span) + x0 - 2;
        const size = (3.4 + hashUnit(i, 210 + row) * 2.6) * v.u;
        const lift = (row ? 1.3 : 2.3) + hashUnit(i, 220 + row) * 1.3 + Math.sin(v.t * 0.5 + i * 1.7) * 0.15;
        const y = sy(v, this.crest(wx, storm, v.t) + lift);
        ctx.globalAlpha = row ? 0.95 : 0.8;
        ctx.drawImage(stormPuff(2), sx(v, wx) - size / 2, y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;

    this.drawBolts(v);
    if (this.flash > 0.01) {
      // The whole cloud lights up from inside.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(150,120,255,${(this.flash * 0.22).toFixed(3)})`;
      ctx.fillRect(0, sy(v, storm + 4.5), w, h);
      ctx.restore();
    }
  }

  private drawBolts(v: View): void {
    if (!this.bolts.length) return;
    const { ctx } = v;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const b of this.bolts) {
      const p = b.life / b.max;
      // Flicker: two pulses.
      const a = Math.max(0, Math.sin(p * Math.PI) * (0.6 + 0.4 * Math.sin(p * 40)));
      if (a <= 0.02) continue;
      for (const [width, color] of [
        [b.width * 5, `rgba(150,110,255,${(a * 0.35).toFixed(3)})`],
        [b.width * 2, `rgba(210,190,255,${(a * 0.8).toFixed(3)})`],
        [b.width * 0.8, `rgba(255,255,255,${a.toFixed(3)})`],
      ] as [number, string][]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, width * v.u);
        ctx.beginPath();
        b.points.forEach(([x, y], i) => (i ? ctx.lineTo(sx(v, x), sy(v, y)) : ctx.moveTo(sx(v, x), sy(v, y))));
        ctx.stroke();
      }
      const [hx, hy] = b.points[0];
      drawGlow(ctx, '#b79cff', sx(v, hx), sy(v, hy), v.u * 4.5, a * 0.7);
    }
    ctx.restore();
  }

  // ───────────────────────────── in front of the tower ─────────────────────────────

  drawFront(v: View, storm: number, danger: number): void {
    const { ctx, w, h } = v;
    if (sy(v, storm + 1.5) > h + v.u) return;
    const [x0, x1] = across(v);
    const span = x1 - x0;
    const t = v.t;
    const hop = 1 + this.excite * 1.4;

    // The body of the storm: solid, so the floors it has taken are gone from view.
    const body = ctx.createLinearGradient(0, sy(v, storm), 0, sy(v, storm - 5));
    body.addColorStop(0, '#2a1c50');
    body.addColorStop(0.45, '#130b29');
    body.addColorStop(1, '#090513');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, h + 2);
    const step = 0.4;
    for (let wx = x0; wx <= x1 + step; wx += step) ctx.lineTo(sx(v, wx), sy(v, this.crest(wx, storm, t) - 0.3));
    ctx.lineTo(w, h + 2);
    ctx.closePath();
    ctx.fill();

    const row = (tone: number, spacing: number, lift: number, scale: number, seed: number) => {
      const size = scale * v.u;
      const pw = size * PAWN_ASPECT;
      const sprite = pawnSprite(tone);
      const first = Math.floor(x0 / spacing) - 1;
      const last = Math.ceil(x1 / spacing) + 1;
      for (let i = first; i <= last; i++) {
        const wx = (i + (hashUnit(i, seed) - 0.5) * 0.7) * spacing;
        // Keep the nearest rows clear of the tower face: that space belongs to the climbers.
        if (tone === 0 && Math.abs(wx) < TOWER_HW + 0.2) continue;
        const phase = hashUnit(i, seed + 1) * TAU;
        const speed = 3.2 + hashUnit(i, seed + 2) * 2.6;
        const bounce = Math.pow(Math.abs(Math.sin(t * speed * 0.5 + phase)), 1.6) * 0.2 * hop;
        const s = 0.82 + hashUnit(i, seed + 3) * 0.36;
        const y = this.crest(wx, storm, t) + lift + bounce;
        const px = sx(v, wx);
        const py = sy(v, y);
        const tilt = Math.sin(t * speed * 0.5 + phase + 0.8) * 0.13 * hop;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(tilt);
        // The two nearer rows have come equipped: placards, torches, pitchforks, hats.
        if (tone < 2) carry(ctx, hashUnit(i, seed + 7), size * s, i * 7 + seed, t, tone === 1);
        ctx.drawImage(sprite, (-pw * s) / 2, -size * s, pw * s, size * s);
        if (tone < 2) hat(ctx, hashUnit(i, seed + 8), size * s, tone === 1);
        ctx.restore();
      }
    };

    const puffs = (variant: number, spacing: number, lift: number, sizeUnits: number, seed: number, speed: number) => {
      const count = Math.ceil(span / spacing) + 2;
      const total = count * spacing;
      for (let i = 0; i < count; i++) {
        const wx = ((((i * spacing + t * speed + hashUnit(i, seed) * spacing) % total) + total) % total) + x0 - spacing;
        const size = sizeUnits * (0.85 + hashUnit(i, seed + 1) * 0.4) * v.u;
        const y = sy(v, this.crest(wx, storm, t) + lift + Math.sin(t * 0.9 + i * 2.1) * 0.08);
        ctx.drawImage(stormPuff(variant), sx(v, wx) - size / 2, y - size / 2, size, size);
      }
    };

    // Back to front: far pawns, cloud, nearer pawns, cloud, nearest pawns, mist.
    row(2, 0.62, 0.0, 0.78, 300);
    puffs(2, 1.5, -0.75, 2.6, 400, 0.22);
    row(1, 0.72, -0.3, 0.98, 320);
    puffs(1, 1.7, -1.15, 2.9, 420, -0.18);
    this.drawClimbers(v, storm, hop);
    row(0, 0.86, -0.72, 1.22, 340);
    puffs(0, 2.0, -1.8, 3.3, 440, 0.3);
    this.drawEyes(v, storm, x0, x1);

    // Heat-glow along the crest, redder as the danger grows.
    drawGlow(ctx, danger > 0.5 ? '#ff4d7a' : '#a66bff', sx(v, 0), sy(v, storm - 0.2), v.u * (4.5 + danger * 2), 0.28 + danger * 0.3);
    if (this.flash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(170,140,255,${(this.flash * 0.16).toFixed(3)})`;
      ctx.fillRect(0, sy(v, storm + 1.5), w, h);
      ctx.restore();
    }

    if (this.stun > 0) {
      // Dazed: little stars circle over the horde.
      const a = clamp(this.stun / 0.6);
      for (let k = 0; k < 7; k++) {
        const wx = (k - 3) * 1.7 + Math.sin(k * 5.1) * 0.5;
        const cy = this.crest(wx, storm, t) + 1.35;
        for (let j = 0; j < 3; j++) {
          const ang = t * 5 + (j * TAU) / 3 + k;
          sparkle(ctx, sx(v, wx + Math.cos(ang) * 0.42), sy(v, cy + Math.sin(ang) * 0.13), v.u * 0.16 * a, '#ffe58a');
        }
      }
    }
  }

  /**
   * Further down, where it is too dark to see the pawns: their eyes. Pairs of them, opening
   * and closing, all the way to the bottom of the screen.
   */
  private drawEyes(v: View, storm: number, x0: number, x1: number): void {
    const { ctx, h, t } = v;
    const cellW = 1.35;
    const cellH = 1.05;
    const first = Math.floor(x0 / cellW);
    const last = Math.ceil(x1 / cellW);
    for (let row = 0; row < 9; row++) {
      const depth = 2.7 + row * cellH;
      if (sy(v, storm - depth + 1) > h) break;
      // Fainter the deeper they are.
      const fade = Math.max(0.18, 0.85 - row * 0.085);
      for (let col = first; col <= last; col++) {
        const id = col * 31 + row * 977;
        if (hashUnit(id, 701) > 0.66) continue;
        const wx = (col + 0.15 + hashUnit(id, 704) * 0.7) * cellW;
        const wy = this.crest(wx, storm, 0) - depth + hashUnit(id, 705) * cellH * 0.7;
        const py = sy(v, wy);
        if (py > h + 12) continue;
        const size = v.u * (0.045 + hashUnit(id, 706) * 0.035);
        const gapX = size * 2.2;
        const px = sx(v, wx) + Math.sin(t * 0.6 + id) * size;
        // The head the eyes belong to, only just lighter than the dark around it.
        ctx.globalAlpha = fade * 0.5;
        ctx.fillStyle = '#34265f';
        ctx.beginPath();
        ctx.arc(px, py + size * 0.6, size * 5.2, 0, TAU);
        ctx.fill();
        // Each pair keeps its own slow rhythm of looking and not looking.
        const open = Math.sin(t * (0.5 + hashUnit(id, 702) * 0.9) + hashUnit(id, 703) * TAU);
        if (open < -0.15) continue;
        ctx.globalAlpha = fade * Math.min(1, (open + 0.15) * 4);
        ctx.fillStyle = '#ff6a88';
        ctx.beginPath();
        ctx.ellipse(px - gapX, py, size, size * 1.25, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(px + gapX, py, size, size * 1.25, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The vanguard: pawns scaling the tower wall, always a little higher than the rest. */
  private drawClimbers(v: View, storm: number, hop: number): void {
    const { ctx } = v;
    const sprite = pawnSprite(0);
    const size = 0.94 * v.u;
    const pw = size * PAWN_ASPECT;
    const n = 7;
    for (let k = 0; k < n; k++) {
      const wx = -TOWER_HW + 0.2 + (k / (n - 1)) * (TOWER_HW * 2 - 0.4);
      const period = 2.1 + hashUnit(k, 501) * 1.5;
      const p = (v.t / period + hashUnit(k, 502)) % 1;
      // Three scrambling hops up the wall, then a slip back down into the pile.
      let climb: number;
      let reach = 0;
      if (p < 0.78) {
        const q = (p / 0.78) * 3;
        const stage = Math.floor(q);
        const f = q - stage;
        climb = (stage + (1 - Math.pow(1 - f, 3))) / 3;
        reach = Math.sin(f * Math.PI) * 0.06;
      } else {
        const f = (p - 0.78) / 0.22;
        climb = 1 - f * f;
      }
      const y = storm - 2.44 + climb * 1.5 + reach * hop;
      const tilt = Math.sin(v.t * 7 + k * 2.3) * 0.16;
      ctx.save();
      ctx.translate(sx(v, wx), sy(v, y));
      ctx.rotate(tilt);
      ctx.drawImage(sprite, -pw / 2, -size, pw, size);
      ctx.restore();
    }
  }
}
