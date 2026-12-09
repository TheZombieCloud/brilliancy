// The rook: a tower that grows a floor at a time, with the king on its battlements.
import { Bird } from './bird.ts';
import { banner, chalk, eyesInTheDark, flowerBox, ivy, lantern, laundry, poster, resident, storyFor } from './details.ts';
import { DEFAULT_LOOK } from '../shared/look.ts';
import type { Look } from '../shared/look.ts';
import { GHOST_H, GHOST_W, ghostSprite } from './ghost.ts';
import { King } from './king.ts';
import type { KingMood } from './king.ts';
import {
  CROWN_H,
  CROWN_HW,
  DECK_Y,
  LIGHT_LEVELS,
  PAWN_ASPECT,
  STONE_VARIANTS,
  TOWER_HW,
  crownSprite,
  drawGlow,
  floorSprite,
  floorWindow,
  pawnSprite,
} from './sprites.ts';
import type { FloorKind } from './sprites.ts';
import type { View } from './util.ts';
import { INK, TAU, clamp, damp, easeOutBack, hashUnit, keyed, lerp, noise1, sparkle, sx, sy } from './util.ts';

export type { KingMood } from './king.ts';

interface VisFloor {
  kind: FloorKind;
  variant: number;
  /** Scene time at which the floor appeared. */
  born: number;
}

const GROW_TIME = 0.17;
/** Where another player's king hangs: this far out from the middle of the tower, clear of the battlements. */
export const GHOST_X = -(CROWN_HW + 0.25 + GHOST_W / 2);
/** How long a king that has just been passed takes to tumble away. */
const TUMBLE = 0.8;

/** Another player on the climb, as the tower shows them. */
export interface Rival {
  name: string;
  /** The floor their counted run reached. */
  floor: number;
  look?: Look;
}

/** Lighting level (0–3, fractional) for a floor at a given height. */
const lightAt = (y: number) =>
  keyed<number>(
    [
      [0, 0],
      [16, 0],
      [42, 1],
      [80, 2],
      [135, 3],
    ],
    y,
    lerp,
  );

/**
 * No two floors sit exactly on top of each other. This is how far floor `index` is off the
 * centre line, in floor units: a small nudge of its own, on top of a slow drift that makes
 * the whole tower wander a little as it goes up.
 */
export function lean(index: number): number {
  if (index === 0) return 0;
  // (Floors under the first one are numbered downward; they get a wobble of their own.)
  const i = index > 0 ? index : 5000 - index;
  return (hashUnit(i, 900) - 0.5) * 0.1 + (noise1(i * 0.21, 901) - 0.5) * 0.17;
}

export class Tower {
  floors: VisFloor[] = [];
  mood: KingMood = 'calm';
  /** Height of the previous best run, marked on the sky beside the tower. */
  best = 0;
  /** The next player up on this climb: their king hangs at the floor they reached. */
  rival: Rival | null = null;
  /**
   * The tags beside the tower are not drawn higher on the screen than this (px from the
   * top): the readouts are up there, and a tag under them is a mess. Set by the layout.
   */
  marksFrom = 40;
  /** Gold pennant once the current run passes the previous best. */
  recordFlag = false;
  /** The king has thrown his tea, from this point (world units). */
  onTea: (x: number, y: number) => void = () => {};
  /** Scene time from which the pawns hold the battlements (after the storm has taken the rook). */
  takenAt = Infinity;

  private king = new King();
  private bird = new Bird();
  /** Which rival's king is showing, and since when (he fades in). */
  private ghostOf = '';
  private ghostSince = 0;
  /** Kings that have just been passed, on their way out of the picture. */
  private tumbling: { look: Look; floor: number; at: number; turn: number }[] = [];
  private queue: FloorKind[] = [];
  private nextAt = 0;
  private spacing = 0.09;
  /** Extra height the crown is still floating above the stack after floors crumbled. */
  private drop = 0;
  private dropSpeed = 0;
  /** Where the battlements sit sideways: they settle onto whichever floor is on top. */
  private crownX = 0;

