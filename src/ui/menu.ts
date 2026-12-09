// The title screen: the name over the scene, a notice on the wall saying how it works,
// and the two ways to play.
import type { Profile } from '../game/services.ts';
import { floorSprite, pawnSprite } from '../scene/sprites.ts';
import { SCORING, STORM } from '../shared/config.ts';
import { dailySeed } from '../shared/run.ts';
import type { Route } from '../shared/run.ts';
import { leadForBonus, shareForRung } from '../shared/scoring.ts';
import { standing, topFloor } from '../shared/standing.ts';
import type { Score } from '../shared/standing.ts';
import { el } from './dom.ts';
import { signed } from './grades.ts';
import { placeText, routeName } from './names.ts';

// The title is set letter by letter, each a little off true, the way cut-out letters sit.
const TITLE = 'Brilliancy';
const TILT = [-5, 3, -2, 4, -3, 2, -4, 3, -2, 4];
const LIFT = [2, -2, 1, -1, 3, -2, 0, 2, -1, 1];

export function titleElement(): HTMLElement {
  const letters = [...TITLE].map((ch, i) => {
    const span = el('span', { text: ch });
    span.style.setProperty('--r', `${TILT[i % TILT.length]}deg`);
    span.style.setProperty('--y', `${LIFT[i % LIFT.length]}px`);
    span.style.setProperty('--i', String(i));
    return span;
  });
  const bang = el('span', { class: 'bang', text: '!!' });
  bang.style.setProperty('--r', '9deg');
  bang.style.setProperty('--y', '-4px');
  bang.style.setProperty('--i', String(TITLE.length));
  return el('h1', { class: 'title', 'aria-label': 'Brilliancy' }, [...letters, bang]);
}

/** A small picture made from the game's own artwork, for the "how it works" notice. */
function picture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = el('canvas', { width: width * 2, height: height * 2 });
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const g = canvas.getContext('2d');
  if (g) {
    g.scale(2, 2);
    draw(g);
  }
  return canvas;
}

function stack(kinds: ('stone' | 'gold' | 'diamond')[]): HTMLCanvasElement {
  const w = 54;
  const fh = 17;
  return picture(w, kinds.length * fh, (g) => {
    kinds.forEach((kind, i) => {
      // Listed bottom to top; each block sits a hair off the one below, as in the game.
      const y = (kinds.length - 1 - i) * fh;
      const nudge = [0, 1.5, -1, 1][i % 4];
      g.drawImage(floorSprite(kind, kind === 'stone' ? [0, 3, 1][i % 3] : i % 3, 0), nudge, y, w - 2, fh);
    });
  });
}

function pawns(): HTMLCanvasElement {
  return picture(54, 40, (g) => {
    g.drawImage(pawnSprite(1), 2, 8, 24, 31);
    g.drawImage(pawnSprite(0), 20, 2, 30, 39);
  });
}

export class Menu {
  readonly el: HTMLElement;
  /** Play the climb this page is for: today's, or the one a link or a post led to. */
  onPlay: () => void = () => {};
  /** Start a climb of the player's own. */
  onNew: () => void = () => {};
  onScoring: () => void = () => {};
  /** Dress the king. */
  onKing: () => void = () => {};
  /** See everybody's scores on the climb the big button plays. */
  onScores: () => void = () => {};

  private playName: HTMLElement;
  private playNote: HTMLElement;
  private best: HTMLElement;
  private scores: HTMLButtonElement;

