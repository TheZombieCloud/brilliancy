// The post as it sits in the feed (reddit/splash.html). On the left is the first position
// of the climb the post is for, pinned up on paper, so every post looks like its own climb.
// Beside it is the game's own scene, the king on his rook with the pawns climbing up under
// him. The card plays a move or two on the position to show what a move does: a blunder
// takes floors off the rook and the pawns jump, a good move builds some. It never plays
// one of the best moves, so the answer is still the player's to find. Under the diagram is
// the big button, with how many have played and the top floor on its second line. Once
// anybody has played, the top three are on a scoreboard pinned up beside it: under the
// diagram on a phone, in the corner on a wider card. A tap anywhere opens the game.
// It has no bank of positions and no chess rules in it, so it stays light: the server says
// where the pieces stand and which moves to play (server/first.ts).
import '../styles.css';
import './card.css';
import { context, requestExpandedMode } from '@devvit/web/client';
import { Scene } from '../scene/scene.ts';
import type { FloorKind } from '../scene/scene.ts';
import { CROWN_HW } from '../scene/sprites.ts';
import { clamp } from '../scene/util.ts';
import { STORM } from '../shared/config.ts';
import { avatarImg } from '../ui/avatar.ts';
import { el, letterOutline } from '../ui/dom.ts';
import { GRADES, gradeTitle, signed } from '../ui/grades.ts';
import { titleElement } from '../ui/menu.ts';
import { installTextures } from '../ui/textures.ts';
import type { CardResponse, FirstPosition, Leader, Try } from './api.ts';
import { CardBoard } from './board.ts';
import { call } from './call.ts';

/** Seconds into a try: the move is made, the game says what it was, the opponent answers, and the pieces are set up again. */
const MOVE_AT = 1.7;
const VERDICT_AT = 2.1;
const REPLY_AT = 3.3;
const NEXT_AT = 5.3;
/** Seconds after the pieces first go up that the opponent's last move is made, and that the first try begins. */
const PREV_AT = 0.7;
const FIRST_AT = 1.3;
/** The tries are gone through this many times. */
const ROUNDS = 2;
/**
 * A card left on screen should not run a phone down, so it holds still in the end: this
 * many seconds after the last try, or after this many in all when there is none to play.
 */
const AFTER = 5;
const ALONE = 20;
/** Floors between the pawns and the top of the rook when the card comes up, as a move is made, and the least there ever is. */
const FAR = 6;
const NEAR = 3.6;
const NEAREST = 1.6;
/** Floors the pawns climb in a second, for what a bad move hands them (STORM.reactions counts that in seconds). */
const PACE = 0.6;
/** The longest a move dazes the pawns here, in seconds: the next one is only a few seconds off and they have to be back by then. */
const DAZE = 1.2;

/** The diagram's paper round the board, the line under it, and the button with the lip it stands on. */
const PAD = 8;
const PINS = 16;
const CAPTION = 40;
const BUTTON = 62;
const LIP = 5;

const noMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// What the game sets up for its own screens: the paper's grain, and one even ink outline
// round lettering that stands over the scene.
const root = document.documentElement;
installTextures(root);
root.style.setProperty('--ol-s', letterOutline(1.5, '#1b1335'));
root.style.setProperty('--ol-m', letterOutline(2.1, '#1b1335'));
root.style.setProperty('--ol-l', letterOutline(2.7, '#1b1335'));
// The scene writes its numbers in these faces: have them in before the first one.
void document.fonts?.load('italic 900 32px Fraunces');
void document.fonts?.load('700 16px Outfit');

const card = document.getElementById('card')!;
card.className = 'fc';
card.addEventListener('click', (e) => requestExpandedMode(e, 'game'));

// The feed has other things moving in it: the card draws at most this sharp, and this often.
Scene.maxDpr = 1.5;
const FRAME = 1 / 30;

const canvas = el('canvas', { 'aria-hidden': 'true' });
const scene = new Scene(canvas);

const title = titleElement();
const board = new CardBoard();
const said = el('b');
const worth = el('span');
const caption = el('p', { class: 'fc-caption' }, [said, worth]);
const mount = el('div', { class: 'paper fc-mount', role: 'img', 'aria-label': 'The first position of this climb' }, [board.el, caption]);

