// The first position of a climb, for the post in the feed to show. Everyone who opens the
// climb meets this one first. The card also plays a move or two on it to show what a move
// does to the rook: one that costs floors and one that builds some. Neither is ever one of
// the best moves, so the answer stays the player's to find.
import bankJson from '../src/data/positions.json';
import type { FirstPosition, Try } from '../src/reddit/api.ts';
import { unpackMoves, unpackReplies } from '../src/shared/positions.ts';
import type { PackedBank, PackedPosition } from '../src/shared/positions.ts';
import { createSequence } from '../src/shared/run.ts';
import { gradeMove, leadOf, withCrowd } from '../src/shared/scoring.ts';
import type { CrowdCounts, Verdict } from '../src/shared/scoring.ts';

const FILES = 'abcdefgh';

/** What stands on each square, from the first field of a FEN. */
function squares(pieces: string): Map<string, string> {
  const on = new Map<string, string>();
  pieces.split('/').forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') x += Number(ch);
      else on.set(FILES[x++] + String(8 - y), ch);
    }
  });
  return on;
}

/** A move the card can draw by sliding one piece: not castling, en passant or a promotion. */
function plain(on: Map<string, string>, uci: string): boolean {
  if (uci.length !== 4) return false;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const kind = on.get(from)?.toLowerCase();
  if (!kind) return false;
  if (kind === 'k' && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) > 1) return false;
  if (kind === 'p' && from[0] !== to[0] && !on.has(to)) return false;
  if (kind === 'p' && (to[1] === '8' || to[1] === '1')) return false;
  return true;
}

/** The board after a plain move. */
function after(on: Map<string, string>, uci: string): Map<string, string> {
  const next = new Map(on);
  next.set(uci.slice(2, 4), next.get(uci.slice(0, 2))!);
  next.delete(uci.slice(0, 2));
  return next;
}

const mostPlayed = (moves: Verdict[]): Verdict | undefined => moves.reduce<Verdict | undefined>((a, b) => (a && a.share >= b.share ? a : b), undefined);

/**
 * The position as the card shows it. `counts` is what players have chosen there (as the
 * game is given it), so a move is worth on the card what it is worth in the game that day.
 */
export function cardPosition(position: PackedPosition, counts: CrowdCounts | null = null): FirstPosition {
  const pieces = position.fen.split(' ')[0];
  const on = squares(pieces);
  const moves = withCrowd(unpackMoves(position.m), counts);
  const replies = unpackReplies(position.r);
  const lead = leadOf(moves);
  const verdicts = moves.map((m) => gradeMove(m, lead, position.w / 10)).filter((v) => plain(on, v.uci));

  // One that costs floors: a blunder whose answer can be shown, and of those the one the
  // most players make. An answer that takes something says the most.
  const answered = verdicts.filter((v) => v.grade === 'blunder' && replies[v.uci]?.length && plain(after(on, v.uci), replies[v.uci][0]));
  const taken = answered.filter((v) => after(on, v.uci).has(replies[v.uci][0].slice(2, 4)));
  const down = mostPlayed(taken.length ? taken : answered);

  // One that builds and is not among the best: a good move before an excellent one, so the
  // card gives little away, and an inaccuracy last, because one floor hardly shows.
  const builds = verdicts.filter((v) => v.band !== 'best' && v.floors > 0);
  const up = mostPlayed(builds.filter((v) => v.band === 'good')) ?? mostPlayed(builds.filter((v) => v.band === 'excellent')) ?? mostPlayed(builds);

  const tries: Try[] = [];
  if (down) tries.push({ uci: down.uci, grade: down.grade, stone: down.stone, gold: down.gold, reply: replies[down.uci][0] });
  if (up) tries.push({ uci: up.uci, grade: up.grade, stone: up.stone, gold: up.gold, reply: null });
  return { pieces, prev: position.prev, tries };
}

const dealt = new Map<string, PackedPosition>();

/** The first position of a climb, dealt the way the game deals it (src/app.ts): from the same bank, in the same order. */
export function firstOf(seed: string): PackedPosition {
  let first = dealt.get(seed);
  if (!first) {
    first = createSequence((bankJson as PackedBank).positions, seed).at(0);
    if (dealt.size >= 200) dealt.clear();
    dealt.set(seed, first);
  }
  return first;
}

export function firstPosition(seed: string, counts: CrowdCounts | null = null): FirstPosition {
  return cardPosition(firstOf(seed), counts);
}
