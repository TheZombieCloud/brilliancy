// After the pawns take the rook: the run written up like a scoresheet, and a way to go
// back through the positions and see what was there.
import { Board, glyphHtml } from '../board/board.ts';
import { reveal } from '../game/reveal.ts';
import type { KeepState } from '../game/runlog.ts';
import type { BandId, GradeId } from '../shared/config.ts';
import type { Position } from '../shared/positions.ts';
import type { Route } from '../shared/run.ts';
import type { MoveEval, Verdict } from '../shared/scoring.ts';
import { listScores, standing } from '../shared/standing.ts';
import { avatarImg, myAvatar } from './avatar.ts';
import type { Score, Standing } from '../shared/standing.ts';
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
  /** The other players' counted scores on this climb. */
  others: Score[];
  /** Those other players are bots (the demo): the place is shown, but not passed on as a result. */
  standIns: boolean;
  /** What the middle button does: copies the result, or puts the climb up for others. */
  share: ShareKind;
  history: Played[];
}

/** "result": copy the result as text. "post" / "link": put the climb up (see Services.posting). */
export type ShareKind = 'result' | 'post' | 'link';

const SHARE_LABEL: Record<ShareKind, string> = { result: 'Share', post: 'Post it', link: 'Copy link' };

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
  /** Start a climb of new positions, as the title screen's "New climb" does. */
  onNew: () => void = () => {};
  onHome: () => void = () => {};
  onShare: () => void = () => {};
  onReview: (index: number) => void = () => {};
  onCopyMoves: () => void = () => {};
  /** See everybody's scores on the climb that was played. */
  onScores: () => void = () => {};
  /** Post the result as a comment (where the game is in a community). */
  onComment: () => void = () => {};
  /** Join the community. */
  onJoin: () => void = () => {};

  private title: HTMLElement;
  private sub: HTMLElement;
  private board: HTMLButtonElement;
  private baseSub = '';
  private comment: HTMLButtonElement;
  private lowRow: HTMLElement;
  private join: HTMLButtonElement;
  private floor: HTMLElement;
  private floorBox: HTMLElement;
  private list: HTMLElement;
  private tally: HTMLElement;
  private kept: HTMLElement;
  private keptNote: HTMLElement;
  private shareLabel: HTMLElement;
  private shareKind: ShareKind = 'result';
  /** On Reddit the result goes up as a comment first: the share button does that until it has. */
  private commentFirst = false;

  constructor() {
    this.title = el('div', { class: 'over-title' });
    this.sub = el('div', { class: 'over-sub' });
    // The players either side of the player's score: the way in to everybody's scores too.
    this.board = el('button', { class: 'over-board', hidden: true, 'aria-label': 'See all the scores' });
    this.board.addEventListener('click', () => this.onScores());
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
    const fresh = el('button', { class: 'btn' }, [el('span', { text: 'New climb' }), el('small', { text: 'random positions' })]);
    fresh.addEventListener('click', () => this.onNew());
    this.shareLabel = el('span', { text: SHARE_LABEL.result });
    const share = el('button', { class: 'btn' }, [icon('share'), this.shareLabel]);
    share.addEventListener('click', () => (this.commentFirst ? this.onComment() : this.onShare()));
    const home = el('button', { class: 'btn square', 'aria-label': 'Back to the title screen' }, [icon('home')]);
    home.addEventListener('click', () => this.onHome());
    this.comment = el('button', { class: 'btn', hidden: true }, [el('span', { text: 'Comment' })]);
    this.comment.addEventListener('click', () => this.onComment());
    this.join = el('button', { class: 'text-link over-join', hidden: true });
    this.join.addEventListener('click', () => this.onJoin());

    this.el = el('div', { class: 'view view-over' }, [
      el('div', { class: 'paper scoresheet' }, [
        el('div', { class: 'over-head' }, [el('div', {}, [this.title, this.sub]), this.floorBox]),
        this.board,
        this.list,
        this.tally,
        this.kept,
        this.join,
      ]),
      // The two ways to play on, big, and under them sharing and the way home.
      el('div', { class: 'btn-row' }, [again, fresh]),
      (this.lowRow = el('div', { class: 'btn-row low' }, [share, this.comment, home])),
    ]);
  }

  /**
   * Where the game is in a community: offer the result as a comment, and joining the
   * community if the player has not (`community` is its name, or null to leave it out).
   * A result is put up as a comment by the share button itself, which then shares the post.
   * (When that button is for posting the climb, the comment has a button of its own.)
   */
  setSocial(comment: boolean, community: string | null): void {
    this.commentFirst = comment && this.shareKind === 'result';
    if (this.commentFirst) this.shareLabel.textContent = 'Comment';
    const own = comment && !this.commentFirst;
    this.comment.hidden = !own;
    this.comment.disabled = false;
    this.lowRow.classList.toggle('with-comment', own);
    this.join.hidden = !community;
    this.join.disabled = false;
    if (community) this.join.textContent = `Join r/${community} for tomorrow's climb`;
  }

  /** The comment went up: the button says so. */
  commented(): void {
    if (this.commentFirst) {
      this.commentFirst = false;
      this.shareLabel.textContent = SHARE_LABEL[this.shareKind];
      return;
    }
    this.comment.disabled = true;
    this.comment.firstElementChild!.textContent = 'Commented';
  }

  /** The player joined. */
  joined(): void {
    this.join.disabled = true;
    this.join.textContent = "Joined. See you tomorrow.";
  }

  /** Days in a row on the daily climb, beside the climb's name. */
  setStreak(days: number): void {
    this.sub.textContent = days > 1 ? `${this.baseSub} · ${days}-day streak` : this.baseSub;
  }

  show(s: RunSummary): void {
    const count = s.history.length;
    this.title.textContent = count === 0 ? 'Caught before your first move' : `Caught after ${count} ${count === 1 ? 'move' : 'moves'}`;
    let sub = routeName(s.route);
    if (!s.counted) sub += ` · practice, your score stays ${s.countedFloor}`;
    else sub += s.isRecord ? ' · counted, your new best' : ' · counted';
    this.baseSub = sub;
    this.sub.textContent = sub;
    this.comment.firstElementChild!.textContent = 'Comment';
    this.showBoard(s);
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

  /**
   * The player's counted score among the others: the one above, theirs, and the one below
   * (the top three if they are first). A practice run never goes in the list. It gets a
   * line of its own, with the place it would have had.
   */
  private showBoard(s: RunSummary): void {
    const rows = listScores(s.others, { floor: s.countedFloor, avatar: myAvatar() });
    const me = rows.findIndex((r) => r.me);
    const from = Math.max(0, Math.min(me - 1, rows.length - 3));
    const lines: HTMLElement[] = rows.slice(from, from + 3).map((r) =>
      el('span', { class: `row${r.me ? ' me' : ''}${r.rank <= 3 ? ` top top-${r.rank}` : ''}` }, [
        el('span', { class: 'rank', text: r.rank <= 3 ? String(r.rank) : `#${r.rank}` }),
        el('span', { class: 'who' }, [
          ...(r.avatar ? [avatarImg(r.avatar, 18)] : []),
          r.me ? 'You' : shortName(r.name, 18) + (s.standIns ? ' (bot)' : ''),
        ]),
        el('span', { class: 'fl', text: String(r.floor) }),
      ]),
    );
    if (!s.counted) {
      const better = s.floor > s.countedFloor;
      const would = better ? `, would be #${standing(s.others, s.floor).rank}` : '';
      lines.push(
        el('span', { class: 'row practice' }, [
          el('span', { class: 'rank', text: '' }),
          el('span', { class: 'who', text: `This run, practice${would}` }),
          el('span', { class: 'fl', text: String(s.floor) }),
        ]),
      );
    }
    if (rows.length > 1) lines.push(el('span', { class: 'all', text: `All ${rows.length} scores ›` }));
    this.board.hidden = false;
    this.board.disabled = rows.length < 2;
    this.board.replaceChildren(...lines);
  }

  /** What the middle button offers. */
  setShare(kind: ShareKind): void {
    this.shareKind = kind;
    this.commentFirst = false;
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
