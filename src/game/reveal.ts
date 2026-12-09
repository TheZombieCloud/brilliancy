// After a move is judged: which other moves are worth pointing at on the board, and, when
// the move was a bad one, what the opponent does about it.
import { Chess } from 'chess.js';
import type { Arrow } from '../board/board.ts';
import type { Position } from '../shared/positions.ts';
import { gradeMove, leadOf, summarise } from '../shared/scoring.ts';
import type { MoveEval, Verdict } from '../shared/scoring.ts';
import { GRADES, oneIn } from '../ui/grades.ts';

/** Another move pointed out on the board, and why it is there. */
export interface Pointed {
  role: 'best' | 'gem' | 'crowd';
  verdict: Verdict;
  /** The colour of its arrow. */
  color: string;
}

/** What follows a bad move: the opponent's reply, and the moves after it. */
export interface Reply {
  /** The opponent's reply, as a move on the board (UCI). */
  uci: string;
  /** The line as a player writes it, the reply first: "Qg2#", or "Bxc8", "Bxc8", "Rxc8". */
  san: string[];
  /** The colour of its arrow: the colour of the move it answers. */
  color: string;
}

export interface Reveal {
  /** The strongest move (the most popular one, if several are equally strong). */
  best: Verdict;
  /** The move most players choose. */
  crowd: Verdict;
  /** A top move almost nobody finds, when the position has one. */
  gem: Verdict | null;
  /** After a mistake or worse: what the opponent does next, where the bank has it. */
  reply: Reply | null;
  arrows: Arrow[];
  /** The moves the arrows point at, in the same order. (The reply's arrow comes after them.) */
  others: Pointed[];
}

const NEUTRAL = '#d6cff5';

/** A line of moves from a position, as a player writes them. Stops at the first that cannot be played. */
export function written(fen: string, line: string[]): string[] {
  const out: string[] = [];
  try {
    const game = new Chess(fen);
    for (const uci of line) out.push(game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
  } catch {
    // What could be played is kept.
  }
  return out;
}

/**
 * @param position the position the move was made in: the winning chance its best move
 *                 leaves, and what follows its bad moves.
 * @param brief    while the run is going there is a second or two to look: where the
 *                 opponent's reply is shown, the crowd's move is left out to make room.
 */
export function reveal(moves: MoveEval[], mine: Verdict, position: Pick<Position, 'fen' | 'top' | 'replies'>, brief = false): Reveal {
  const { top } = position;
  const summary = summarise(moves);
  const lead = leadOf(moves);
  const best = gradeMove(summary.best, lead, top);
  const crowd = gradeMove(summary.crowd, lead, top);
  const gem = summary.gem ? gradeMove(summary.gem, lead, top) : null;

  // The opponent's answer to a bad move. (The first move written is the player's own.)
  // A missed win has none to show: nothing punishes it, the win is just gone.
  let reply: Reply | null = null;
  const line = position.replies[mine.uci];
  if (line?.length && mine.band !== 'best' && mine.grade !== 'miss') {
    const san = written(position.fen, [mine.uci, ...line]).slice(1);
    if (san.length) reply = { uci: line[0], san, color: GRADES[mine.grade].color };
  }

  const arrows: Arrow[] = [];
  const others: Pointed[] = [];
  const shown = new Set([mine.uci]);
  const point = (role: Pointed['role'], v: Verdict, look: Omit<Arrow, 'from' | 'to'>) => {
    if (shown.has(v.uci)) return;
    shown.add(v.uci);
    arrows.push({ from: v.uci.slice(0, 2), to: v.uci.slice(2, 4), ...look });
    others.push({ role, verdict: v, color: look.color });
  };

  // The move to have played — shown only when yours fell short of the top class.
  if (mine.band !== 'best') {
    const meta = GRADES[best.grade];
    point('best', best, { color: meta.color, glyph: meta.glyph, label: best.gold > 0 ? oneIn(best.share) : undefined });
  }
  // The brilliancy that was there to be found.
  if (gem) point('gem', gem, { color: GRADES.brilliant.color, glyph: GRADES.brilliant.glyph, label: oneIn(gem.share) });
  // What most players do — and, when it is a mistake, that it is one.
  if (!(brief && reply)) {
    const crowdIsWeak = crowd.stone <= 1;
    point('crowd', crowd, {
      color: crowdIsWeak ? GRADES[crowd.grade].color : NEUTRAL,
      glyph: crowdIsWeak ? GRADES[crowd.grade].glyph : undefined,
      label: oneIn(crowd.share),
      dashed: true,
    });
  }
  // What the opponent does about your move: from their piece, named where it lands.
  if (reply) arrows.push({ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), color: reply.color, label: reply.san[0] });

  return { best, crowd, gem, reply, arrows, others };
}