  constructor() {
    const best = SCORING.bands[0];
    const blunder = SCORING.bands[SCORING.bands.length - 1];
    // The first three rungs of the rarity ladder: "+2, +4, +6".
    const step = SCORING.rarity.floorsPerRung;
    const rungs = [1, 2, 3].map((n) => `+${n * step}`).join(', ');

    const scoring = el('button', { class: 'text-link', text: 'The exact numbers' });
    scoring.addEventListener('click', () => this.onScoring());
    const king = el('button', { class: 'text-link', text: 'Your king' });
    king.addEventListener('click', () => this.onKing());

    // The rules as three numbers, each next to the thing it is about.
    const notice = el('div', { class: 'paper notice' }, [
      el('p', { class: 'lede', text: 'Climb as high as you can before the pawns catch your king.' }),
      el('ul', { class: 'legend' }, [
        el('li', {}, [
          stack(['stone', 'stone', 'stone']),
          // "and up": the number is where a best move starts, not where it stops.
          el('span', { html: `The best move builds <b>+${best.floors}</b> floors, and more if every other move is much worse.` }),
        ]),
        el('li', {}, [
          stack(['stone', 'gold', 'diamond']),
          el('span', { html: `You get <b>${rungs}…</b> on top if not many people find it, and there's no limit.` }),
        ]),
        el('li', {}, [
          pawns(),
          el('span', { html: `A blunder costs <b>${-blunder.floors}</b> floors, and the pawns get faster the higher you go.` }),
        ]),
      ]),
      el('div', { class: 'links' }, [scoring, king]),
    ]);

    this.playName = el('span', { text: "Today's climb" });
    this.playNote = el('small');
    const play = el('button', { class: 'btn gold' }, [this.playName, this.playNote]);
    play.addEventListener('click', () => this.onPlay());
    const fresh = el('button', { class: 'btn' }, [el('span', { text: 'New climb' }), el('small', { text: 'random positions' })]);
    fresh.addEventListener('click', () => this.onNew());

    this.best = el('span');
    this.scores = el('button', { class: 'foot-link', hidden: true });
    this.scores.addEventListener('click', () => this.onScores());
    const foot = el('div', { class: 'menu-foot' }, [this.best, this.scores]);
    this.el = el('div', { class: 'view view-menu' }, [notice, el('div', { class: 'btn-row' }, [play, fresh]), foot]);
  }

  /**
   * `route` is the climb the big button plays, `others` the other players' counted scores
   * on it (empty when nobody else has played, or it is not known yet). `standIns`: they are
   * bots, as in the demo.
   */
  update(profile: Profile, route: Route, others: Score[], standIns = false): void {
    const today = route.kind === 'daily' && route.date === dailySeed().date;
    const mine = profile.firsts[route.seed];
    // A climb gives one try that counts and any number of runs after it. The button says
    // which this would be: before the try it has the climb's name, after it "Practice".
    this.playName.textContent = mine ? 'Practice' : today ? "Today's climb" : routeName(route);
    let note: string;
    if (mine && others.length) note = `floor ${mine.floor} · ${placeText(standing(others, mine.floor))}`;
    else if (mine) note = `you got to floor ${mine.floor}`;
    else note = '1 try counts, then practice';
    this.playNote.textContent = note;

    // Under the buttons: the way in to everybody's scores, where there is anybody. Before
    // the player's own run it says what they are up against; after it, their best stands beside it.
    const waiting = others.length > 0 && !mine;
    this.best.textContent = profile.best > 0 && !waiting ? `Best so far: floor ${profile.best}` : '';
    this.scores.hidden = others.length === 0;
    this.scores.textContent = waiting ? `Scores: ${others.length} ${standIns ? 'bots' : 'played'}, top floor ${topFloor(others)}` : 'Scores';
  }
}

// ───────────────────────────── the scoring sheet ─────────────────────────────

/** A share of the pawns' speed, as a fraction where there is a sign for it. */
const part = (of: number): string => (of === 0.5 ? '½' : of === 0.25 ? '¼' : `${Math.round(of * 100)}%`);

/** What a rare best move does to the pawns: "Pawns ½ speed, 2 sec". */
function dazed(rule: { slowFor: number; slowTo: number }): string {
  return `Pawns ${part(rule.slowTo)} speed, ${rule.slowFor} sec`;
}

/**
 * The rules for scoring a move as numbers, straight from the config: two tables and three
 * lines, so that a phone shows all of it at once. Anything that needs a paragraph belongs
 * somewhere else.
 */
