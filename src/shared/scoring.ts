// Pure scoring rules: quality first, rarity second. No browser APIs — the tests and the
// offline pipeline import this file as-is.
//
// Everything is measured on two scales that mean the same in every position: points of
// winning chance (how good a move is, and how far ahead of the rest the best one is), and
// the share of players who find a move. Nothing is tuned per position.
import { SCORING } from './config.ts';
import type { Band, BandId, GradeId, RarityId } from './config.ts';

/** One legal move of a position, as precomputed offline. */
export interface MoveEval {
  /** Long algebraic move, e.g. "e2e4" or "e7e8q". */
  uci: string;
  /** Win-probability points given up versus the best move (0 = best). */
  loss: number;
  /** Share of players expected to choose it, 0–1. */
  share: number;
}

export interface Verdict {
  uci: string;
  loss: number;
  share: number;
  /** The band its loss puts it in. A missed win is in the last band and is paid as a milder one. */
  band: BandId;
  rarity: RarityId;
  /** What the move is called: the band, or "great" / "brilliant" / "miss". */
  grade: GradeId;
  /** Floors from quality alone (the band's floors plus `alone`). Negative when floors crumble. */
  stone: number;
  /** Of those, the extra floors a best move earned for being far ahead of every other move. */
  alone: number;
  /** Bonus floors from rarity (always 0 unless the move passed on quality). No upper limit on a best move. */
  gold: number;
  /** stone + gold. */
  floors: number;
}

/**
 * Win probability (0–100) for the side to move from an engine score in centipawns.
 * This curve was fitted by Lichess to real game results, so it reflects how much an
 * advantage is worth to humans rather than to engines.
 */