const playName = el('span', { text: 'Play' });
const playNote = el('small');
const play = el('button', { class: 'btn gold fc-play' }, [playName, playNote]);
const podium = el('ol', { class: 'paper fc-podium', 'aria-label': 'Top scores', hidden: true });
card.append(canvas, title, mount, podium, play);

/** The top three, once the server has said. */
let leaders: Leader[] = [];
/** A row of the scoreboard is this tall, and the paper round them this much. */
const ROW = 24;
const PODIUM_PAD = 14;

function showLeaders(list: Leader[]): void {
  leaders = list.slice(0, 3);
  podium.replaceChildren(
    ...leaders.map((l, i) =>
      el('li', { class: `top-${i + 1}` }, [
        el('span', { class: 'medal', text: String(i + 1) }),
        el('span', { class: 'who' }, [...(l.avatar ? [avatarImg(l.avatar, 18)] : []), l.name]),
        el('b', { text: String(l.floor) }),
      ]),
    ),
  );
  layout();
}

/** False when the server could not say where the pieces stand: the rook then has the card to itself. */
let withBoard = true;

/** The title, the diagram and the button in one column on the left, and the rook in what is left beside it. */
function layout(): void {
  const W = card.clientWidth;
  const H = card.clientHeight;
  const wide = W >= 520;
  const left = wide ? Math.round(W * 0.06) : 10;
  const titleTop = wide ? 12 : 8;
  // The column is as wide as leaves the rook room beside it, and no wider than lets the
  // title, the diagram and the button all fit one under the other. (The title is set so
  // that it is as wide as the column: its height goes by that too.)
  const titleOver = 1.15 / 5.9;
  const fits = (H - titleTop - 6 - PINS - CAPTION - 12 - BUTTON - LIP - 12 + 2 * PAD) / (1 + titleOver);
  // (On a phone the board gets most of the width: at half of it the pieces were too small to make out.)
  const w = Math.round(clamp(Math.min(W * (wide ? 0.44 : 0.64), fits), 150, 300));
  const side = w - 2 * PAD;
  const top = Math.round(titleTop + w * titleOver + 6);
  // The button stands at the foot of the card, or under the diagram if that is lower. On
  // a phone it goes right across, and on a wider card it is as wide as the diagram.
  const playTop = Math.max(top + PINS + side + CAPTION + 12, H - 14 - LIP - BUTTON);
  const playW = wide ? w : W - 2 * left;
  const sizes = { left, 'title-top': titleTop, 'title-size': w / 5.9, top, w, 'play-top': playTop, 'play-w': playW };
  for (const [name, px] of Object.entries(sizes)) card.style.setProperty(`--fc-${name}`, `${px}px`);
  mount.hidden = !withBoard;
  board.size(side);
  // The scoreboard: on a phone under the diagram, with as many rows as there is room for
  // above the button; on a wider card in the corner beside the button, clear of the rook.
  const boardFoot = withBoard ? top + PINS + side + CAPTION + 6 : titleTop + w * titleOver + 10;
  const rows = wide ? leaders.length : Math.min(leaders.length, Math.floor((playTop - 2 - boardFoot - PODIUM_PAD) / ROW));
  podium.hidden = rows <= 0;
  [...podium.children].forEach((li, i) => ((li as HTMLElement).hidden = i >= rows));
  const podiumW = wide ? Math.min(220, W - left - w - 40) : w;
  const podiumTop = wide ? H - 14 - (rows * ROW + PODIUM_PAD) : boardFoot;
  const podiumLeft = wide ? W - podiumW - left : left;
  for (const [name, px] of Object.entries({ 'podium-left': podiumLeft, 'podium-top': podiumTop, 'podium-w': podiumW, row: ROW }))
    card.style.setProperty(`--fc-${name}`, `${px}px`);
  // The rook has what is left beside the diagram. On a wide card a floor is kept small
  // enough for the numbers that fly off the rook to stay clear of the diagram and the edge.
  // On a phone that would leave the rook, the king and the pawns too small to see, so the
  // rook fills its column, with the ends of its battlements tucked under the edge of the
  // paper, the king is drawn a size up as he is in the game on a phone, and the numbers go
  // up over his head. The top of the rook is put low enough for the pawns to show under
  // the diagram.
  const tight = withBoard && !wide;
  const tuck = tight ? 10 : 0;
  const x = withBoard ? left + w - tuck : 0;
  const room = (W - x) / 2;
  const u = tight ? clamp((room - 8) / CROWN_HW, 16, 34) : clamp((room - 20) / 2.9, 14, 30);
  scene.unit = u;
  scene.kingSize = tight ? 1.5 : 1;
  scene.overhead = tight;
  const rookTop = Math.round(H * (wide ? 0.43 : 0.45));
  scene.resize(W, H, { x, y: rookTop - u * 3.5 - 50, w: W - x, h: (u * 3.5 + 50) / 0.42 });
}

