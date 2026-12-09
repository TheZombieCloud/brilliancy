// Development only: every flourish and every try-on of the king as a strip of frames, and
// every body he can have, alive and as a ghost. See dev/king.html for the address.
import { ghostSprite } from '../src/scene/ghost.ts';
import { FITTING_SECONDS, FLOURISH_SECONDS, King } from '../src/scene/king.ts';
import type { Fitting } from '../src/scene/king.ts';
import type { View } from '../src/scene/util.ts';
import { BODIES, CAPES, CROWNS, FLOURISHES, readLook } from '../src/shared/look.ts';
import type { FlourishId, Look } from '../src/shared/look.ts';

const asked = new URLSearchParams(location.search);
const frames = Number(asked.get('frames') ?? 12);
const u = Number(asked.get('u') ?? 50);
const look = readLook({ body: asked.get('body'), cape: asked.get('cape'), crown: asked.get('crown') });
const ROWS = [...FLOURISHES, 'fit-body', 'fit-cape', 'fit-crown', 'bodies', 'ghosts'];
const rows = (asked.get('rows') ?? ROWS.join(',')).split(',').filter((row) => ROWS.includes(row));

const CELL_W = Math.round(u * 2.9);
const CELL_H = Math.round(u * 3.3);
const LABEL = 16;
const STEP = 1 / 60;

const canvas = document.createElement('canvas');
const scale = Math.min(2, window.devicePixelRatio || 1);
canvas.width = CELL_W * frames * scale;
canvas.height = (CELL_H + LABEL) * rows.length * scale;
canvas.style.width = `${CELL_W * frames}px`;
canvas.style.height = `${(CELL_H + LABEL) * rows.length}px`;
document.body.append(canvas);
const g = canvas.getContext('2d')!;
g.setTransform(scale, 0, 0, scale, 0, 0);

/** The view a king is drawn in when he stands in the cell at `col`, `row`. */
function viewAt(col: number, row: number, t: number): View {
  return {
    ctx: g,
    w: CELL_W,
    h: CELL_H,
    focus: { x: 0, y: 0, w: CELL_W, h: CELL_H },
    cx: col * CELL_W + CELL_W / 2,
    anchorY: row * (CELL_H + LABEL) + LABEL + CELL_H - 10,
    u,
    camY: 0,
    t,
    dt: STEP,
  };
}

/** A king who has stood about for a second, so his hands are where they rest. */
function settled(wearing: Look, col: number, row: number): { king: King; t: number } {
  const king = new King();
  king.look = wearing;
  let t = 0;
  for (; t < 1; t += STEP) king.update(viewAt(col, row, t));
  return { king, t };
}

function cell(col: number, row: number, label: string): void {
  const x = col * CELL_W;
  const y = row * (CELL_H + LABEL);
  g.fillStyle = (col + row) % 2 ? '#4b4370' : '#463e69';
  g.fillRect(x, y, CELL_W, CELL_H + LABEL);
  g.fillStyle = '#d9d2f2';
  g.font = '11px system-ui';
  g.fillText(label, x + 5, y + 12);
  // The deck he stands on.
  g.fillStyle = '#8f86b8';
  g.fillRect(x + 8, y + LABEL + CELL_H - 10, CELL_W - 16, 3);
}

rows.forEach((name, row) => {
  if (name === 'bodies' || name === 'ghosts') {
    BODIES.forEach((body, col) => {
      const wearing: Look = { ...look, body, cape: CAPES[col % CAPES.length], crown: CROWNS[col % CROWNS.length] };
      cell(col, row, `${name === 'ghosts' ? 'ghost ' : ''}${body} / ${wearing.cape}`);
      if (name === 'ghosts') {
        const sprite = ghostSprite(wearing);
        const h = u * 2.2;
        const w = (h * sprite.width) / sprite.height;
        g.drawImage(sprite, col * CELL_W + (CELL_W - w) / 2, row * (CELL_H + LABEL) + LABEL + CELL_H - 10 - h * 0.91, w, h);
        return;
      }
      const { king, t } = settled(wearing, col, row);
      king.draw(viewAt(col, row, t), viewAt(col, row, t).cx, 0);
    });
    return;
  }
  const fitting = name.startsWith('fit-') ? (name.slice(4) as Fitting) : null;
  const seconds = fitting ? FITTING_SECONDS : FLOURISH_SECONDS;
  for (let col = 0; col < frames; col++) {
    const p = (col + 0.5) / frames;
    cell(col, row, `${name} ${p.toFixed(2)}`);
    // A body is tried on over the one he had: he starts in ivory (or boxwood, if ivory is asked for).
    const before: Look = fitting === 'body' ? { ...look, body: look.body === 'ivory' ? 'boxwood' : 'ivory' } : look;
    const { king, t: start } = settled(before, col, row);
    king.look = look;
    if (fitting) king.fit(fitting, start);
    else king.flourish(name as FlourishId, start);
    let t = start;
    for (; t < start + p * seconds; t += STEP) king.update(viewAt(col, row, t));
    const view = viewAt(col, row, t);
    g.save();
    g.beginPath();
    g.rect(col * CELL_W, row * (CELL_H + LABEL) + LABEL, CELL_W, CELL_H);
    g.clip();
    king.draw(view, view.cx, 0);
    g.restore();
  }
});
