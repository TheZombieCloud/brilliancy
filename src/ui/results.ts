// After the pawns take the rook: the run written up like a scoresheet, and a way to go
// back through the positions and see what was there.
import { Board, glyphHtml } from '../board/board.ts';
import { reveal } from '../game/reveal.ts';
import type { KeepState } from '../game/runlog.ts';
import type { BandId, GradeId } from '../shared/config.ts';
import type { Position } from '../shared/positions.ts';
import type { Route } from '../shared/run.ts';
import type { MoveEval, Verdict } from '../shared/scoring.ts';
import type { Standing } from '../shared/standing.ts';
import { BATTLEMENT_SVG, el, icon, ICONS, PEN_CIRCLE } from './dom.ts';
import { annotation, gaveUp, GRADES, oneIn, qualityName, signed, verdictLines, verdictTitle } from './grades.ts';
import { placeText, routeName, shortName } from './names.ts';

export interface Played {
  position: Position;
  /** The position's moves as they were judged (rarity may include real answers). */
  moves: MoveEval[];
  verdict: Verdict;
  san: string;
}

export interface RunSummary {
  /** The climb that was played. */
  route: Route;
  /** Highest floor reached. */
  floor: number;
  isRecord: boolean;
  /** False for a practice run: the player already had a counted score on this climb. */
  counted: boolean;
  /** The player's counted score on this climb (this run's, if this was the one). */
  countedFloor: number;
  /** Where that counted score stands among the other players, when there are any. */
  standing: Standing | null;
  /** Those other players are bots (the demo): the place is shown, but not passed on as a result. */
  standIns: boolean;
  /** What the middle button does: copies the result, or puts the climb up for others. */
  share: ShareKind;
  history: Played[];
}

/** "result": copy the result as text. "post" / "link": put the climb up (see Services.posting). */
export type ShareKind = 'result' | 'post' | 'link';

const SHARE_LABEL: Record<ShareKind, string> = { result: 'Copy result', post: 'Post it', link: 'Copy link' };

/** Under the scoresheet, where runs are kept: how this one's record stands. */
const KEPT: Record<KeepState, string> = {
  idle: '',
  saving: 'Saving your moves…',
  saved: 'Your moves are saved.',
  off: "Your moves weren't saved.",
  failed: "Your moves weren't saved.",
};