function say(head: string, floors = '', ink = ''): void {
  said.textContent = head;
  worth.textContent = floors;
  caption.style.color = ink;
  caption.classList.remove('landed');
}

// ───────────────────────────── what it plays ─────────────────────────────

interface Step {
  at: number;
  run: () => void;
  /** A try's move is made here, or the pieces are set up again for the next one: the pawns are timed by these. */
  is?: 'move' | 'turn';
}

/** The rook starts as tall as it is when a climb starts. */
let height = STORM.startHeight;
let storm = height - (noMotion ? NEAR : FAR);
let slowUntil = 0;
let slowTo = 1;
/** Seconds the card has been moving, and seconds into what is on the board now. */
let clock = 0;
let step = 0;
let queue: Step[] = [];
let first: FirstPosition | null = null;
/** Tries played out so far. */
let shown = 0;
/** When the card holds still, on its clock. */
let stopAt = ALONE;
let done = false;

/** The position as it stands when the climb starts, with the squares of the opponent's last move tinted. */
function setUp(tinted = true): void {
  if (!first) return;
  board.show(first.pieces, !noMotion);
  if (tinted) board.last(first.prev);
  say('Your move');
}

/** The next try is played out: the move, what the game makes of it, the opponent's answer if it shows one, and the pieces go back. */
function begin(): void {
  const { tries } = first!;
  const t = tries[shown % tries.length];
  const reply = t.reply;
  step = 0;
  queue = [
    { at: MOVE_AT, run: () => board.move(t.uci), is: 'move' },
    { at: VERDICT_AT, run: () => verdict(t) },
    ...(reply ? [{ at: REPLY_AT, run: () => board.move(reply) }] : []),
    { at: NEXT_AT, run: next, is: 'turn' },
  ];
}

function next(): void {
  shown++;
  setUp();
  if (shown < ROUNDS * first!.tries.length) {
    begin();
  } else {
    queue = [];
    stopAt = clock + AFTER;
  }
}

/** What the game does when a move has been judged, on the board and on the rook. */
function verdict(t: Try): void {
  board.judge(t.uci, t.grade);
  say(gradeTitle(t.grade), signed(t.stone + t.gold), GRADES[t.grade].ink);
  void caption.offsetWidth; // so the words land again
  caption.classList.add('landed');
  scene.celebrate(t.grade, t.stone, t.gold);
  if (t.stone > 0) scene.addFloors([...Array<FloorKind>(t.stone).fill('stone'), ...Array<FloorKind>(t.gold).fill('gold')]);
  else if (t.stone < 0) scene.loseFloors(-t.stone);
  height += t.stone + t.gold;
  const reaction = STORM.reactions[t.grade];
  if (reaction.knockback > 0) {
    storm -= reaction.knockback;
    const daze = Math.min(reaction.slowFor, DAZE);
    slowUntil = clock + daze;
    slowTo = reaction.slowTo;
    scene.knockback(daze);
  }
  if (reaction.lunge > 0) {
    storm = Math.min(storm + reaction.lunge * PACE, height - NEAREST);
    scene.surge();
  }
}

/** The server has said where the pieces stand: they go up, and the opponent's last move is made in front of the viewer as the game makes it. */
function arrive(position: FirstPosition): void {
  first = position;
  const moving = !noMotion && !done;
  setUp(!moving);
  if (!moving) return;
  step = 0;
  queue = [];
  if (board.takeBack(position.prev)) {
    queue.push({
      at: PREV_AT,
      run: () => {
        board.move(position.prev);
        board.last(position.prev);
      },
    });
  } else {
    board.last(position.prev);
  }
  if (position.tries.length) {
    queue.push({ at: FIRST_AT, run: begin });
    stopAt = Infinity;
  }
}

