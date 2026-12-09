// The chess board: renders a position, takes a move by tap-tap or drag, and shows the
// reveal (your move, the best move, what the crowd plays) after judging.
// The player is always White, moving up the board.
import { Chess } from 'chess.js';
import type { Move, Square } from 'chess.js';
import type { GradeId } from '../shared/config.ts';
import { GRADES } from '../ui/grades.ts';
import { el, ICONS } from '../ui/dom.ts';

const pieceUrls = import.meta.glob('../assets/pieces/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

function pieceUrl(code: string): string {
  return pieceUrls[`../assets/pieces/${code}.svg`];
}

const FILES = 'abcdefgh';
const sqX = (sq: string) => FILES.indexOf(sq[0]);
const sqY = (sq: string) => 8 - Number(sq[1]);
const sqAt = (x: number, y: number) => FILES[x] + String(8 - y);

export interface Arrow {
  from: string;
  to: string;
  color: string;
  /** Small text at the arrow head, e.g. "62%". */
  label?: string;
  /** Icon name or annotation shown before the label. */
  glyph?: string;
  dashed?: boolean;
}

interface Drag {
  pointerId: number;
  from: string;
  piece: HTMLElement;
  startX: number;
  startY: number;
  active: boolean;
  touch: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const OUTLINE = '#1b1335';

export function glyphHtml(glyph: string): string {
  if (glyph === 'star') return ICONS.star;
  if (glyph === 'check') return ICONS.check;
  if (glyph === 'diamond') return ICONS.diamond;
  return `<span>${glyph}</span>`;
}

export class Board {
  readonly el: HTMLElement;
  /** Called once when the player commits a move. */
  onMove: (uci: string, san: string) => void = () => {};
  /** Called for small interactions, so the game can play a sound. */
  onTouch: (kind: 'select' | 'move' | 'capture') => void = () => {};

  private chess = new Chess();
  private legal: Move[] = [];
  private pieces = new Map<string, HTMLElement>();
  private selected: string | null = null;
  private locked = true;
  private drag: Drag | null = null;
  /** The square carrying the judgement badge, so arrow labels can keep off it. */
  private judged: string | null = null;

  private marks: HTMLElement;
  private dots: HTMLElement;
  private pieceLayer: HTMLElement;
  private arrows: SVGSVGElement;
  private badges: HTMLElement;
  private promo: HTMLElement;

  constructor() {
    this.marks = el('div', { class: 'bd-layer bd-marks' });
    this.dots = el('div', { class: 'bd-layer bd-dots' });
    this.pieceLayer = el('div', { class: 'bd-layer bd-pieces' });
    this.arrows = document.createElementNS(SVG_NS, 'svg');
    this.arrows.setAttribute('viewBox', '0 0 8 8');
    this.arrows.setAttribute('class', 'bd-layer bd-arrows');
    this.badges = el('div', { class: 'bd-layer bd-badges' });
    this.promo = el('div', { class: 'bd-layer bd-promo' });

    const coords = el('div', { class: 'bd-layer bd-coords' });
    for (let i = 0; i < 8; i++) {
      coords.append(
        el('span', { class: `bd-file ${i % 2 ? 'on-light' : 'on-dark'}`, style: `left:${i * 12.5}%`, text: FILES[i] }),
        el('span', { class: `bd-rank ${i % 2 ? 'on-dark' : 'on-light'}`, style: `top:${i * 12.5}%`, text: String(8 - i) }),
      );
    }

    this.el = el('div', { class: 'board' }, [this.marks, coords, this.dots, this.pieceLayer, this.arrows, this.badges, this.promo]);
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    this.el.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.el.addEventListener('pointerup', (e) => this.onUp(e));
    this.el.addEventListener('pointercancel', () => this.cancelDrag());
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ───────────────────────────── position ─────────────────────────────

  /** Show a new position. `prev` is the opponent's last move, slid in so you can see what just happened. */
  setPosition(fen: string, prev?: string): void {
    this.cancelDrag();
    this.clearDecor();
    this.promo.replaceChildren();
    this.select(null);
    this.chess.load(fen);
    this.legal = this.chess.moves({ verbose: true });

    this.pieceLayer.replaceChildren();
    this.pieces.clear();
    for (const row of this.chess.board()) {
      for (const cell of row) {
        if (!cell) continue;
        const node = el('div', { class: 'piece enter' });
        node.style.backgroundImage = `url("${pieceUrl(cell.color + cell.type)}")`;
        this.place(node, cell.square);
        this.pieceLayer.append(node);
        this.pieces.set(cell.square, node);
      }
    }

    if (prev) {
      const from = prev.slice(0, 2);
      const to = prev.slice(2, 4);
      this.mark([from, to], 'last');
      const mover = this.pieces.get(to);
      if (mover) {
        // Start the piece on its old square, then let the transition carry it home.
        mover.classList.add('no-anim');
        this.place(mover, from);
        void mover.offsetWidth;
        mover.classList.remove('no-anim');
        mover.classList.add('slow');
        requestAnimationFrame(() => this.place(mover, to));
        setTimeout(() => mover.classList.remove('slow'), 420);
      }
    }
  }

  setLocked(locked: boolean): void {
    this.locked = locked;
    this.el.classList.toggle('locked', locked);
    if (locked) {
      this.cancelDrag();
      this.select(null);
    }
  }

  /** Standard notation for a move in the current position (before it is played). */
  san(uci: string): string {
    const m = this.find(uci);
    return m ? m.san : uci;
  }

  private find(uci: string): Move | undefined {
    return this.legal.find((m) => m.from + m.to + (m.promotion ?? '') === uci);
  }

  // ───────────────────────────── input ─────────────────────────────

  private squareAt(clientX: number, clientY: number): string | null {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor(((clientX - r.left) / r.width) * 8);
    const y = Math.floor(((clientY - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return sqAt(x, y);
  }

  private targets(from: string): string[] {
    return this.legal.filter((m) => m.from === from).map((m) => m.to);
  }

  private onDown(e: PointerEvent): void {
    if (this.locked || this.promo.childElementCount > 0) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    if (!sq) return;
    e.preventDefault();

    if (this.selected && this.targets(this.selected).includes(sq)) {
      this.tryMove(this.selected, sq, false);
      return;
    }
    const piece = this.chess.get(sq as Square);
    if (piece && piece.color === 'w' && this.targets(sq).length > 0) {
      this.select(sq);
      this.onTouch('select');
      const node = this.pieces.get(sq);
      if (node) {
        this.drag = {
          pointerId: e.pointerId,
          from: sq,
          piece: node,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
          touch: e.pointerType === 'touch',
        };
        this.el.setPointerCapture(e.pointerId);
      }
    } else {
      this.select(null);
    }
  }

  private onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.active && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 7) {
      d.active = true;
      d.piece.classList.add('dragging');
    }
    if (!d.active) return;
    const r = this.el.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * 8 - 0.5;
    // On touch, float the piece above the finger so it stays visible.
    const py = ((e.clientY - r.top) / r.height) * 8 - 0.5 - (d.touch ? 0.75 : 0);
    d.piece.style.transform = `translate(${px * 100}%, ${py * 100}%) scale(1.22)`;
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = null;
    if (!d.active) return; // a tap: the piece stays selected, waiting for a target
    d.piece.classList.remove('dragging');
    const r = this.el.getBoundingClientRect();
    const lift = d.touch ? (0.75 * r.height) / 8 : 0;
    const sq = this.squareAt(e.clientX, e.clientY - lift);
    if (sq && this.targets(d.from).includes(sq)) {
      this.tryMove(d.from, sq, true);
    } else {
      this.place(d.piece, d.from);
    }
  }

  private cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.piece.classList.remove('dragging');
    this.place(d.piece, d.from);
  }

  private select(sq: string | null): void {
    this.selected = sq;
    this.dots.replaceChildren();
    this.marks.querySelectorAll('.sel').forEach((n) => n.remove());
    if (!sq) return;
    this.mark([sq], 'sel');
    for (const to of this.targets(sq)) {
      const capture = Boolean(this.chess.get(to as Square)) || this.legal.some((m) => m.from === sq && m.to === to && m.isEnPassant());
      const dot = el('div', { class: capture ? 'dot capture' : 'dot' });
      dot.style.transform = `translate(${sqX(to) * 100}%, ${sqY(to) * 100}%)`;
      this.dots.append(dot);
    }
  }

  private tryMove(from: string, to: string, dropped: boolean): void {
    const options = this.legal.filter((m) => m.from === from && m.to === to);
    if (options.length === 0) return;
    if (options.length === 1) {
      this.commit(options[0], dropped);
      return;
    }
    // Several moves share these squares: a promotion. Ask which piece.
    const node = this.pieces.get(from);
    if (node) this.place(node, to);
    this.dots.replaceChildren();
    const picker = el('div', { class: 'promo-picker' });
    picker.style.left = `${sqX(to) * 12.5}%`;
    for (const type of ['q', 'n', 'r', 'b']) {
      const choice = options.find((m) => m.promotion === type);
      if (!choice) continue;
      const btn = el('button', { class: 'promo-choice', 'aria-label': `Promote to ${type}` });
      btn.style.backgroundImage = `url("${pieceUrl('w' + type)}")`;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.promo.replaceChildren();
        this.commit(choice, true);
      });
      picker.append(btn);
    }
    const backdrop = el('div', { class: 'promo-backdrop' });
    backdrop.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.promo.replaceChildren();
      if (node) this.place(node, from);
      this.select(from);
    });
    this.promo.replaceChildren(backdrop, picker);
  }

  private commit(move: Move, dropped: boolean): void {
    this.setLocked(true);
    this.carryOut(move, dropped);
    this.onTouch(move.captured ? 'capture' : 'move');
    this.onMove(move.from + move.to + (move.promotion ?? ''), move.san);
  }

  /** Show a move being made without asking for one (used to replay a finished run). */
  play(uci: string): void {
    const move = this.find(uci);
    if (!move) return;
    this.setLocked(true);
    this.carryOut(move, false);
  }

  /** Move the pieces on screen. The position's list of legal moves is left as it was. */
  private carryOut(move: Move, dropped: boolean): void {
    const mover = this.pieces.get(move.from);
    const capturedSq = move.isEnPassant() ? move.to[0] + move.from[1] : move.to;
    const captured = move.captured ? this.pieces.get(capturedSq) : undefined;

    if (captured) {
      captured.classList.add('captured');
      this.pieces.delete(capturedSq);
      setTimeout(() => captured.remove(), 260);
    }
    if (mover) {
      if (dropped) mover.classList.add('no-anim');
      this.place(mover, move.to);
      if (dropped) {
        void mover.offsetWidth;
        mover.classList.remove('no-anim');
      }
      if (move.promotion) mover.style.backgroundImage = `url("${pieceUrl('w' + move.promotion)}")`;
      this.pieces.delete(move.from);
      this.pieces.set(move.to, mover);
    }
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const rookFrom = (move.isKingsideCastle() ? 'h' : 'a') + move.from[1];
      const rookTo = (move.isKingsideCastle() ? 'f' : 'd') + move.from[1];
      const rook = this.pieces.get(rookFrom);
      if (rook) {
        this.place(rook, rookTo);
        this.pieces.delete(rookFrom);
        this.pieces.set(rookTo, rook);
      }
    }
    this.marks.querySelectorAll('.last').forEach((n) => n.remove());
  }

  private place(node: HTMLElement, sq: string): void {
    node.style.transform = `translate(${sqX(sq) * 100}%, ${sqY(sq) * 100}%)`;
  }

  // ───────────────────────────── decoration ─────────────────────────────

  private mark(squares: string[], cls: string, color?: string): void {
    for (const sq of squares) {
      const node = el('div', { class: `mark ${cls}` });
      node.style.transform = `translate(${sqX(sq) * 100}%, ${sqY(sq) * 100}%)`;
      if (color) node.style.setProperty('--c', color);
      this.marks.append(node);
    }
  }

  clearDecor(): void {
    this.marks.replaceChildren();
    this.arrows.replaceChildren();
    this.badges.replaceChildren();
    this.dots.replaceChildren();
    this.judged = null;
  }

  /** Tint the squares of the move just played and pin its judgement to the piece. */
  showVerdict(uci: string, grade: GradeId): void {
    const meta = GRADES[grade];
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    this.judged = to;
    this.mark([from, to], 'judged', meta.color);
    const x = sqX(to);
    const y = sqY(to);
    const badge = el('div', { class: `badge badge-${grade}`, html: glyphHtml(meta.glyph) });
    badge.style.setProperty('--c', meta.color);
    // Sit on the square's top-right corner, pulled inward at the board edge.
    badge.style.left = `${(x + (x === 7 ? 0.72 : 0.9)) * 12.5}%`;
    badge.style.top = `${(y + (y === 0 ? 0.28 : 0.1)) * 12.5}%`;
    this.badges.append(badge);
  }

  /** Draw arrows for the moves worth knowing about (best move, crowd favourite, the hidden gem). */
  showArrows(arrows: Arrow[]): void {
    arrows.forEach((a, i) => {
      const x1 = sqX(a.from) + 0.5;
      const y1 = sqY(a.from) + 0.5;
      const x2 = sqX(a.to) + 0.5;
      const y2 = sqY(a.to) + 0.5;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const ux = (x2 - x1) / len;
      const uy = (y2 - y1) / len;
      const head = 0.34;
      const tipX = x2 - ux * 0.16;
      const tipY = y2 - uy * 0.16;
      const baseX = tipX - ux * head;
      const baseY = tipY - uy * head;
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'arrow');
      g.style.setProperty('--delay', `${120 + i * 110}ms`);

      const shaft = (color: string, width: number) => {
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', String(x1 + ux * 0.2));
        line.setAttribute('y1', String(y1 + uy * 0.2));
        line.setAttribute('x2', String(baseX));
        line.setAttribute('y2', String(baseY));
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', String(width));
        line.setAttribute('stroke-linecap', 'round');
        return line;
      };
      // A dark line underneath keeps every colour readable on light and dark squares alike.
      const under = shaft(OUTLINE, 0.25);
      const line = shaft(a.color, 0.14);
      if (a.dashed) line.setAttribute('stroke-dasharray', '0.2 0.22');

      const tri = document.createElementNS(SVG_NS, 'polygon');
      const w = 0.2;
      tri.setAttribute(
        'points',
        `${tipX},${tipY} ${baseX - uy * w},${baseY + ux * w} ${baseX + uy * w},${baseY - ux * w}`,
      );
      tri.setAttribute('fill', a.color);
      tri.setAttribute('stroke', OUTLINE);
      tri.setAttribute('stroke-width', '0.06');
      tri.setAttribute('stroke-linejoin', 'round');
      tri.setAttribute('paint-order', 'stroke');
      g.append(under, line, tri);
      this.arrows.append(g);

      if (a.label || a.glyph) {
        const chip = el('div', { class: 'arrow-chip' });
        chip.style.setProperty('--c', a.color);
        chip.style.setProperty('--delay', `${200 + i * 110}ms`);
        if (a.glyph) chip.append(el('span', { class: 'chip-glyph', html: glyphHtml(a.glyph) }));
        if (a.label) chip.append(el('span', { text: a.label }));
        // The label hangs under the square the arrow points at, or sits above it: whichever
        // side is on the board and covers least. Your own move's badge counts most (it is
        // at the top of its square, so only a label hung over that square from above
        // meets it), then the arrow's own shaft when it comes straight in from that side,
        // then a piece.
        const cx = Math.min(7.45, Math.max(0.55, x2));
        const file = sqX(a.to);
        const row = sqY(a.to);
        const cost = (side: 1 | -1) => {
          const next = row + side;
          if (next < 0 || next > 7) return 100;
          const sq = sqAt(file, next);
          return (side > 0 && sq === this.judged ? 10 : 0) + (-uy * side > 0.8 ? 4 : 0) + (this.pieces.has(sq) ? 3 : 0) + (side < 0 ? 1 : 0);
        };
        const above = cost(-1) < cost(1);
        const cy = y2 + (above ? -0.62 : 0.62);
        chip.style.left = `${cx * 12.5}%`;
        chip.style.top = `${cy * 12.5}%`;
        this.badges.append(chip);
      }
    });
  }
}
