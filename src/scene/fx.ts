// Effects: particles, shockwave rings, beams of light, god rays, floating text,
// screen flash and camera shake. Positions are in world units (floors), so effects stay
// attached to the tower while the camera moves.
import { PAWN_ASPECT, drawGlow, pawnSprite } from './sprites.ts';
import type { View } from './util.ts';
import { TAU, clamp, easeOutBack, easeOutCubic, rgba, sx, sy } from './util.ts';

export type Shape = 'dot' | 'spark' | 'diamond' | 'star' | 'chunk' | 'smoke' | 'pawn' | 'crown' | 'cup';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Downward acceleration in floors/s². */
  gravity: number;
  /** Fraction of velocity kept each second (1 = no drag). */
  drag: number;
  life: number;
  max: number;
  /** Size in floors. */
  size: number;
  color: string;
  shape: Shape;
  rot: number;
  spin: number;
  /** Drawn with additive blending (light) rather than as a solid. */
  glow: boolean;
}

interface Ring {
  x: number;
  y: number;
  from: number;
  to: number;
  life: number;
  max: number;
  color: string;
  width: number;
  squash: number;
}

interface Beam {
  x: number;
  y: number;
  life: number;
  max: number;
  color: string;
  width: number;
}

interface Popup {
  x: number;
  /** Height above the king's feet: the words go up with the tower. */
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
  delay: number;
  /** Each one is lettered a little off level. */
  tilt: number;
}

const MAX_PARTICLES = 520;

export class Fx {
  private parts: Particle[] = [];
  private rings: Ring[] = [];
  private beams: Beam[] = [];
  private popups: Popup[] = [];
  private rays: { life: number; max: number; color: string; y: number } | null = null;
  private flashColor = '#ffffff';
  private flashAlpha = 0;
  private flashFade = 3;
  private trauma = 0;
  /** Reduce shake and flashes for players who ask for less motion. */
  calm = false;
  /** World height of the king's feet this frame: floating words are placed from it. */
  deckY = 0;

  clear(): void {
    this.parts = [];
    this.rings = [];
    this.beams = [];
    this.popups = [];
    this.rays = null;
    this.flashAlpha = 0;
    this.trauma = 0;
  }

  emit(p: Partial<Particle> & { x: number; y: number }): void {
    if (this.parts.length >= MAX_PARTICLES) this.parts.shift();
    this.parts.push({
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 1,
      life: 0,
      max: 1,
      size: 0.1,
      color: '#ffffff',
      shape: 'dot',
      rot: 0,
      spin: 0,
      glow: false,
      ...p,
    });
  }

