// A rook, on the rook. It sits on the corner of the battlements, takes off whenever the
// tower shakes or the king loses his nerve, and comes back when it is quiet again.
import type { View } from './util.ts';
import { TAU, clamp, damp, local } from './util.ts';

const BODY = '#3b2f5e';
const BODY_DARK = '#261c44';
const SHEEN = '#8273b8';
const BEAK = '#eadfc6';

export class Bird {
  /** World position (floor units). */
  private x = 0;
  private y = 0;
  private placed = false;
  /** Seconds before it dares come back. */
  private scared = 0;
  private flying = false;
  private facing = 1;
  private nextFidget = 2.5;
  private fidget: 'none' | 'hop' | 'peck' | 'turn' = 'none';
  private fidgetFrom = 0;
  /** Where it circles while it waits: an angle that keeps turning. */
  private orbit = 0;

  reset(): void {
    this.placed = false;
    this.scared = 0;
    this.flying = false;
    this.fidget = 'none';
  }

  /** Something made it jump. */
  startle(seconds: number): void {
    this.scared = Math.max(this.scared, seconds);
  }

  /**
   * @param perchX, perchY where it likes to sit (the top of the corner merlon)
   * @param flee it should stay away for as long as this is true
   * @param gone the tower is lost: it leaves for good
   */
  update(v: View, perchX: number, perchY: number, flee: boolean, gone: boolean): void {
    const { t, dt } = v;
    if (!this.placed) {
      this.x = perchX;
      this.y = perchY;
      this.placed = true;
    }
    this.scared = Math.max(0, this.scared - dt);
    const away = flee || gone || this.scared > 0;
    this.orbit += dt * 1.7;

    let tx = perchX;
    let ty = perchY;
    if (gone) {
      tx = perchX - 7;
      ty = perchY + 9;
    } else if (away) {
      // Wide, lazy circles off to the side of the tower.
      tx = perchX - 2.6 + Math.cos(this.orbit) * 1.15;
      ty = perchY + 2.3 + Math.sin(this.orbit) * 0.55;
    }
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.hypot(dx, dy);
    if (away) this.flying = true;
    else if (dist < 0.06) this.flying = false;

    if (this.flying) {
      const k = damp(away ? 3.4 : 2.6, dt);
      this.x += dx * k;
      this.y += dy * k;
      if (Math.abs(dx) > 0.05) this.facing = dx > 0 ? 1 : -1;
      this.fidget = 'none';
      this.nextFidget = t + 1.2 + Math.random() * 2;
    } else {
      // Sitting: it goes wherever the battlements go.
      this.x = perchX;
      this.y = perchY;
      if (this.fidget !== 'none' && t - this.fidgetFrom > 0.45) {
        if (this.fidget === 'turn') this.facing = -this.facing;
        this.fidget = 'none';
      }
      if (this.fidget === 'none' && t > this.nextFidget) {
        const roll = Math.random();
        this.fidget = roll < 0.4 ? 'peck' : roll < 0.75 ? 'hop' : 'turn';
        this.fidgetFrom = t;
        this.nextFidget = t + 1.8 + Math.random() * 3.6;
      }
    }
  }

  draw(v: View): void {
    if (!this.placed) return;
    const { t } = v;
    // Off the top or side of the screen: nothing to draw.
    const px = v.cx + this.x * v.u;
    if (px < -40 || px > v.w + 40) return;

    const p = this.fidget === 'none' ? 0 : clamp((t - this.fidgetFrom) / 0.45);
    const arc = Math.sin(p * Math.PI);
    const hop = this.fidget === 'hop' ? arc * 0.13 : 0;
    const peck = this.fidget === 'peck' ? arc * 0.75 : 0;

    const ctx = local(v, this.x, this.y + hop, 0.92);
    ctx.scale(this.facing, 1);
    ctx.lineWidth = 0.035;

    if (this.flying) {
      const flap = Math.sin(t * 17);
      ctx.rotate(0.12 + flap * 0.04);
      // Far wing.
      ctx.fillStyle = BODY_DARK;
      ctx.beginPath();
      ctx.moveTo(0.06, 0.2);
      ctx.quadraticCurveTo(-0.02, 0.2 + flap * 0.36, -0.22, 0.24 + flap * 0.5);
      ctx.quadraticCurveTo(-0.12, 0.2 + flap * 0.16, -0.1, 0.16);
      ctx.closePath();
      ctx.fill();
    } else {
      // Legs.
      ctx.strokeStyle = BODY_DARK;
      ctx.beginPath();
      ctx.moveTo(-0.03, 0.06);
      ctx.lineTo(-0.04, 0);
      ctx.moveTo(0.06, 0.06);
      ctx.lineTo(0.06, 0);
      ctx.stroke();
      ctx.translate(0.02, 0.06);
      ctx.rotate(-peck);
      ctx.translate(-0.02, -0.06);
    }

    // Tail.
    ctx.fillStyle = BODY_DARK;
    ctx.beginPath();
    ctx.moveTo(-0.12, 0.2);
    ctx.lineTo(-0.42, 0.25 + Math.sin(t * 3) * 0.015);
    ctx.lineTo(-0.38, 0.13);
    ctx.lineTo(-0.1, 0.09);
    ctx.closePath();
    ctx.fill();
    // Body and head.
    ctx.fillStyle = BODY;
    ctx.beginPath();
    ctx.ellipse(0, 0.17, 0.2, 0.135, 0.12, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.15, 0.31, 0.105, 0, TAU);
    ctx.fill();
    // A line of light along its back, so it still reads against a night sky.
    ctx.strokeStyle = SHEEN;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.arc(0.15, 0.31, 0.09, Math.PI * 0.28, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.16, 0.25);
    ctx.quadraticCurveTo(-0.04, 0.31, 0.06, 0.29);
    ctx.stroke();
    // Beak and eye.
    ctx.fillStyle = BEAK;
    ctx.beginPath();
    ctx.moveTo(0.23, 0.35);
    ctx.lineTo(0.42, 0.28);
    ctx.lineTo(0.23, 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0.18, 0.335, 0.03, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#120c24';
    ctx.beginPath();
    ctx.arc(0.188, 0.335, 0.015, 0, TAU);
    ctx.fill();

    // Near wing.
    ctx.fillStyle = BODY_DARK;
    ctx.beginPath();
    if (this.flying) {
      const flap = Math.sin(t * 17 + 0.5);
      ctx.moveTo(0.1, 0.22);
      ctx.quadraticCurveTo(0.0, 0.24 + flap * 0.4, -0.26, 0.26 + flap * 0.56);
      ctx.quadraticCurveTo(-0.16, 0.2 + flap * 0.2, -0.12, 0.14);
      ctx.closePath();
    } else {
      ctx.ellipse(-0.04, 0.17, 0.15, 0.085, 0.3, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
  }
}