  reset(count: number, t: number): void {
    this.floors = [];
    for (let i = 0; i < count; i++) this.floors.push({ kind: 'stone', variant: this.variantFor(i, 'stone'), born: t - 10 });
    this.queue = [];
    this.drop = 0;
    this.dropSpeed = 0;
    this.mood = 'calm';
    this.recordFlag = false;
    this.rival = null;
    this.ghostOf = '';
    this.tumbling = [];
    this.takenAt = Infinity;
    this.crownX = lean(count - 1);
    this.king.reset(t);
    this.bird.reset();
  }

  private variantFor(index: number, kind: FloorKind): number {
    if (kind !== 'stone') return index % 3;
    // Every tenth floor is plain wall: it has its number painted on.
    if ((index + 1) % 10 === 0) return index % 3;
    const r = hashUnit(index, 101);
    if (r < 0.2) return 3;
    if (r < 0.3) return 4;
    if (r < 0.37) return 5;
    if (r < 0.45) return 6;
    return Math.floor(hashUnit(index, 102) * 3) % STONE_VARIANTS;
  }

  /** Line up new floors; they are added one after another, `spacing` seconds apart. */
  enqueue(kinds: FloorKind[], t: number, spacing: number): void {
    if (!this.queue.length) this.nextAt = t;
    this.queue.push(...kinds);
    this.spacing = spacing;
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Knock floors off the top. Returns how many were removed. */
  crumble(count: number): number {
    const n = Math.min(count, Math.max(0, this.floors.length - 1));
    this.queue = [];
    for (let i = 0; i < n; i++) this.floors.pop();
    this.drop += n;
    this.dropSpeed = -2.5; // a little hop before it falls
    this.bird.startle(2.6);
    return n;
  }

  jump(power: number, spin = false, t = 0): void {
    this.king.jump(power, spin, t);
  }

  /** How the player's king is turned out. */
  get look(): Look {
    return this.king.look;
  }

  set look(look: Look) {
    this.king.look = look;
  }

  /** The king marks having passed somebody, in the way the player chose for him. */
  flourish(t: number): void {
    this.king.flourish(this.king.look.flourish, t);
  }

  /** A player has been passed: their king is knocked out of the air. */
  tumble(rival: Rival, t: number): void {
    this.tumbling.push({ look: rival.look ?? DEFAULT_LOOK, floor: rival.floor, at: t, turn: Math.random() < 0.5 ? -1 : 1 });
    if (this.tumbling.length > 6) this.tumbling.shift();
  }

  /** Advance animations. Returns the floors that appeared this frame (for dust and sound). */
  update(v: View): { kind: FloorKind; index: number }[] {
    const landed: { kind: FloorKind; index: number }[] = [];
    while (this.queue.length && v.t >= this.nextAt) {
      const kind = this.queue.shift()!;
      const index = this.floors.length;
      this.floors.push({ kind, variant: this.variantFor(index, kind), born: v.t });
      landed.push({ kind, index });
      this.nextAt += this.spacing;
    }
    if (landed.length) this.bird.startle(1.7);
    if (this.drop > 0) {
      this.dropSpeed += 34 * v.dt;
      this.drop -= this.dropSpeed * v.dt;
      if (this.drop <= 0) {
        this.drop = 0;
        this.dropSpeed = 0;
      }
    }
    this.crownX += (lean(this.floors.length - 1) - this.crownX) * damp(9, v.dt);

    const top = this.topY(v.t);
    this.king.mood = this.mood;
    if (this.king.update(v)) this.onTea(this.crownX + this.king.offset(v.t) + 0.4, top + DECK_Y + 0.7);
    this.bird.update(v, this.crownX - 1.74, top + CROWN_H, this.mood === 'panic' || this.drop > 0, this.mood === 'gone');
    return landed;
  }

  /** Height of the top of the stack right now, including floors still growing in. */
  topY(t: number): number {
    let y = this.floors.length;
    for (let i = this.floors.length - 1; i >= 0; i--) {
      const age = t - this.floors[i].born;
      if (age >= GROW_TIME) break;
      y -= 1 - clamp(easeOutBack(clamp(age / GROW_TIME), 2.2), 0, 1.25);
    }
    return y + this.drop;
  }

  /** Where the king's feet are. */
  deckY(t: number): number {
    return this.topY(t) + DECK_Y;
  }

  // ───────────────────────────── drawing ─────────────────────────────

  draw(v: View, stormY: number): void {
    const { ctx, h } = v;
    const width = TOWER_HW * 2 * v.u;
    const lowest = Math.floor(v.camY - (h - v.anchorY) / v.u) - 1;

    // The rook has no foot to see. Under the first floor the wall just carries on down,
    // and the pawns have always had that part of it.
    for (let i = lowest; i < 0; i++) {
      const plain = Math.floor(hashUnit(-i, 104) * 3);
      ctx.drawImage(floorSprite('stone', plain, 0), sx(v, lean(i) - TOWER_HW), sy(v, i + 1), width, v.u + 0.6);
    }

    // Floors, bottom to top. Only those on screen.
    const first = Math.max(0, lowest);
    let y = first;
    for (let i = first; i < this.floors.length; i++) {
      const f = this.floors[i];
      const age = v.t - f.born;
      const grow = age >= GROW_TIME ? 1 : clamp(easeOutBack(clamp(age / GROW_TIME), 2.2), 0, 1.25);
      const top = sy(v, y + grow);
      const fh = grow * v.u;
      if (top < h + 4 && top + fh > -4) {
        const off = lean(i);
        const left = sx(v, off - TOWER_HW);
        const L = lightAt(i);
        const l0 = Math.min(LIGHT_LEVELS - 1, Math.floor(L));
        const frac = L - l0;
        ctx.drawImage(floorSprite(f.kind, f.variant, l0), left, top, width, fh + 0.6);
        if (frac > 0.03 && l0 < LIGHT_LEVELS - 1) {
          ctx.globalAlpha = frac;
          ctx.drawImage(floorSprite(f.kind, f.variant, l0 + 1), left, top, width, fh + 0.6);
          ctx.globalAlpha = 1;
        }
        if (age < 0.42) {
          // A freshly laid floor flashes as it lands.
          ctx.fillStyle = f.kind === 'gold' ? '#fff3b0' : f.kind === 'diamond' ? '#d8fbff' : '#ffffff';
          ctx.globalAlpha = (1 - age / 0.42) * 0.75;
          ctx.fillRect(left, top, width, fh);
          ctx.globalAlpha = 1;
        }
        this.drawFloorDetails(v, f, i, off, y, grow, stormY);
      }
      y += grow;
    }

    const top = y + this.drop;
    this.drawMarks(v);
    this.drawCrown(v, top);
  }

  /** `x` is how far this floor sits off the centre line. */
  private drawFloorDetails(v: View, f: VisFloor, index: number, x: number, y: number, grow: number, stormY: number): void {
    const { ctx } = v;
    const mid = sy(v, y + grow * 0.5);
    const overrun = y + 0.6 < stormY;
    const settled = grow > 0.9;

    if (f.kind === 'stone') {
      const win = floorWindow(f.variant);
      // Things on the wall take the light of the wall: dimmer the higher up they are.
      const dim = 1 - clamp(lightAt(index) / 3) * 0.42;
      if (win?.lit && !overrun) {
        const flick = 0.72 + 0.28 * Math.sin(v.t * (5 + hashUnit(index, 3) * 4) + index);
        drawGlow(ctx, '#ffb24d', sx(v, x + win.x), sy(v, y + 0.42), v.u * 0.75, 0.6 * flick);
      }
      if (!settled || overrun) return;

      if (win) {
        if (win.lit) {
          if (hashUnit(index, 141) < 0.45) resident(v, x, y, win.x, index);
          if (hashUnit(index, 142) < 0.42) {
            ctx.globalAlpha = dim;
            flowerBox(v, x, y, win.x, index);
          }
        } else if (hashUnit(index, 143) < 0.6) {
          eyesInTheDark(v, x, y, win.x, index);
        }
      } else if ((index + 1) % 10 === 0) {
        // Every tenth floor has its number painted on.
        ctx.globalAlpha = dim;
        this.drawNumber(v, index + 1, x, mid);
      } else if (f.variant !== 6) {
        ctx.globalAlpha = dim;
        switch (storyFor(index)) {
          case 'banner':
            banner(v, x, y, index);
            break;
          case 'laundry':
            laundry(v, x, y, index);
            break;
          case 'chalk':
            chalk(v, x, y, index);
            break;
          case 'lantern':
            ctx.globalAlpha = 1;
            lantern(v, x, y, index);
            break;
          case 'poster':
            poster(v, x, y, index);
            break;
        }
      }
      ctx.globalAlpha = dim;
      ivy(v, x, y, index);
      ctx.globalAlpha = 1;
    } else if (f.kind === 'gold') {
      // A band of light sweeps across each gold floor.
      const p = (v.t * 0.45 + index * 0.37) % 2.4;
      if (p < 1) drawGlow(ctx, '#fff6c4', sx(v, x + lerp(-TOWER_HW, TOWER_HW, p)), mid, v.u * 0.85, 0.55 * Math.sin(p * Math.PI));
      drawGlow(ctx, '#ffc94d', sx(v, x), mid, v.u * 2.4, 0.1);
    } else {
      const pulse = 0.5 + 0.5 * Math.sin(v.t * 2.2 + index * 0.9);
      drawGlow(ctx, '#7af5ff', sx(v, x), mid, v.u * 2.8, 0.2 + pulse * 0.14);
      for (let k = 0; k < 2; k++) {
        const tw = (v.t * 0.8 + hashUnit(index, 120 + k) * 3) % 1.6;
        if (tw > 1) continue;
        const px = sx(v, x + (hashUnit(index, 130 + k + Math.floor(v.t * 0.8 + hashUnit(index, 120 + k) * 3)) - 0.5) * TOWER_HW * 1.7);
        const py = sy(v, y + 0.2 + hashUnit(index, 140 + k) * 0.6);
        sparkle(ctx, px, py, v.u * 0.3 * Math.sin(tw * Math.PI), '#ffffff');
      }
    }
  }

  /** A floor number, painted on by hand and not quite level. */
  private drawNumber(v: View, floor: number, x: number, mid: number): void {
    const { ctx } = v;
    const size = v.u * 0.6;
    ctx.save();
    ctx.translate(sx(v, x), mid + v.u * 0.03);
    ctx.rotate((hashUnit(floor, 7) - 0.5) * 0.18);
    ctx.font = `900 ${size.toFixed(1)}px Fraunces, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, size * 0.22);
    ctx.strokeText(String(floor), 0, 0);
    ctx.fillStyle = '#fff4dc';
    ctx.fillText(String(floor), 0, 0);
    ctx.restore();
  }

  /**
   * Heights worth knowing about, marked beside the tower: how high the player's best run
   * got, and the floor the next player up on this climb reached.
   */
  private drawMarks(v: View): void {
    const rival = this.rival;
    const rivalY = rival ? sy(v, rival.floor) : null;
    if (this.best > 0) {
      const y = sy(v, this.best);
      // Two tags at one height would sit on top of each other: the other player's stays.
      if (rivalY === null || Math.abs(y - rivalY) > 27) {
        this.drawTag(v, y, [`best ${this.best}`], this.floors.length >= this.best, '#f3e5c5');
      }
    }
    if (rival && rivalY !== null) {
      const name = rival.name.length > 11 ? `${rival.name.slice(0, 10)}…` : rival.name;
      this.drawTag(v, rivalY, [`${name} ${rival.floor}`, String(rival.floor)], false, '#e4dcff');
      this.drawGhost(v, rival, rivalY);
    }
    this.drawTumbling(v);
  }

  /** The next player's king, hanging in the air at the floor they got to. */
  private drawGhost(v: View, rival: Rival, y: number): void {
    const tall = GHOST_H * v.u;
    // Like the tags, he keeps clear of the readouts along the top.
    if (y - tall < this.marksFrom - 14 || y > v.h + tall) {
      this.ghostOf = '';
      return;
    }
    const who = `${rival.name}/${rival.floor}`;
    if (who !== this.ghostOf) {
      this.ghostOf = who;
      this.ghostSince = v.t;
    }
    const { ctx } = v;
    const wide = GHOST_W * v.u;
    const bob = Math.sin(v.t * 2.1 + rival.floor) * 0.07 * v.u;
    ctx.save();
    ctx.globalAlpha = clamp((v.t - this.ghostSince) / 0.3) * 0.86;
    ctx.translate(sx(v, GHOST_X), y - tall * 0.5 - v.u * 0.12 + bob);
    ctx.rotate(Math.sin(v.t * 1.3 + rival.floor) * 0.06);
    ctx.drawImage(ghostSprite(rival.look ?? DEFAULT_LOOK), -wide / 2, -tall / 2, wide, tall);
    ctx.restore();
  }

  /** Kings that have just been passed: a hop, a tumble, and gone. */
  private drawTumbling(v: View): void {
    if (!this.tumbling.length) return;
    this.tumbling = this.tumbling.filter((g) => v.t - g.at < TUMBLE);
    const { ctx } = v;
    for (const g of this.tumbling) {
      const age = v.t - g.at;
      if (age < 0) continue;
      const p = age / TUMBLE;
      const size = 1 - p * 0.25;
      const tall = GHOST_H * v.u * size;
      const wide = GHOST_W * v.u * size;
      ctx.save();
      ctx.globalAlpha = (1 - p * p) * 0.86;
      ctx.translate(sx(v, GHOST_X - age * 2.6), sy(v, g.floor + GHOST_H * 0.5 + 0.12 + 4.4 * age - 9.5 * age * age));
      ctx.rotate(g.turn * age * 5.5);
      ctx.drawImage(ghostSprite(g.look), -wide / 2, -tall / 2, wide, tall);
      ctx.restore();
    }
  }

  /**
   * A paper tag at a height, with a chalk line across to the tower. `labels` are tried in
   * turn and the first that fits is used; with no room for any, nothing is drawn.
   */
  private drawTag(v: View, y: number, labels: string[], passed: boolean, paper: string): void {
    if (y < this.marksFrom || y > v.h + 10) return;
    const { ctx } = v;
    const x0 = v.focus.x + 10;
    const x1 = sx(v, -TOWER_HW) - v.u * 0.2;
    ctx.save();
    ctx.font = '700 12px Fraunces, Georgia, serif';
    let label = '';
    let tag = 0;
    for (const text of labels) {
      const width = Math.ceil(ctx.measureText(text).width) + 23;
      if (x1 - x0 >= width + 8) {
        label = text;
        tag = width;
        break;
      }
    }
    if (!label) {
      ctx.restore();
      return;
    }
    ctx.globalAlpha = passed ? 0.5 : 1;
    ctx.strokeStyle = 'rgba(255,244,220,0.75)';
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 + tag + 2, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(x0, y);
    ctx.rotate(-0.045);
    ctx.fillStyle = paper;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(tag - 10, -11);
    ctx.lineTo(tag, 0);
    ctx.lineTo(tag - 10, 11);
    ctx.lineTo(0, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(tag - 8, 0, 1.7, 0, TAU);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 7, 1);
    ctx.restore();
  }

  private drawCrown(v: View, top: number): void {
    const { ctx } = v;
    const deck = top + DECK_Y;
    const cx = sx(v, this.crownX);

    // The far wall of the battlements, seen through the gaps.
    ctx.fillStyle = '#5b5088';
    ctx.fillRect(cx - CROWN_HW * 0.97 * v.u, sy(v, top + CROWN_H - 0.14), CROWN_HW * 1.94 * v.u, v.u * 0.62);
    ctx.fillStyle = 'rgba(20,14,50,0.35)';
    ctx.fillRect(cx - CROWN_HW * 0.97 * v.u, sy(v, top + CROWN_H - 0.14), CROWN_HW * 1.94 * v.u, v.u * 0.16);

    this.drawFlag(v, cx + 1.32 * v.u, deck);
    if (this.mood !== 'gone') this.king.draw(v, cx, deck);
    else this.drawInvaders(v, cx, deck);

    const L = lightAt(top);
    const l0 = Math.min(LIGHT_LEVELS - 1, Math.floor(L));
    const frac = L - l0;
    const cy = sy(v, top + CROWN_H);
    const cw = CROWN_HW * 2 * v.u;
    const chh = CROWN_H * v.u;
    ctx.drawImage(crownSprite(l0), cx - cw / 2, cy, cw, chh + 0.6);
    if (frac > 0.03 && l0 < LIGHT_LEVELS - 1) {
      ctx.globalAlpha = frac;
      ctx.drawImage(crownSprite(l0 + 1), cx - cw / 2, cy, cw, chh + 0.6);
      ctx.globalAlpha = 1;
    }
    this.bird.draw(v);
  }

  /**
   * The rook is theirs: three pawns up on the battlements where the king stood, hopping
   * about, and the one in the middle has ended up with his crown.
   */
  private drawInvaders(v: View, cx: number, deck: number): void {
    const since = v.t - this.takenAt;
    if (since <= 0) return;
    const { ctx } = v;
    // The two at the sides first, so the one with the crown stands in front.
    const pawns = [
      { x: -0.98, size: 1.34, tone: 1, beat: 0 },
      { x: 0.86, size: 1.28, tone: 1, beat: 1.9 },
      { x: -0.04, size: 1.6, tone: 0, beat: 0.9 },
    ];
    pawns.forEach((p, i) => {
      // They come up over the wall one after another.
      const up = clamp((since - i * 0.16) / 0.34);
      if (up <= 0) return;
      const hop = Math.abs(Math.sin(v.t * 5.4 + p.beat)) * 0.17 * up;
      const tall = p.size * v.u;
      const wide = tall * PAWN_ASPECT;
      const x = cx + p.x * v.u;
      const feet = sy(v, deck + hop - (1 - clamp(easeOutBack(up, 1.8), 0, 1.2)) * 1.3);
      const sway = Math.sin(v.t * 5.4 + p.beat) * 0.05;
      ctx.save();
      ctx.translate(x, feet);
      ctx.rotate(sway);
      ctx.drawImage(pawnSprite(p.tone), -wide / 2, -tall, wide, tall);
      if (i === 2) {
        // The king's crown, a size too big and not on straight.
        const s = tall * 0.36;
        ctx.translate(tall * 0.015, -tall * 0.94);
        ctx.rotate(-0.2);
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1, s * 0.09);
        ctx.lineJoin = 'round';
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
        ctx.fillStyle = '#ff7d9c';
        ctx.beginPath();
        ctx.arc(0, s * 0.08, s * 0.085, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  private drawFlag(v: View, px: number, deck: number): void {
    const { ctx } = v;
    // Once the pawns hold the tower, it flies their colours.
    const theirs = v.t >= this.takenAt + 0.5;
    const y0 = sy(v, deck);
    const y1 = sy(v, deck + 2.75);
    ctx.strokeStyle = '#3a2d6a';
    ctx.lineWidth = Math.max(1.5, v.u * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, y0);
    // The pole has a slight bow to it.
    ctx.quadraticCurveTo(px + v.u * 0.06, (y0 + y1) / 2, px, y1);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(px, y1, v.u * 0.09, 0, TAU);
    ctx.fill();

    const len = v.u * 1.25;
    const fh = v.u * 0.62;
    const n = 9;
    const top: [number, number][] = [];
    const bottom: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const p = i / n;
      const wave = Math.sin(v.t * 5.2 - p * 4.6) * v.u * 0.085 * p;
      const taper = 1 - p * 0.42;
      top.push([px + p * len, y1 + v.u * 0.1 + wave]);
      bottom.push([px + p * len, y1 + v.u * 0.1 + fh * taper + wave * 1.25]);
    }
    const g = ctx.createLinearGradient(px, 0, px + len, 0);
    if (theirs) {
      g.addColorStop(0, '#ff8fa8');
      g.addColorStop(1, '#d83f68');
    } else if (this.recordFlag) {
      g.addColorStop(0, '#ffe9a6');
      g.addColorStop(1, '#f2a93b');
    } else {
      g.addColorStop(0, '#a48bff');
      g.addColorStop(1, '#6648dc');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    // Swallow tail.
    const [tx, ty] = top[n];
    const by = bottom[n][1];
    ctx.lineTo(tx - len * 0.16, (ty + by) / 2);
    for (let i = n; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, v.u * 0.035);
    ctx.lineJoin = 'round';
    ctx.stroke();
    const ex = px + len * 0.34;
    const ey = (top[3][1] + bottom[3][1]) / 2;
    ctx.save();
    ctx.translate(ex, ey);
    if (theirs) {
      // Their emblem: a pawn.
      const d = v.u * 0.13;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, -d * 0.9, d * 0.62, 0, TAU);
      ctx.moveTo(-d * 0.42, -d * 0.3);
      ctx.lineTo(d * 0.42, -d * 0.3);
      ctx.lineTo(d * 0.95, d * 1.25);
      ctx.lineTo(-d * 0.95, d * 1.25);
      ctx.closePath();
      ctx.fill();
    } else {
      // The emblem: a small diamond.
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = this.recordFlag ? '#7a4a06' : '#fff3d0';
      const d = v.u * 0.2;
      ctx.fillRect(-d / 2, -d / 2, d, d);
    }
    ctx.restore();
  }
}