  /** A burst of particles thrown outward from a point. */
  burst(
    x: number,
    y: number,
    count: number,
    opts: {
      colors: string[];
      shape?: Shape;
      speed?: [number, number];
      size?: [number, number];
      life?: [number, number];
      gravity?: number;
      drag?: number;
      glow?: boolean;
      up?: number;
      spread?: number;
    },
  ): void {
    const speed = opts.speed ?? [1, 4];
    const size = opts.size ?? [0.06, 0.14];
    const life = opts.life ?? [0.5, 1.1];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * TAU;
      const sp = speed[0] + Math.random() * (speed[1] - speed[0]);
      this.emit({
        x: x + (Math.random() - 0.5) * (opts.spread ?? 0),
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp + (opts.up ?? 0),
        gravity: opts.gravity ?? 6,
        drag: opts.drag ?? 0.5,
        max: life[0] + Math.random() * (life[1] - life[0]),
        size: size[0] + Math.random() * (size[1] - size[0]),
        color: opts.colors[Math.floor(Math.random() * opts.colors.length)],
        shape: opts.shape ?? 'dot',
        rot: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 12,
        glow: opts.glow ?? false,
      });
    }
  }

  ring(x: number, y: number, to: number, color: string, max = 0.7, width = 0.14, squash = 0.36, from = 0.2): void {
    this.rings.push({ x, y, from, to, life: 0, max, color, width, squash });
  }

  beam(x: number, y: number, color: string, width: number, max: number): void {
    this.beams.push({ x, y, life: 0, max, color, width });
  }

  godRays(y: number, color: string, max: number): void {
    this.rays = { life: 0, max, color, y };
  }

  /** Words that float up beside the top of the tower. `y` is measured from the king's feet. */
  popup(x: number, y: number, text: string, color: string, size = 0.9, delay = 0, max = 1.25): void {
    const tilt = (x < 0 ? -1 : 1) * (0.07 + Math.random() * 0.09);
    this.popups.push({ x, y, text, color, size, life: 0, max, delay, tilt });
  }

  flash(color: string, alpha: number, fade = 3): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, this.calm ? alpha * 0.35 : alpha);
    this.flashFade = fade;
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + (this.calm ? amount * 0.25 : amount));
  }

  /** Camera offset in pixels for this frame. */
  shakeOffset(v: View): [number, number] {
    if (this.trauma <= 0.001) return [0, 0];
    const mag = this.trauma * this.trauma * v.u * 0.55;
    return [Math.sin(v.t * 71) * mag, Math.cos(v.t * 83) * mag];
  }

  update(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * this.flashFade);
    for (const p of this.parts) {
      p.life += dt;
      p.vy -= p.gravity * dt;
      const k = Math.pow(p.drag, dt);
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
    this.rings = this.rings.filter((r) => (r.life += dt) < r.max);
    this.beams = this.beams.filter((b) => (b.life += dt) < b.max);
    for (const p of this.popups) {
      if (p.delay > 0) p.delay -= dt;
      else p.life += dt;
    }
    this.popups = this.popups.filter((p) => p.life < p.max);
    if (this.rays && (this.rays.life += dt) >= this.rays.max) this.rays = null;
  }

  // ───────────────────────────── drawing ─────────────────────────────

  /** Light that belongs behind the tower: god rays and beams from the sky. */
  drawBehind(v: View): void {
    const { ctx } = v;
    if (this.rays) {
      const r = this.rays;
      const p = r.life / r.max;
      const a = Math.sin(Math.min(1, p * 1.15) * Math.PI) * 0.9;
      const cx = sx(v, 0);
      const cy = sy(v, r.y);
      const len = Math.max(v.w, v.h) * 1.1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(cx, cy);
      ctx.rotate(v.t * 0.35);
      const n = 14;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU;
        const wide = (i % 2 ? 0.07 : 0.12) * (0.8 + 0.2 * Math.sin(v.t * 3 + i));
        const g = ctx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len);
        g.addColorStop(0, rgba(r.color, 0.5 * a));
        g.addColorStop(0.5, rgba(r.color, 0.12 * a));
        g.addColorStop(1, rgba(r.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang - wide) * len, Math.sin(ang - wide) * len);
        ctx.lineTo(Math.cos(ang + wide) * len, Math.sin(ang + wide) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      drawGlow(ctx, r.color, cx, cy, v.u * 7, 0.7 * a);
    }
    for (const b of this.beams) {
      const p = b.life / b.max;
      const a = Math.sin(Math.min(1, p * 1.3) * Math.PI);
      const x = sx(v, b.x);
      const yBottom = sy(v, b.y);
      const half = b.width * v.u * (0.6 + 0.4 * easeOutCubic(Math.min(1, p * 4)));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(x - half, 0, x + half, 0);
      g.addColorStop(0, rgba(b.color, 0));
      g.addColorStop(0.35, rgba(b.color, 0.42 * a));
      g.addColorStop(0.5, rgba('#ffffff', 0.75 * a));
      g.addColorStop(0.65, rgba(b.color, 0.42 * a));
      g.addColorStop(1, rgba(b.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - half, -10, half * 2, yBottom + 10);
      ctx.restore();
      drawGlow(ctx, b.color, x, yBottom, v.u * 3.2, 0.8 * a);
    }
  }

  drawFront(v: View): void {
    const { ctx } = v;

    for (const r of this.rings) {
      const p = r.life / r.max;
      const radius = (r.from + (r.to - r.from) * easeOutCubic(p)) * v.u;
      const a = 1 - p;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(r.color, a * 0.95);
      ctx.lineWidth = Math.max(1, r.width * v.u * (1 - p * 0.6));
      ctx.beginPath();
      ctx.ellipse(sx(v, r.x), sy(v, r.y), radius, radius * r.squash, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba('#ffffff', a * 0.5);
      ctx.lineWidth = Math.max(0.6, r.width * v.u * 0.3);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.parts) {
      const t = p.life / p.max;
      const x = sx(v, p.x);
      const y = sy(v, p.y);
      if (x < -60 || x > v.w + 60 || y < -60 || y > v.h + 60) continue;
      const s = p.size * v.u;
      const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      switch (p.shape) {
        case 'dot':
          if (p.glow) drawGlow(ctx, p.color, x, y, s * 2.4, fade);
          else {
            ctx.globalAlpha = fade;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(x, y, s, 0, TAU);
            ctx.fill();
          }
          break;
        case 'spark': {
          const len = Math.hypot(p.vx, p.vy) * 0.06 * v.u + s;
          const ang = Math.atan2(-p.vy, p.vx);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, s * 0.7);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - Math.cos(ang) * len, y - Math.sin(ang) * len);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'smoke':
          ctx.globalAlpha = fade * 0.5 * (1 - t * 0.5);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, s * (1 + t * 1.8), 0, TAU);
          ctx.fill();
          break;
        case 'pawn': {
          const pw = s * PAWN_ASPECT;
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.drawImage(pawnSprite(0), -pw / 2, -s / 2, pw, s);
          ctx.restore();
          break;
        }
        case 'cup': {
          // The king's teacup, on its way over the side.
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.strokeStyle = '#2a2344';
          ctx.lineWidth = Math.max(1, s * 0.14);
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.arc(s * 0.55, 0, s * 0.24, -Math.PI / 2, Math.PI / 2);
          ctx.stroke();
          ctx.fillStyle = '#fffdf6';
          ctx.beginPath();
          ctx.moveTo(-s * 0.55, -s * 0.4);
          ctx.lineTo(s * 0.55, -s * 0.4);
          ctx.quadraticCurveTo(s * 0.55, s * 0.36, s * 0.26, s * 0.42);
          ctx.lineTo(-s * 0.26, s * 0.42);
          ctx.quadraticCurveTo(-s * 0.55, s * 0.36, -s * 0.55, -s * 0.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'crown': {
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.fillStyle = '#ffd166';
          ctx.strokeStyle = '#2a2344';
          ctx.lineWidth = Math.max(1, s * 0.08);
          ctx.beginPath();
          ctx.moveTo(-s * 0.5, s * 0.3);
          ctx.lineTo(-s * 0.58, -s * 0.34);
          ctx.lineTo(-s * 0.26, -s * 0.04);
          ctx.lineTo(0, -s * 0.44);
          ctx.lineTo(s * 0.26, -s * 0.04);
          ctx.lineTo(s * 0.58, -s * 0.34);
          ctx.lineTo(s * 0.5, s * 0.3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          break;
        }
        default: {
          // diamond, star, chunk: small rotated polygons
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          if (p.glow) ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          if (p.shape === 'diamond') {
            // Flips as it falls, like confetti.
            const flip = Math.abs(Math.cos(p.rot * 1.7));
            ctx.moveTo(0, -s);
            ctx.lineTo(s * 0.62 * flip, 0);
            ctx.lineTo(0, s);
            ctx.lineTo(-s * 0.62 * flip, 0);
          } else if (p.shape === 'star') {
            for (let i = 0; i < 10; i++) {
              const r = i % 2 ? s * 0.45 : s;
              const a = (i / 10) * TAU - Math.PI / 2;
              if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            }
          } else {
            ctx.rect(-s * 0.7, -s * 0.5, s * 1.4, s);
          }
          ctx.closePath();
          ctx.fill();
          if (p.shape === 'chunk') {
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(-s * 0.7, -s * 0.5, s * 1.4, s * 0.3);
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Words: the same cut-out lettering as the rest of the game, one plain ink edge.
    for (const p of this.popups) {
      if (p.delay > 0) continue;
      const t = p.life / p.max;
      const scale = t < 0.18 ? easeOutBack(t / 0.18, 2.6) : 1;
      const a = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const px = Math.max(16, p.size * v.u) * scale;
      ctx.save();
      ctx.globalAlpha = clamp(a);
      ctx.translate(sx(v, p.x), sy(v, this.deckY + p.y + easeOutCubic(t) * 0.9));
      ctx.rotate(p.tilt);
      ctx.font = `900 ${px.toFixed(1)}px Fraunces, Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1b1335';
      ctx.lineWidth = Math.max(3, px * 0.2);
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }

  /** Full-screen flash, drawn last. */
  drawOverlay(v: View): void {
    if (this.flashAlpha <= 0.004) return;
    v.ctx.fillStyle = rgba(this.flashColor, Math.min(1, this.flashAlpha));
    v.ctx.fillRect(0, 0, v.w, v.h);
  }
}