const ORDER: GradeId[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const COUNT_NAME: Record<GradeId, [string, string]> = {
  brilliant: ['brilliant', 'brilliant'],
  great: ['great find', 'great finds'],
  best: ['best move', 'best moves'],
  excellent: ['excellent', 'excellent'],
  good: ['good', 'good'],
  inaccuracy: ['inaccuracy', 'inaccuracies'],
  mistake: ['mistake', 'mistakes'],
  miss: ['missed win', 'missed wins'],
  blunder: ['blunder', 'blunders'],
};

/** How the crowd's favourite is described next to its share. */
const CROWD_WORD: Record<BandId, string> = {
  best: 'just as good',
  excellent: 'excellent',
  good: 'good',
  inaccuracy: 'an inaccuracy',
  mistake: 'a mistake',
  blunder: 'a blunder',
};

/** A judgement in a word or two: "brilliant", "great find", "only move", "best move", "mistake". */
function word(v: Verdict): string {
  return v.grade === 'best' ? qualityName(v) : GRADES[v.grade].label.toLowerCase();
}

/** The result as a few lines of text for pasting somewhere. */
export function shareText(s: RunSummary): string {
  const grades = s.history.map((h) => GRADES[h.verdict.grade].emoji);
  const strip = grades.length > 30 ? `${grades.slice(0, 30).join('')}…` : grades.join('');
  const gems = s.history.filter((h) => h.verdict.grade === 'brilliant').length;
  // (A player's name keeps its capitals; "Daily climb" and "Climb" do not need theirs.)
  const name = s.route.by ? routeName(s.route) : routeName(s.route).toLowerCase();
  let score = `floor ${s.floor}`;
  if (gems) score += `, ${gems} brilliant`;
  if (s.counted && s.standing && !s.standIns) score += `, ${placeText(s.standing)}`;
  const lines = [`Brilliancy, ${name}`, score];
  if (strip) lines.push(strip);
  return lines.join('\n');
}

export class Results {
  readonly el: HTMLElement;
  onAgain: () => void = () => {};
  onHome: () => void = () => {};
  onShare: () => void = () => {};
  onReview: (index: number) => void = () => {};
  onCopyMoves: () => void = () => {};
  /** See everybody's scores on the climb that was played. */
  onScores: () => void = () => {};

  private title: HTMLElement;
  private sub: HTMLElement;
  private place: HTMLButtonElement;
  private floor: HTMLElement;
  private floorBox: HTMLElement;
  private list: HTMLElement;
  private tally: HTMLElement;
  private kept: HTMLElement;
  private keptNote: HTMLElement;
  private shareLabel: HTMLElement;

  constructor() {
    this.title = el('div', { class: 'over-title' });
    this.sub = el('div', { class: 'over-sub' });
    // (The place is also the way in to everybody's scores.)
    this.place = el('button', { class: 'text-link over-place', hidden: true });
    this.place.addEventListener('click', () => this.onScores());
    this.floor = el('b');
    this.floorBox = el('div', { class: 'over-floor' }, [
      el('small', { text: 'floor' }),
      el('span', { class: 'num' }, [this.floor, el('span', { class: 'ring', html: PEN_CIRCLE })]),
    ]);
    this.list = el('div', { class: 'moves' });
    this.tally = el('div', { class: 'over-tally' });
    this.keptNote = el('span');
    const copyMoves = el('button', { class: 'text-link', text: 'Copy moves' });
    copyMoves.addEventListener('click', () => this.onCopyMoves());
    this.kept = el('div', { class: 'over-kept', hidden: true }, [this.keptNote, copyMoves]);

    // (The same climb again is practice: its one try that counts has been had.)
    const again = el('button', { class: 'btn gold' }, [el('span', { text: 'Practice' })]);
    again.addEventListener('click', () => this.onAgain());
    this.shareLabel = el('span', { text: SHARE_LABEL.result });
    const share = el('button', { class: 'btn' }, [icon('share'), this.shareLabel]);
    share.addEventListener('click', () => this.onShare());
    const home = el('button', { class: 'btn square', 'aria-label': 'Back to the title screen' }, [icon('home')]);
    home.addEventListener('click', () => this.onHome());

    this.el = el('div', { class: 'view view-over' }, [
      el('div', { class: 'paper scoresheet' }, [
        el('div', { class: 'over-head' }, [el('div', {}, [this.title, this.sub, this.place]), this.floorBox]),
        this.list,
        this.tally,
        this.kept,
      ]),
      el('div', { class: 'btn-row three' }, [again, share, home]),
    ]);
  }

  show(s: RunSummary): void {
    const count = s.history.length;
    this.title.textContent = count === 0 ? 'Caught before your first move' : `Caught after ${count} ${count === 1 ? 'move' : 'moves'}`;
    let sub = routeName(s.route);
    if (!s.counted) sub += ` · practice, your score stays ${s.countedFloor}`;
    else sub += s.isRecord ? ' · counted, your new best' : ' · counted';
    this.sub.textContent = sub;
    // Where the score that counts stands, and who is next up.
    const st = s.standing;
    this.place.hidden = !st;
    this.place.textContent = !st
      ? ''
      : st.next
        ? `${placeText(st)} · ${st.behind} behind ${shortName(st.next.name, 16)}`
        : `${placeText(st)} · top score`;
    this.setShare(s.share);
    this.floor.textContent = String(s.floor);
    this.floorBox.classList.toggle('record', s.isRecord);

    this.list.replaceChildren(
      ...s.history.map((h, i) => {
        const meta = GRADES[h.verdict.grade];
        const lines = verdictLines(h.verdict);
        const mark = annotation(h.verdict.grade);
        const move = el('span', { class: 'san' }, [h.san]);
        if (mark) move.append(el('i', { text: mark }));
        const row = el('button', { class: 'move-row' }, [
          el('span', { class: 'no', text: `${i + 1}.` }),
          move,
          el('span', { class: 'why', text: `${word(h.verdict)}, ${lines.rarity}` }),
          el('span', { class: 'fl', text: signed(h.verdict.floors) }),
        ]);
        row.style.setProperty('--c', meta.ink);
        row.addEventListener('click', () => this.onReview(i));
        return row;
      }),
    );
    this.list.scrollTop = 0;

    const counts = new Map<GradeId, number>();
    for (const h of s.history) counts.set(h.verdict.grade, (counts.get(h.verdict.grade) ?? 0) + 1);
    const parts = ORDER.filter((g) => counts.has(g)).map((g) => {
      const n = counts.get(g)!;
      return `${n} ${COUNT_NAME[g][n === 1 ? 0 : 1]}`;
    });
    this.tally.textContent = parts.length ? `${parts.join(', ')}. Tap a move to see what was there.` : 'You did not get a move in.';
  }

  /** What the middle button offers. */
  setShare(kind: ShareKind): void {
    this.shareLabel.textContent = SHARE_LABEL[kind];
  }

  /**
   * Where runs are kept: say how this one's record stands, beside a way to copy its moves.
   * Null where they are not kept (or there was no move): the line is not shown.
   */
  setKept(state: KeepState | null): void {
    this.kept.hidden = state === null;
    this.keptNote.textContent = state ? KEPT[state] : '';
  }
}

// ───────────────────────────── looking back ─────────────────────────────

/** Full-screen look back at one position of the run: your move, the best, and the crowd's. */
export class Review {
  readonly el: HTMLElement;
  onClose: () => void = () => {};

  private board = new Board();
  private mark: HTMLElement;
  private title: HTMLElement;
  private sub: HTMLElement;
  private lines: HTMLElement;
  private prev: HTMLButtonElement;
  private next: HTMLButtonElement;
  private history: Played[] = [];
  private index = 0;
  private token = 0;

  constructor() {
    this.mark = el('span', { class: 'mark-dot' });
    this.title = el('b');
    this.sub = el('span', { class: 'sub' });
    this.lines = el('div', { class: 'rv-lines' });

    const close = el('button', { class: 'round-btn', 'aria-label': 'Close', html: ICONS.close });
    close.addEventListener('click', () => this.close());
    this.prev = el('button', { class: 'btn', 'aria-label': 'Previous move' }, [icon('left'), el('span', { text: 'Earlier' })]);
    this.next = el('button', { class: 'btn', 'aria-label': 'Next move' }, [el('span', { text: 'Later' }), icon('right')]);
    this.prev.addEventListener('click', () => this.go(this.index - 1));
    this.next.addEventListener('click', () => this.go(this.index + 1));

    // The same wall as the board sits in, grown taller: on a phone the top of the tower
    // still shows above it.
    this.el = el('div', { class: 'review-overlay', html: BATTLEMENT_SVG }, [
      el('div', { class: 'rv-wall' }, [
        el('div', { class: 'rv-top' }, [el('div', { class: 'rv-title' }, [this.mark, el('div', {}, [this.title, this.sub])]), close]),
        el('div', { class: 'rv-body' }, [
          el('div', { class: 'rv-board' }, [this.board.el]),
          el('div', { class: 'rv-side' }, [
            el('div', { class: 'paper rv-note' }, [this.lines]),
            el('div', { class: 'rv-nav' }, [this.prev, this.next]),
          ]),
        ]),
      ]),
    ]);
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  open(history: Played[], index: number): void {
    this.history = history;
    this.el.classList.add('open');
    this.go(index);
  }

  close(): void {
    this.token++;
    this.el.classList.remove('open');
    this.onClose();
  }

  private go(index: number): void {
    if (index < 0 || index >= this.history.length) return;
    this.index = index;
    const played = this.history[index];
    const v = played.verdict;
    const meta = GRADES[v.grade];
    const shown = reveal(played.moves, v, played.position);

    this.board.setPosition(played.position.fen);
    this.board.setLocked(true);
    // Names of the other moves, read off the position before your move is replayed on it.
    const san = (uci: string) => this.board.san(uci);

    this.el.style.setProperty('--c', meta.color);
    this.mark.innerHTML = glyphHtml(meta.glyph);
    this.title.textContent = `Move ${index + 1}: ${verdictTitle(v)}`;
    const how = verdictLines(v);
    this.sub.textContent = `${how.qualityFloors} quality${how.rarityFloors ? `, ${how.rarityFloors} rarity` : ''}`;

    const line = (color: string, who: string, verdict: Verdict, note: string) => {
      const row = el('div', { class: 'rv-line' }, [
        el('i'),
        el('span', { class: 'who', text: who }),
        // Written the way a player would annotate it: Qxf7!!, Nf3?
        el('b', { text: san(verdict.uci) + annotation(verdict.grade) }),
        el('span', { class: 'note', text: note }),
      ]);
      row.style.setProperty('--c', color);
      return row;
    };
    // One line for your move, then one for each arrow on the board, in the arrow's colour.
    // The title says what the move was called. Unless it was a best move, this line says
    // how much winning chance it cost, so a call that was close to a line can be seen to be.
    const mine = v.band === 'best' ? word(v) : gaveUp(v.loss);
    const rows = [line(meta.color, 'you', v, `${mine}, ${oneIn(v.share)} play it`)];
    // After a bad move: what the opponent does next, and how it goes on.
    if (shown.reply) {
      const [first, ...rest] = shown.reply.san;
      const then = el('div', { class: 'rv-line' }, [
        el('i'),
        el('span', { class: 'who', text: 'then' }),
        el('b', { text: first }),
        el('span', { class: 'note', text: rest.join(' ') }),
      ]);
      then.style.setProperty('--c', shown.reply.color);
      rows.push(then);
    }
    for (const other of shown.others) {
      const o = other.verdict;
      const many = oneIn(o.share);
      if (other.role === 'best') rows.push(line(other.color, 'best', o, `${o.alone > 0 ? 'only move, ' : ''}${many} find it`));
      else if (other.role === 'gem') rows.push(line(other.color, 'hidden', o, `just as good, ${many} find it`));
      else rows.push(line(other.color, 'most play', o, `${many}, ${o.grade === 'miss' ? 'a missed win' : CROWD_WORD[o.band]}`));
    }
    this.lines.replaceChildren(...rows);

    this.prev.disabled = index === 0;
    this.next.disabled = index === this.history.length - 1;

    // Let the position appear, then replay the move and point out the alternatives.
    const token = ++this.token;
    window.setTimeout(() => {
      if (token !== this.token) return;
      this.board.play(v.uci);
      this.board.showVerdict(v.uci, v.grade);
      this.board.showArrows(shown.arrows);
    }, 320);
  }
}
