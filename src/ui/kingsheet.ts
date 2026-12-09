// The sheet where the player turns their king out: what he is made of, a cape, a crown, and
// what he does when the run passes somebody. He stands at the top of the sheet and tries
// each choice on.
import { BODY_COLORS, CAPE_COLORS, King, drawCrown } from '../scene/king.ts';
import type { View } from '../scene/util.ts';
import { INK, roundRect } from '../scene/util.ts';
import { BODIES, CAPES, CROWNS, FLOURISHES } from '../shared/look.ts';
import type { BodyId, CapeId, CrownId, FlourishId, Look } from '../shared/look.ts';
import { el } from './dom.ts';

const BODY_NAMES: Record<BodyId, string> = {
  ivory: 'Ivory',
  boxwood: 'Boxwood',
  jade: 'Jade',
  frost: 'Frost',
  rosewood: 'Rosewood',
  ebony: 'Ebony',
};
const CAPE_NAMES: Record<CapeId, string> = {
  rose: 'Rose',
  ember: 'Ember',
  saffron: 'Saffron',
  moss: 'Moss',
  sea: 'Sea',
  sky: 'Sky',
};
const CROWN_NAMES: Record<CrownId, string> = { cross: 'Cross', pearls: 'Pearls', paper: 'Paper' };
const FLOURISH_NAMES: Record<FlourishId, string> = { toast: 'Toast', twirl: 'Twirl', wave: 'Wave', bow: 'Bow', toss: 'Toss' };

/**
 * The stage he stands on, in CSS pixels, and how big he is drawn on it. It is taller than
 * the room the sheet gives it: the top of it lies over the title, so a crown thrown in the
 * air has somewhere to go.
 */
const STAGE_W = 180;
const STAGE_H = 180;
const STAGE_U = 58;
/** The wall he stands on is this far up from the bottom of the stage. */
const STAGE_FLOOR = 13;
/** Canvas pixels to one of the stage's: enough that he stays sharp where the sheet shows him larger. */
const STAGE_PX = 3;

/** A crown on its own, for a button. */
function crownPicture(kind: CrownId): HTMLCanvasElement {
  const w = 40;
  const h = 34;
  const canvas = el('canvas', { width: w * 2, height: h * 2 });
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const g = canvas.getContext('2d');
  if (g) {
    // The crown sits between 1.31 and 1.84 king-heights up: bring that down to the picture.
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.translate(w / 2, h - 3);
    g.scale(52, -52);
    g.translate(0, -1.3);
    drawCrown(g, kind, '#f5c043', INK, 0.045);
  }
  return canvas;
}

export class KingSheet {
  readonly el: HTMLElement;
  /** The player picked something: `look` is the whole of it. */
  onChange: (look: Look) => void = () => {};
  onClose: () => void = () => {};

  private look: Look;
  private king = new King();
  private stage: HTMLCanvasElement;
  private buttons: { key: keyof Look; value: string; button: HTMLButtonElement }[] = [];
  private running = false;
  private t = 0;
  private last = 0;

  /** `seen`: other players get to see this king (there is a board he can turn up on). */
  constructor(look: Look, seen: boolean) {
    this.look = look;
    this.king.look = look;

    this.stage = el('canvas', { class: 'king-stage', width: STAGE_W * STAGE_PX, height: STAGE_H * STAGE_PX });

    const bodies = BODIES.map((body) => {
      const button = el('button', { class: 'swatch turned', 'aria-label': `${BODY_NAMES[body]} king`, title: BODY_NAMES[body] });
      const [shade, light, mid] = BODY_COLORS[body].robe;
      button.style.setProperty('--c', mid);
      button.style.setProperty('--lit', light);
      button.style.setProperty('--shade', shade);
      return this.choice('body', body, button);
    });
    const capes = CAPES.map((cape) => {
      const button = el('button', { class: 'swatch', 'aria-label': `${CAPE_NAMES[cape]} cape`, title: CAPE_NAMES[cape] });
      button.style.setProperty('--c', CAPE_COLORS[cape][1]);
      return this.choice('cape', cape, button);
    });
    const crowns = CROWNS.map((crown) =>
      this.choice('crown', crown, el('button', { class: 'crown-pick', 'aria-label': `${CROWN_NAMES[crown]} crown`, title: CROWN_NAMES[crown] }, [crownPicture(crown)])),
    );
    const flourishes = FLOURISHES.map((flourish) => this.choice('flourish', flourish, el('button', { class: 'chip', text: FLOURISH_NAMES[flourish] })));

    const done = el('button', { class: 'btn gold', text: 'Done' });
    done.addEventListener('click', () => this.onClose());

    const group = (name: string, picks: HTMLElement[], row = 'pick-row') =>
      el('div', { class: 'pick' }, [el('span', { class: 'pick-name', text: name }), el('div', { class: row }, picks)]);

    this.el = el('div', { class: 'paper sheet king-sheet' }, [
      el('h2', { text: 'Your king' }),
      this.stage,
      el('div', { class: 'king-picks' }, [
        group('Body', bodies, 'pick-row six'),
        group('Cape', capes, 'pick-row six'),
        group('Crown', crowns),
        group('When you pass someone', flourishes, 'pick-row even'),
        ...(seen ? [el('p', { class: 'fine', text: 'Players below you will see your king up ahead of them.' })] : []),
      ]),
      done,
    ]);
    this.mark();
  }

  private choice<K extends keyof Look>(key: K, value: Look[K], button: HTMLButtonElement): HTMLButtonElement {
    this.buttons.push({ key, value, button });
    button.addEventListener('click', () => {
      this.look = { ...this.look, [key]: value };
      this.king.look = this.look;
      this.mark();
      // He shows it off: the flourish itself, or the new thing he has on.
      if (key === 'flourish') this.king.flourish(this.look.flourish, this.t);
      else this.king.fit(key, this.t);
      this.onChange(this.look);
    });
    return button;
  }

  /** Press in the buttons for what he has on. */
  private mark(): void {
    for (const { key, value, button } of this.buttons) button.setAttribute('aria-pressed', String(this.look[key] === value));
  }

  /** The sheet is being shown: dress him as saved and set him moving. */
  open(look: Look): void {
    this.look = look;
    this.king.look = look;
    this.mark();
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  close(): void {
    this.running = false;
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.t += dt;
    const g = this.stage.getContext('2d');
    if (g) {
      const floor = STAGE_H - STAGE_FLOOR;
      const view: View = {
        ctx: g,
        w: STAGE_W,
        h: STAGE_H,
        focus: { x: 0, y: 0, w: STAGE_W, h: STAGE_H },
        cx: STAGE_W / 2,
        anchorY: floor,
        u: STAGE_U,
        camY: 0,
        t: this.t,
        dt,
      };
      g.setTransform(STAGE_PX, 0, 0, STAGE_PX, 0, 0);
      g.clearRect(0, 0, STAGE_W, STAGE_H);
      g.globalAlpha = 1;
      // The bit of wall he is standing on, under his hem.
      g.fillStyle = '#cfc3e2';
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      roundRect(g, 37, floor, STAGE_W - 74, 11, 3);
      g.fill();
      g.stroke();
      this.king.update(view);
      this.king.draw(view, view.cx, 0);
    }
    requestAnimationFrame(this.frame);
  };
}
