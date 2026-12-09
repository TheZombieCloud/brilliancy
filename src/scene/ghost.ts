// Another player's king, as he shows beside the tower at the floor they got to: a pale
// cut-out of him, in their colour, their cape and their crown, hanging in the air where
// their rook ended.
import type { Look } from '../shared/look.ts';
import { BODY_COLORS, CAPE_COLORS, drawCrown } from './king.ts';
import { TAU, makeCanvas } from './util.ts';

/** Pixels to a king-height in the sprite. */
const SCALE = 84;
/** The sprite covers this much, in king-heights: he is drawn standing on y = 0. */
const WIDE = 1.5;
const TALL = 2.14;
const FOOT = 0.2;

/** A ghost is this many floors tall (crown and all), and this wide. */
export const GHOST_H = 1.5;
export const GHOST_W = (GHOST_H * WIDE) / TALL;

/** A softer pen than the one the living are drawn with. */
const PEN = '#5a5187';

const sprites = new Map<string, HTMLCanvasElement>();

export function ghostSprite(look: Look): HTMLCanvasElement {
  const key = `${look.body}/${look.cape}/${look.crown}`;
  const [robe, head] = BODY_COLORS[look.body].ghost;
  const made = sprites.get(key);
  if (made) return made;

  const [canvas, g] = makeCanvas(WIDE * SCALE, TALL * SCALE);
  g.translate((WIDE * SCALE) / 2, (TALL - FOOT) * SCALE);
  g.scale(SCALE, -SCALE); // king-heights, y up
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = PEN;
  g.lineWidth = 0.05;

  // The cape, in their colour.
  g.fillStyle = CAPE_COLORS[look.cape][1];
  g.beginPath();
  g.moveTo(-0.18, 0.9);
  g.bezierCurveTo(-0.5, 0.78, -0.68, 0.42, -0.62, 0.02);
  g.lineTo(-0.3, 0.1);
  g.lineTo(0.12, 0.06);
  g.bezierCurveTo(0.3, 0.4, 0.22, 0.7, 0.18, 0.9);
  g.closePath();
  g.fill();
  g.stroke();

  // The robe ends in a ghost's ragged hem: he has no feet to stand on.
  g.fillStyle = robe;
  g.beginPath();
  g.moveTo(-0.44, 0.07);
  g.bezierCurveTo(-0.44, 0.46, -0.2, 0.56, -0.2, 0.93);
  g.lineTo(0.2, 0.93);
  g.bezierCurveTo(0.2, 0.56, 0.44, 0.46, 0.44, 0.07);
  g.quadraticCurveTo(0.33, -0.13, 0.22, 0.06);
  g.quadraticCurveTo(0.11, -0.13, 0, 0.06);
  g.quadraticCurveTo(-0.11, -0.13, -0.22, 0.06);
  g.quadraticCurveTo(-0.33, -0.13, -0.44, 0.07);
  g.closePath();
  g.fill();
  g.stroke();

  // Collar, head, and two eyes.
  g.fillStyle = '#ffe9a6';
  g.beginPath();
  g.ellipse(0, 0.93, 0.27, 0.085, 0, 0, TAU);
  g.fill();
  g.stroke();
  g.fillStyle = head;
  g.beginPath();
  g.arc(0, 1.14, 0.25, 0, TAU);
  g.fill();
  g.stroke();
  g.fillStyle = PEN;
  for (const x of [-0.095, 0.095]) {
    g.beginPath();
    g.ellipse(x, 1.15, 0.036, 0.05, 0, 0, TAU);
    g.fill();
  }

  g.translate(0, 1.33);
  g.rotate(look.crown === 'paper' ? -0.14 : -0.07);
  g.translate(0, -1.33);
  drawCrown(g, look.crown, '#ffe9a6', PEN, 0.05);

  sprites.set(key, canvas);
  return canvas;
}