export function scoringSheet(onClose: () => void): HTMLElement {
  const bands = SCORING.bands;
  const names: Record<string, string> = {
    best: 'Best move',
    excellent: 'Excellent',
    good: 'Good',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder',
  };
  const cell = (cls: string, text: string) => el('td', { class: cls, text });
  const fine = (text: string) => el('p', { class: 'fine', text });
  const floorsOf = (floors: number) => (floors === 0 ? '0' : signed(floors));
  /** What a move of this kind does to the pawns, if anything. */
  const pawnsFor = (id: keyof typeof STORM.reactions) => {
    const lunge = STORM.reactions[id].lunge;
    return lunge > 0 ? `pawns +${lunge} sec` : '';
  };

  // How good the move is. Each band is a range: how much of the chance to win the move
  // gives up against the best one. The best band's number is the least a best move gets.
  const best = bands[0];
  const quality = el('table', { class: 'score-table' }, [
    el('tr', {}, [el('th'), el('th', { text: 'chance to win lost' }), el('th', { class: 'num', text: 'floors' }), el('th')]),
  ]);
  for (const band of bands) {
    quality.append(
      el('tr', {}, [
        el('td', { text: names[band.id] }),
        cell('lost', Number.isFinite(band.maxLoss) ? `up to ${band.maxLoss}%` : 'more'),
        cell('num', floorsOf(band.floors)),
        cell('note', band === best ? 'and up' : pawnsFor(band.id)),
      ]),
    );
  }
  // A move in the last band that still leaves the player level or better is not a blunder.
  const { keeps, costsAs } = SCORING.missedWin;
  const asBand = bands.find((b) => b.id === costsAs) ?? bands[bands.length - 2];
  quality.append(
    el('tr', {}, [
      el('td', { text: 'Missed win' }),
      cell('lost', keeps === 50 ? 'more, still level' : `more, ${keeps}% left`),
      cell('num', floorsOf(asBand.floors)),
      cell('note', pawnsFor(asBand.id)),
    ]),
  );

  // What a best move gets on top when nothing else is close: the first three steps.
  const onlyMove = `A best move gets +1 more if the next best gives up ${leadForBonus(1)}%, +2 at ${leadForBonus(2)}%, +3 at ${leadForBonus(3)}% and so on.`;

  // The rarity ladder, as far as the rung that makes a brilliancy. It has no top.
  const { greatFrom, brilliantFrom, floorsPerRung } = SCORING.rarity;
  const rarity = el('table', { class: 'score-table' });
  for (let rung = 1; rung <= brilliantFrom; rung++) {
    let note = '';
    if (rung === greatFrom) note = `Great find! ${dazed(STORM.reactions.great)}`;
    if (rung === brilliantFrom) note = `Brilliant!! ${dazed(STORM.reactions.brilliant)}`;
    rarity.append(el('tr', {}, [el('td', { text: `1 in ${Math.round(1 / shareForRung(rung))}` }), cell('num', `+${rung * floorsPerRung}`), cell('note', note)]));
  }
  // (One rung past it, to show that it goes on.)
  const beyond = brilliantFrom + 1;
  rarity.append(
    el('tr', {}, [el('td', { text: `1 in ${Math.round(1 / shareForRung(beyond))}` }), cell('num', `+${beyond * floorsPerRung}`), cell('note', 'and so on, no limit')]),
  );

  // Weaker moves get a little for rarity, but never enough to pass the next move up.
  const capped = bands.filter((b) => b.bonusCap > 0 && Number.isFinite(b.bonusCap));
  const cappedNames = capped.map((b) => names[b.id].toLowerCase()).join(' or ');
  const cap = Math.max(0, ...capped.map((b) => b.bonusCap));

  const quicker = Number(((STORM.growth - 1) * 100).toFixed(1));

  const close = el('button', { class: 'btn gold', text: 'Got it' });
  close.addEventListener('click', onClose);

  return el('div', { class: 'paper sheet scoring' }, [
    el('h2', { text: 'The exact numbers' }),
    quality,
    fine(onlyMove),
    el('h3', { text: 'A best move few people find' }),
    rarity,
    ...(capped.length ? [fine(`A rare ${cappedNames} move gets +${cap} at most.`)] : []),
    fine(`The pawns start at ${STORM.baseSpeed} floors a second, get ${quicker}% faster with every floor, and speed up when you're over ${STORM.leash} floors ahead.`),
    close,
  ]);
}
