// The parts of the interface that sit over the scene during a run: the readouts along the
// top, the verdict that lands after each move, and the line of hints above the board.
import { gradeMove, summarise } from '../shared/scoring.ts';
import type { MoveEval, Verdict } from '../shared/scoring.ts';
import type { Standing } from '../shared/standing.ts';
import { blockSvg, el, icon, ICONS, PAWN_FACE } from './dom.ts';
import { GRADES, verdictLines, verdictTitle } from './grades.ts';

/** Restart a CSS animation on an element by toggling its class. */
function retrigger(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

// ───────────────────────────── top of the screen ─────────────────────────────

export class Hud {
  readonly el: HTMLElement;
  onMute: () => void = () => {};

  private muteBtn: HTMLButtonElement;
  private chase: HTMLElement;
  private gapNum: HTMLElement;
  private gapWord: HTMLElement;
  private floorNum: HTMLElement;
  private bestLine: HTMLElement;
  private rankLine: HTMLElement;
  private passLine: HTMLElement;
  private right: HTMLElement;
  private passTimer = 0;
  private floor = -1;
  private gapText = '';
  private level = '';
  private rankKey = '';
  private rank = 0;

  constructor() {
    // (There is no pause. The pawns do not wait.)
    this.muteBtn = el('button', { class: 'round-btn', 'aria-label': 'Sound', html: ICONS.soundOn });
    this.muteBtn.addEventListener('click', () => this.onMute());

    // How far behind the pawns are: one of them, glaring, and a number.
    this.gapNum = el('b', { text: '6' });
    this.gapWord = el('small', { text: 'floors down' });
    this.chase = el('div', { class: 'chase', role: 'status' }, [
      el('span', { class: 'face', html: PAWN_FACE }),
      this.gapNum,
      this.gapWord,
    ]);

    this.floorNum = el('div', { class: 'floor-num', text: '6' });
    this.bestLine = el('div', { class: 'best-line' });
    this.rankLine = el('div', { class: 'rank-line', role: 'status' });
    this.passLine = el('div', { class: 'pass-line' });
    this.right = el('div', { class: 'hud-right' }, [
      el('div', { class: 'floor-label', text: 'floor' }),
      this.floorNum,
      this.bestLine,
      this.rankLine,
      this.passLine,
    ]);

    this.el = el('div', { class: 'hud hidden' }, [el('div', { class: 'hud-left' }, [this.muteBtn]), this.chase, this.right]);
  }

  /**
   * The run has just gone past somebody. For a moment the new place is written large in
   * the place of the usual line, with who it was (or how many, if the move passed several).
   */
  passed(rank: number, names: string[]): void {
    const who = names.length === 1 ? names[0] : `${names.length} players`;
    this.passLine.replaceChildren(el('b', { text: `#${rank}` }), el('span', { class: 'who', text: `passed ${who}` }));
    this.right.classList.add('passing');
    retrigger(this.passLine, 'pop');
    window.clearTimeout(this.passTimer);
    this.passTimer = window.setTimeout(() => this.right.classList.remove('passing'), 1900);
  }

  /** Back to the usual line at once (a new run, or the readouts going away). */
  clearPass(): void {
    window.clearTimeout(this.passTimer);
    this.right.classList.remove('passing');
  }

  /**
   * Where this run stands among the other players on the climb, and how far up the next
   * one is. On a run that does not count it says so instead. Empty when nobody else has
   * played.
   */
  setStanding(standing: Standing | null, practice: boolean): void {
    const next = standing?.next ?? null;
    const key = practice ? 'practice' : standing ? `${standing.rank}/${standing.players}/${standing.behind}/${next?.name ?? ''}` : '';
    if (key === this.rankKey) return;
    this.rankKey = key;

    if (practice) {
      this.rankLine.replaceChildren(el('span', { class: 'practice', text: 'practice run' }));
    } else if (!standing) {
      this.rankLine.replaceChildren();
    } else if (next) {
      this.rankLine.replaceChildren(
        el('b', { text: `#${standing.rank}` }),
        el('span', { text: `${standing.behind} behind` }),
        el('span', { class: 'who', text: next.name }),
      );
    } else {
      this.rankLine.replaceChildren(el('b', { text: '#1' }), el('span', { text: `of ${standing.players}` }));
    }

    // Going up a place gets a flash of gold. (Passing somebody gets more: see passed().)
    const rank = practice || !standing ? 0 : standing.rank;
    if (rank > 0 && this.rank > 0 && rank < this.rank) retrigger(this.rankLine, 'up');
    this.rank = rank;
  }

  setVisible(visible: boolean): void {
    this.el.classList.toggle('hidden', !visible);
    if (!visible) this.clearPass();
  }

  /** How far down the screen the readouts on the left reach, in px from the top of the game. */
  get leftReach(): number {
    // (The readouts sit in a box that starts at the top of the game.)
    const top = this.el.getBoundingClientRect().top;
    return Math.max(this.muteBtn.getBoundingClientRect().bottom, this.chase.getBoundingClientRect().bottom) - top;
  }

  setMuted(muted: boolean): void {
    this.muteBtn.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
    this.muteBtn.classList.toggle('off', muted);
  }

  /** The floor counter. `how` picks the little animation: a bump for a gain, a shake for a loss. */
  setFloor(floor: number, how: 'bump' | 'drop' | 'set' = 'set'): void {
    if (floor === this.floor && how === 'set') return;
    this.floor = floor;
    this.floorNum.textContent = String(floor);
    if (how !== 'set') {
      this.floorNum.classList.remove('bump', 'drop');
      retrigger(this.floorNum, how);
    }
  }

  /** How far below the pawns are. Turns amber, then red and jittery, as they close. */
  setGap(gap: number): void {
    const shown = Math.max(0, gap);
    const text = shown < 3 ? shown.toFixed(1) : String(Math.round(shown));
    if (text !== this.gapText) {
      this.gapText = text;
      this.gapNum.textContent = text;
    }
    const level = shown < 2 ? 'danger' : shown < 4 ? 'warn' : '';
    if (level !== this.level) {
      this.level = level;
      this.chase.className = `chase ${level}`;
      this.gapWord.textContent = level === 'danger' ? 'right behind you' : 'floors down';
    }
  }

  setBest(best: number, beaten: boolean): void {
    this.bestLine.textContent = beaten ? 'new best' : best > 0 ? `best ${best}` : '';
    this.bestLine.classList.toggle('record', beaten);
  }
}

// ───────────────────────────── the verdict ─────────────────────────────

export class Callout {
  readonly el: HTMLElement;
  private word: HTMLElement;
  private tally: HTMLElement;

  constructor() {
    this.word = el('div', { class: 'verdict-word' });
    this.tally = el('div', { class: 'tally-row' });
    this.el = el('div', { class: 'callout', 'aria-live': 'polite' }, [this.word, this.tally]);
  }

  /**
   * Announce a judgement: the word, then the two things it was scored on, in the order
   * they count — the blocks for strength first, then the blocks for rarity.
   */
  show(v: Verdict): void {
    const meta = GRADES[v.grade];
    const lines = verdictLines(v);
    this.el.style.setProperty('--c', meta.color);
    this.word.textContent = verdictTitle(v);

    const strength = el('span', { class: `part strength${v.stone <= 0 ? ' bad' : ''}` }, [
      el('span', { class: 'block', html: blockSvg('stone') }),
      el('b', { text: lines.qualityFloors }),
      el('span', { text: lines.quality }),
    ]);
    const rarity = el('span', { class: `part rarity${v.gold > 0 ? ' bonus' : ''}` });
    if (v.gold > 0) {
      rarity.append(
        el('span', { class: 'block', html: blockSvg(v.grade === 'brilliant' ? 'diamond' : 'gold') }),
        el('b', { text: lines.rarityFloors }),
      );
    }
    rarity.append(el('span', { text: lines.rarity }));
    this.tally.replaceChildren(strength, rarity);

    this.el.classList.remove('leave', 'good', 'bad', 'big');
    this.el.classList.add(v.stone <= 0 ? 'bad' : 'good');
    if (v.grade === 'brilliant' || v.grade === 'great') this.el.classList.add('big');
    retrigger(this.el, 'show');
  }

  hide(): void {
    if (!this.el.classList.contains('show')) return;
    this.el.classList.remove('show');
    this.el.classList.add('leave');
  }
}

// ───────────────────────────── hints above the board ─────────────────────────────

export class HintBar {
  readonly el: HTMLElement;
  private hints: HTMLElement;
  private moveNo: HTMLElement;

  constructor() {
    this.hints = el('div', { class: 'hints' });
    this.moveNo = el('div', { class: 'move-no' });
    this.el = el('div', { class: 'hintbar' }, [this.hints, this.moveNo]);
  }

  /** What the position holds, without giving the move away. */
  set(moves: MoveEval[], moveNumber: number): void {
    const summary = summarise(moves);
    const good = summary.strong.length;
    const parts: HTMLElement[] = [];
    if (summary.onlyMove) {
      parts.push(el('span', { class: 'hint only' }, [el('b', { text: 'only 1' }), ' move works']));
    } else {
      parts.push(el('span', { class: 'hint' }, [el('b', { text: String(good) }), ' good moves']));
    }
    const rare = summary.strong.some((m) => gradeMove(m).grade === 'great');
    if (summary.gem) {
      const text = summary.onlyMove ? [' hardly anyone finds it'] : [el('b', { text: '1' }), ' is brilliant'];
      parts.push(el('span', { class: 'hint gem' }, [icon('diamond'), ...text]));
    } else if (rare) {
      const text = summary.onlyMove ? [' few find it'] : [el('b', { text: '1' }), ' is a rare find'];
      parts.push(el('span', { class: 'hint rare' }, [icon('star'), ...text]));
    }
    this.hints.replaceChildren(...parts);
    this.moveNo.textContent = `move ${moveNumber}`;
  }

  /** Step aside while a verdict is being shown in the same place. */
  setJudging(judging: boolean): void {
    this.el.classList.toggle('judging', judging);
  }
}