export function winPct(cp: number): number {
  const c = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

export function bandFor(loss: number): Band {
  for (const band of SCORING.bands) if (loss <= band.maxLoss) return band;
  return SCORING.bands[SCORING.bands.length - 1];
}

/**
 * How far ahead of everything else the best move of a position is: the winning chance
 * the next best move gives up, in the same points as `loss`. Zero when there is no
 * second move to compare with.
 */
export function leadOf(moves: MoveEval[]): number {
  let best = Infinity;
  let next = Infinity;
  for (const m of moves) {
    if (m.loss < best) {
      next = best;
      best = m.loss;
    } else if (m.loss < next) {
      next = m.loss;
    }
  }
  return next === Infinity ? 0 : next - best;
}

/**
 * Extra floors for a best move that stands alone: one when the next best move gives up
 * more than 5 points of winning chance, and one more each time that gap doubles. It
 * stops by itself at 100 points, which is all the winning chance there is.
 */
export function leadBonus(lead: number): number {
  const { firstAt } = SCORING.lead;
  if (!(lead > firstAt)) return 0;
  return Math.ceil(Math.log2(lead / firstAt) - 1e-9);
}

/** The gap the next best move has to give up more than, for `bonus` extra floors (the rung of the ladder). */
export function leadForBonus(bonus: number): number {
  return SCORING.lead.firstAt * 2 ** (bonus - 1);
}

/**
 * Rungs of the rarity ladder a share has reached: one when no more than 1 player in 4
 * finds the move, and one more every time that share halves. There is no top rung.
 */
export function rarityRungs(share: number): number {
  const { firstAt, smallestShare } = SCORING.rarity;
  const s = Math.max(share, smallestShare);
  if (s > firstAt) return 0;
  return 1 + Math.floor(Math.log2(firstAt / s) + 1e-9);
}

/** Bonus floors for rarity, before any band's cap: every rung is worth the same. */
export function rarityBonus(share: number): number {
  return rarityRungs(share) * SCORING.rarity.floorsPerRung;
}

/** The largest share of players that still reaches rung `rung` of the ladder. */
export function shareForRung(rung: number): number {
  return SCORING.rarity.firstAt / 2 ** (rung - 1);
}

export function rarityFor(share: number): RarityId {
  const rungs = rarityRungs(share);
  if (rungs >= SCORING.rarity.brilliantFrom) return 'hidden';
  return rungs >= SCORING.rarity.greatFrom ? 'rare' : 'common';
}

/**
 * Is this a missed win: a move in the last band that still leaves the player level or
 * better? `top` is the winning chance (0–100) the position's best move leaves them with,
 * so the move keeps `top` less what it gives up.
 */
export function isMissedWin(loss: number, top: number): boolean {
  const last = SCORING.bands[SCORING.bands.length - 1];
  return bandFor(loss) === last && top - loss >= SCORING.missedWin.keeps;
}

/**
 * Judge a move. The answer depends on numbers that mean the same thing in every position:
 * how much winning chance the move gives up against the best one there, how much the next
 * best move gives up (`lead`, from leadOf), what share of players find it, and how much
 * winning chance the best move leaves the player with (`top`, from the position).
 *   1. Quality decides the band and the floors it is worth. A best move earns more the
 *      further ahead of every other move it is.
 *   2. Rarity then adds bonus floors: without limit on a best move, and on a weaker one
 *      never enough to reach the band above.
 *   3. A move in the last band that still leaves the player level or better is a missed
 *      win, and costs less (SCORING.missedWin). Without `top` no move counts as one.
 */
export function gradeMove(move: MoveEval, lead = 0, top?: number): Verdict {
  const quality = bandFor(move.loss);
  const missed = top !== undefined && isMissedWin(move.loss, top);
  // What the move is paid as. For a missed win that is a milder band than the one its
  // loss puts it in.
  const band = missed ? (SCORING.bands.find((b) => b.id === SCORING.missedWin.costsAs) ?? quality) : quality;
  const rungs = rarityRungs(move.share);
  const gold = Math.min(band.bonusCap, rarityBonus(move.share));
  // (When the lead earns anything, the best band holds one move: the best one.)
  const alone = band.id === 'best' ? leadBonus(lead) : 0;
  const stone = band.floors + alone;

  let grade: GradeId = quality.id;
  if (missed) grade = 'miss';
  else if (band.id === 'best' && rungs >= SCORING.rarity.brilliantFrom) grade = 'brilliant';
  else if (band.id === 'best' && rungs >= SCORING.rarity.greatFrom) grade = 'great';

  return {
    uci: move.uci,
    loss: move.loss,
    share: move.share,
    band: quality.id,
    rarity: rarityFor(move.share),
    grade,
    stone,
    alone,
    gold,
    floors: stone + gold,
  };
}

/**
 * Blend the model's estimate with real answers. With few answers the estimate dominates;
 * with many, the real crowd takes over.
 */
export function blendShare(prior: number, chosen: number, total: number, weight = SCORING.crowdPriorWeight): number {
  return (chosen + weight * prior) / (total + weight);
}

/** Real answers recorded for one position. */
export interface CrowdCounts {
  /** Players who have answered. */
  total: number;
  /** How many of them chose each move, by UCI. */
  chosen: Record<string, number>;
}

/**
 * A position's moves with rarity updated by what players actually chose. Quality (loss)
 * is never touched: real answers only ever move the rarity half of the score.
 */
export function withCrowd(moves: MoveEval[], counts: CrowdCounts | null | undefined): MoveEval[] {
  if (!counts || counts.total <= 0) return moves;
  return moves.map((m) => ({ ...m, share: blendShare(m.share, counts.chosen[m.uci] ?? 0, counts.total) }));
}

export interface PositionSummary {
  /** Best move by quality (ties broken toward the more popular move). */
  best: MoveEval;
  /** The move most players choose. */
  crowd: MoveEval;
  /** Moves good enough to count as strong. */
  strong: MoveEval[];
  /** A best-band move that almost nobody finds, if the position has one. */
  gem: MoveEval | null;
  /** True when exactly one move holds the position. */
  onlyMove: boolean;
  /** Chance that a typical player picks a strong move (0–1). Higher is easier. */
  ease: number;
}

export function summarise(moves: MoveEval[]): PositionSummary {
  const byQuality = moves.slice().sort((a, b) => a.loss - b.loss || b.share - a.share);
  const best = byQuality[0];
  const crowd = moves.reduce((a, b) => (b.share > a.share ? b : a), moves[0]);
  const strong = byQuality.filter((m) => m.loss <= SCORING.strongMaxLoss);
  const gems = byQuality.filter((m) => gradeMove(m).grade === 'brilliant');
  const gem = gems.length ? gems.reduce((a, b) => (b.share < a.share ? b : a)) : null;
  const ease = strong.reduce((sum, m) => sum + m.share, 0);
  return { best, crowd, strong, gem, onlyMove: strong.length === 1, ease };
}

/**
 * Smallest and largest floor totals a band can produce, however rare the move (max may be
 * Infinity). A best move far ahead of the rest earns more than the band's floors, so for
 * the best band `min` is the least it can be.
 */
export function bandRange(band: Band): { min: number; max: number } {
  return { min: band.floors, max: band.floors + band.bonusCap };
}
