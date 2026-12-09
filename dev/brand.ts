// Development only: the pictures for the app listing and the community, drawn by the game's
// own scene and lettering. dev/brand.mjs opens this page once per picture and saves it.
// (The icon is not one of them: it is drawn by hand, in marketing/icon.svg.)
//   ?shot=banner  a wide strip for the top of the community
//   ?shot=card    3:2, the title and one line over the scene
//   ?shot=backdrop the same scene with no words
import '../src/styles.css';
import { Scene } from '../src/scene/scene.ts';
import { readLook } from '../src/shared/look.ts';
import { el } from '../src/ui/dom.ts';
import { titleElement } from '../src/ui/menu.ts';

interface Shot {
  w: number;
  h: number;
  /** Where the top of the tower sits, and how big a floor is (by how tall the frame is). */
  focus: { x: number; y: number; w: number; h: number };
  height: number;
  gap: number;
  title?: { left: number; top: number; size: number; line?: string };
  /** Drawn without the paper grain, which makes a PNG several times heavier. */
  plain?: boolean;
}

const SHOTS: Record<string, Shot> = {
  // The name and the king sit together in the middle, since Reddit cuts the sides off a
  // banner on narrow screens.
  banner: { w: 1340, h: 160, focus: { x: 670, y: -58, w: 300, h: 400 }, height: 30, gap: 3.4, title: { left: 386, top: 47, size: 48 }, plain: true },
  backdrop: { w: 750, h: 500, focus: { x: 380, y: -40, w: 340, h: 640 }, height: 40, gap: 3.2 },
  card: {
    w: 750,
    h: 500,
    focus: { x: 380, y: -40, w: 340, h: 640 },
    height: 40,
    gap: 3.2,
    title: { left: 40, top: 150, size: 70, line: 'A daily chess puzzle where the pawns\nare coming up after you.' },
  },
};

const asked = new URLSearchParams(location.search);
const shot = SHOTS[asked.get('shot') ?? 'card'] ?? SHOTS.card;
Scene.maxDpr = 4;
Scene.paper = !shot.plain;

const root = document.getElementById('app')!;
document.documentElement.style.cssText = `width:${shot.w}px;height:${shot.h}px;overflow:hidden;background:#0d0a1f`;
document.body.style.cssText = `margin:0;width:${shot.w}px;height:${shot.h}px;overflow:hidden;position:relative`;
root.style.cssText = `position:absolute;inset:0;width:${shot.w}px;height:${shot.h}px`;
root.dataset.view = 'menu';

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:absolute;left:0;top:0';
root.append(canvas);

const scene = new Scene(canvas);
scene.look = readLook({ body: asked.get('body') ?? 'ivory', cape: asked.get('cape') ?? 'rose', crown: asked.get('crown') ?? 'cross' });
scene.resize(shot.w, shot.h, shot.focus);
scene.reset(shot.height, shot.height - shot.gap);

const STEP = 1 / 60;
const storm = shot.height - shot.gap;
for (let i = 0; i < 150; i++) scene.frame(STEP, { storm, playing: true });
// A rare best move: gold floors go on and he is pleased with himself.
scene.addFloors(['stone', 'stone', 'gold', 'gold', 'diamond']);
scene.celebrate('brilliant', 8, 6);
const settle = Number(asked.get('settle') ?? (shot.title ? 1.1 : 2.6));
for (let t = 0; t < settle; t += STEP) scene.frame(STEP, { storm: storm + 5, playing: true });

if (shot.title) {
  const title = titleElement();
  title.style.cssText = `left:${shot.title.left}px;top:${shot.title.top}px;width:auto;font-size:${shot.title.size}px;text-align:left`;
  for (const span of title.querySelectorAll('span')) (span as HTMLElement).style.animation = 'none';
  root.append(title);
  if (shot.title.line) {
    const line = el('p', { text: shot.title.line });
    line.style.cssText = `position:absolute;left:${shot.title.left + 4}px;top:${shot.title.top + shot.title.size * 1.35}px;margin:0;white-space:pre-line;font:600 21px/1.35 var(--text);color:var(--cream, #fff6e6);text-shadow:var(--ol-s, none)`;
    root.append(line);
  }
}

document.fonts.ready.then(() => {
  document.body.dataset.ready = '1';
});