function tick(dt: number): void {
  clock += dt;
  step += dt;
  while (queue.length && queue[0].at <= step) queue.shift()!.run();
  // The pawns never stop, and are timed to be close under the king as each move is made.
  const move = queue.find((s) => s.is === 'move');
  const turn = queue.find((s) => s.is === 'turn');
  const more = first !== null && shown + 1 < ROUNDS * first.tries.length;
  const until = move ? move.at - step : turn && more ? turn.at - step + MOVE_AT : 4;
  const pace = clamp((height - storm - NEAR) / Math.max(0.4, until), 0.3, 6) * (clock < slowUntil ? slowTo : 1);
  storm = Math.min(storm + pace * dt, height - NEAREST);
  scene.frame(dt, { storm, playing: true });
  if (clock >= stopAt) hold();
}

/** Nothing moves from here on. */
function hold(): void {
  done = true;
  card.classList.add('held');
}

// ───────────────────────────── running it ─────────────────────────────

let onScreen = true;
let running = false;
let raf = 0;
let last = 0;
/** Frames in a row that took too long: after enough of them the scene is drawn a step coarser. */
let slow = 0;

function frame(now: number): void {
  raf = 0;
  if (!running) return;
  const elapsed = (now - last) / 1000;
  // (Half the screen's frames are skipped: nothing on the card needs more than 30 a second.)
  if (elapsed < FRAME * 0.9) {
    raf = requestAnimationFrame(frame);
    return;
  }
  last = now;
  slow = elapsed > FRAME * 1.6 ? slow + 1 : 0;
  if (slow > 12 && scene.quality < Scene.qualitySteps - 1) {
    scene.quality += 1;
    slow = 0;
  }
  tick(clamp(elapsed, 0, 0.1));
  if (done) running = false;
  else raf = requestAnimationFrame(frame);
}

/** It moves only while it can be seen. */
function watch(): void {
  const want = onScreen && !document.hidden && !done;
  if (want === running) return;
  running = want;
  if (running && !raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

/** One picture of the scene as it stands, for when nothing is moving it. */
const redraw = () => scene.frame(0, { storm, playing: true });

/** (dev/card.html can ask for the card as it is some seconds after the pieces go up: ?at=4.2) */
function skipAhead(): void {
  const ahead = Number(new URLSearchParams(location.search).get('at')) || 0;
  for (let t = 0; t < ahead && !done; t += 1 / 60) tick(1 / 60);
}

layout();
scene.reset(height, storm);
if (noMotion) {
  // No motion wanted: one picture, with the pawns already up under the king.
  scene.reducedMotion = true;
  for (let i = 0; i < 120; i++) scene.frame(1 / 60, { storm, playing: true });
  hold();
}
window.addEventListener('resize', () => {
  layout();
  if (!running) redraw();
});
if (!noMotion) {
  document.addEventListener('visibilitychange', watch);
  new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    watch();
  }).observe(card);
  watch();
}

/** The first position the post was made with, so the board can go up before the server answers. Null on older posts. */
function postedFirst(): FirstPosition | null {
  try {
    const raw = (context.postData as { first?: unknown } | undefined)?.first;
    return typeof raw === 'string' ? (JSON.parse(raw) as FirstPosition) : null;
  } catch {
    return null;
  }
}
const early = postedFirst();
if (early) arrive(early);

call<CardResponse>('card')
  .then((c) => {
    // The button's second line, as on the title screen: what the player is up against.
    const played = c.mine !== null;
    playName.textContent = played ? 'Practice' : 'Play';
    if (played) playNote.textContent = `you got to floor ${c.mine} · top ${c.top}`;
    else playNote.textContent = c.players ? `${c.players} played · top floor ${c.top}` : 'be the first to play';
    if (!early) arrive(c.first);
    if (c.leaders?.length) showLeaders(c.leaders);
  })
  .catch(() => {
    if (early) return;
    withBoard = false;
    layout();
  })
  .then(() => {
    if (!noMotion) skipAhead();
    if (!running) redraw();
  });
