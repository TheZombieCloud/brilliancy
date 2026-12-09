// The board of the post in the feed (splash.ts): the game's board to look at only. It is
// told where the pieces stand and which moves to make, and has no chess rules in it, so
// the card stays light. The player is White and moves up the board, as in the game.
import type { GradeId } from '../shared/config.ts';
import { el, ICONS } from '../ui/dom.ts';
import { GRADES } from '../ui/grades.ts';

const pieceUrls = import.meta.glob('../assets/pieces/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const FILES = 'abcdefgh';
const SQUARE = /^[a-h][1-8]$/;
const at = (sq: string) => `translate(${FILES.indexOf(sq[0]) * 100}%, ${(8 - Number(sq[1])) * 100}%)`;

export class CardBoard {
  readonly el: HTMLElement;
  private marks = el('div', { class: 'bd-layer' });
  private men = el('div', { class: 'bd-layer' });
  private badges = el('div', { class: 'bd-layer' });
  private on = new Map<string, HTMLElement>();
  /** The square whose piece carries the mark of a judged move. */
  private judged = '';

  constructor() {
    this.el = el('div', { class: 'board' }, [this.marks, this.men, this.badges]);
    // The game's board keeps the page still under a drag. Nothing is dragged here, and a
    // finger that lands on it has to be able to scroll the feed.
    this.el.style.touchAction = 'auto';
  }

  /** How wide the board is, in CSS pixels. Its marks are drawn bigger than the game draws them, to be read at this size. */
  size(px: number): void {
    this.el.style.setProperty('--board', `${px}px`);
    this.badges.style.setProperty('--board', `${px * 1.8}px`);
  }

  /** Sets the pieces up from the first field of a FEN. */
  show(pieces: string, animate = true): void {
    this.marks.replaceChildren();
    this.badges.replaceChildren();
    this.men.replaceChildren();
    this.on.clear();
    this.judged = '';
    pieces.split('/').forEach((row, y) => {
      let x = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') {
          x += Number(ch);
          continue;
        }
        const node = el('div', { class: animate ? 'piece enter' : 'piece no-anim' });
        node.style.backgroundImage = `url("${pieceUrls[`../assets/pieces/${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toLowerCase()}.svg`]}")`;
        const sq = FILES[x] + String(8 - y);
        node.style.transform = at(sq);
        this.men.append(node);
        this.on.set(sq, node);
        x++;
      }
    });
  }

  /**
   * Puts the piece that made a move back where it came from, for move() to make the move
   * in front of the viewer. Anything the move took stays off the board. False if it cannot
   * be done: there is no piece where the move ended, or its old square is taken.
   */
  takeBack(uci: string): boolean {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const piece = this.on.get(to);
    if (!piece || !SQUARE.test(from) || this.on.has(from)) return false;
    this.on.delete(to);
    this.on.set(from, piece);
    piece.classList.add('no-anim');
    piece.style.transform = at(from);
    void piece.offsetWidth; // so it is there at once and does not slide back
    piece.classList.remove('no-anim');
    return true;
  }

  /** Slides a piece from one square to another. Whatever stood there is taken. */
  move(uci: string): void {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const piece = this.on.get(from);
    if (!piece || !SQUARE.test(to)) return;
    const taken = this.on.get(to);
    if (taken) {
      taken.classList.add('captured');
      setTimeout(() => taken.remove(), 320);
      // The mark is pinned to the piece, so it goes when the piece does.
      if (to === this.judged) this.badges.replaceChildren();
    }
    this.on.delete(from);
    this.on.set(to, piece);
    piece.classList.add('slow');
    piece.style.transform = at(to);
  }

  /** Tints the two squares of the opponent's last move, as the game does. */
  last(uci: string): void {
    this.tint(uci, 'mark last');
  }

  /** Tints the squares of a judged move in its grade's colour and pins the mark to the piece, as the game does. */
  judge(uci: string, grade: GradeId): void {
    const { color, glyph } = GRADES[grade];
    const to = uci.slice(2, 4);
    this.judged = to;
    for (const mark of this.tint(uci, 'mark judged')) mark.style.setProperty('--c', color);
    const x = FILES.indexOf(to[0]);
    const y = 8 - Number(to[1]);
    const drawn = glyph === 'star' ? ICONS.star : glyph === 'check' ? ICONS.check : `<span>${glyph}</span>`;
    const badge = el('div', { class: `badge badge-${grade}`, html: drawn });
    badge.style.setProperty('--c', color);
    // (On the top-right corner of the square, and kept inside the board along its edges.)
    badge.style.left = `${(x + (x === 7 ? 0.72 : 0.9)) * 12.5}%`;
    badge.style.top = `${(y + (y === 0 ? 0.28 : 0.1)) * 12.5}%`;
    this.badges.replaceChildren(badge);
  }

  private tint(uci: string, cls: string): HTMLElement[] {
    this.marks.replaceChildren();
    const made: HTMLElement[] = [];
    for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) {
      if (!SQUARE.test(sq)) continue;
      const mark = el('div', { class: cls });
      mark.style.transform = at(sq);
      this.marks.append(mark);
      made.push(mark);
    }
    return made;
  }
}
