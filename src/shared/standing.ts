// Where a score stands among everyone who has tried the same climb. Pure: the client
// uses it to show a place while the run is still going, and a server can use it to answer
// the same question.
//
// One rule sits behind every number here: a player's FIRST run on a climb is the one that
// counts. They can play it again as often as they like, but only for practice.
import type { Look } from './look.ts';

/** One player's counted score on a climb. */
export interface Score {
  name: string;
  /** The highest floor they reached on their first run. */
  floor: number;
  /** How their king is turned out, where it is known. */
  look?: Look;
  /** Their Reddit avatar's picture, if they have one. */
  avatar?: string;
}

export interface Standing {
  /** 1 is the top. Players level on floors share a place. */
  rank: number;
  /** Everyone on the board, this player included. */
  players: number;
  /** The nearest player above, or null at the top. */
  next: Score | null;
  /** Floors up to them: one more than this passes them. 0 at the top. */
  behind: number;
}

/**
 * The place a score of `floor` takes among the other players' counted scores.
 * `others` never includes the player's own score.
 */
export function standing(others: Score[], floor: number): Standing {
  let above = 0;
  let next: Score | null = null;
  for (const score of others) {
    if (score.floor <= floor) continue;
    above++;
    if (!next || score.floor < next.floor) next = score;
  }
  return { rank: above + 1, players: others.length + 1, next, behind: next ? next.floor - floor : 0 };
}

/** The best score among the others, or 0 when nobody else has played. */
export function topFloor(others: Score[]): number {
  let top = 0;
  for (const score of others) if (score.floor > top) top = score.floor;
  return top;
}

// ───────────────────────────── the list of scores ─────────────────────────────

/** One row of the list of everybody's scores on a climb. */
export interface ListedScore {
  /** 1 is the top. Players level on floors share a place. */
  rank: number;
  name: string;
  floor: number;
  look?: Look;
  avatar?: string;
  /** This row is the player's own. */
  me: boolean;
}

/**
 * Everybody on a climb, best first. `mine` is the player's own counted score, or null if
 * they have none on it. Among players level on floors, the player is listed first.
 */
export function listScores(others: Score[], mine: { floor: number; look?: Look; avatar?: string } | null, myName = 'You'): ListedScore[] {
  const all: Omit<ListedScore, 'rank'>[] = others.map((score) => ({ name: score.name, floor: score.floor, look: score.look, avatar: score.avatar, me: false }));
  if (mine) all.push({ name: myName, floor: mine.floor, look: mine.look, avatar: mine.avatar, me: true });
  all.sort((a, b) => b.floor - a.floor || Number(b.me) - Number(a.me));
  let rank = 0;
  return all.map((row, i) => {
    if (i === 0 || row.floor < all[i - 1].floor) rank = i + 1;
    return { ...row, rank };
  });
}

/** A list this long or shorter is shown whole. */
const WHOLE = 40;
/** Of a longer one: this many from the top, and this many either side of the player. */
const TOP = 10;
const NEAR = 2;

/**
 * Which rows of a list of `count` to show (by index), in order. A long list is cut down to
 * its top and to the rows around the player's (`mine`, or -1 when they are not on it); -1
 * in the answer marks each place where rows are left out.
 */
export function shownRows(count: number, mine: number): number[] {
  if (count <= WHOLE) return Array.from({ length: count }, (_, i) => i);
  const rows: number[] = [];
  for (let i = 0; i < TOP; i++) rows.push(i);
  if (mine >= TOP) {
    const from = Math.max(TOP, mine - NEAR);
    const to = Math.min(count - 1, mine + NEAR);
    if (from > TOP) rows.push(-1);
    for (let i = from; i <= to; i++) rows.push(i);
  }
  if (rows[rows.length - 1] < count - 1) rows.push(-1);
  return rows;
}
