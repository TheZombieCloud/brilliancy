// Turns raw engine scores + human-move odds into judged moves, and decides which
// positions make good puzzles. Uses the game's own scoring rules (imported straight from
// src/shared — Node strips the TypeScript types), so the bank is built with exactly the
// thresholds the game will apply.
import { gradeMove, summarise, winPct } from '../../src/shared/scoring.ts';
import { SCORING } from '../../src/shared/config.ts';

/** Join an evaluation row and a rarity row into [{ uci, loss, share, cp }], best first. */
export function judgeMoves(evalRow, rarityRow) {
  if (!evalRow?.moves?.length || !rarityRow?.moves?.length) return null;
  const share = new Map(rarityRow.moves.map(([uci, ...ps]) => [uci, ps.reduce((a, b) => a + b, 0) / ps.length / 10000]));
  const bestCp = Math.max(...evalRow.moves.map(([, cp]) => cp));
  const top = winPct(bestCp);
  const moves = [];
  for (const [uci, cp] of evalRow.moves) {
    if (!share.has(uci)) return null; // the two stages disagree on legal moves: discard
    moves.push({ uci, cp, loss: Math.max(0, top - winPct(cp)), share: share.get(uci) });
  }
  if (moves.length !== share.size) return null;
  moves.sort((a, b) => a.loss - b.loss || b.share - a.share);
  return { moves, bestCp };
}

const count = (moves, maxLoss) => moves.filter((m) => m.loss <= maxLoss).length;

/**
 * Is this position a good puzzle, and how interesting is it?
 * Returns { ok, reason?, interest, tier, summary, flags }.
 */
export function assess(moves, bestCp) {
  const bands = SCORING.bands;
  const bestMax = bands[0].maxLoss;
  const strongMax = SCORING.strongMaxLoss;
  const nBest = count(moves, bestMax);
  const nStrong = count(moves, strongMax);
  const nFine = count(moves, 10);
  const summary = summarise(moves);
  const crowdGrade = gradeMove(summary.crowd);
  const grades = moves.map(gradeMove);

  const fail = (reason) => ({ ok: false, reason, interest: 0, tier: 0, summary, flags: {} });
  if (moves.length < 20) return fail('few-moves');
  // Already won or lost: almost any move keeps the result, so rare shuffles would score.
  if (bestCp < -200) return fail('losing');
  if (bestCp > 700) return fail('already-won');
  // Quiet positions where many moves are equally fine make rarity meaningless.
  if (nBest > 3) return fail('many-best');
  if (nStrong > 5) return fail('many-strong');
  if (nFine > 9) return fail('many-fine');
  // Everybody plays the best move (an obvious recapture, say): nothing to find.
  if (crowdGrade.band === 'best' && summary.crowd.share > 0.8) return fail('obvious');

  const hasGem = grades.some((g) => g.grade === 'brilliant');
  const hasGreat = grades.some((g) => g.grade === 'great');
  const trap = crowdGrade.band === 'mistake' || crowdGrade.band === 'blunder';
  const softTrap = crowdGrade.band === 'inaccuracy';
  const onlyMove = nStrong === 1;

  // How much better the hidden move is than what the crowd plays: the bigger the gap,
  // the more finding it feels like a discovery rather than a coin flip between equals.
  const gemMargin = summary.gem ? Math.max(0, summary.crowd.loss - summary.gem.loss) : 0;

  let interest = 0;
  if (hasGem) interest += 3 + Math.min(2, gemMargin / 3);
  if (hasGreat) interest += 1.5;
  if (trap) interest += 2;
  if (softTrap) interest += 1;
  if (nStrong >= 2 && nStrong <= 4) interest += 1;
  if (onlyMove && summary.best.share > 0.12 && summary.best.share < 0.6) interest += 1;
  // A choice between an obvious good move and a rarer, equally good one is the core decision.
  if (crowdGrade.band === 'best' && (hasGem || hasGreat)) interest += 1.5;

  const tier = tierFor(summary.ease);

  return {
    ok: true,
    interest,
    tier,
    summary,
    flags: { hasGem, hasGreat, trap, softTrap, onlyMove, nBest, nStrong, nFine },
  };
}

/** The difficulty tier (1 = easiest) for a position where that share of players pick a strong move. */
export function tierFor(ease) {
  return ease >= 0.62 ? 1 : ease >= 0.4 ? 2 : ease >= 0.22 ? 3 : 4;
}

/** Share of the bank per difficulty tier (1 = easiest). */
export const TIER_SHARE = [0.26, 0.3, 0.26, 0.18];
/** At most this share of each tier may be "only one move holds" positions. */
export const ONLY_MOVE_CAP = 0.3;

/**
 * Pick `size` positions from the assessed pool: per tier, most interesting first,
 * with a cap on only-move positions. `order(id)` breaks ties deterministically.
 */
export function shortlist(pool, size, order, log = () => {}) {
  const chosen = [];
  for (let tier = 1; tier <= 4; tier++) {
    const want = Math.round(size * TIER_SHARE[tier - 1]);
    const inTier = pool
      .filter((p) => p.tier === tier)
      .sort((a, b) => b.interest - a.interest || order(a.id) - order(b.id));
    const maxOnly = Math.floor(want * ONLY_MOVE_CAP);
    let only = 0;
    const picked = [];
    for (const p of inTier) {
      if (picked.length >= want) break;
      if (p.flags.onlyMove) {
        if (only >= maxOnly) continue;
        only++;
      }
      picked.push(p);
    }
    chosen.push(...picked);
    log(`tier ${tier}: ${inTier.length} available, picked ${picked.length} (only-move ${only})`);
  }
  return chosen;
}

/** Assess every position that has both an evaluation and rarity data. */
export function assessAll(evals, rarity, { overrides, quantise } = {}) {
  const reasons = {};
  const pool = [];
  for (const [id, evalRow] of evals) {
    const rarityRow = rarity.get(id);
    if (!rarityRow || evalRow.error) continue;
    let row = evalRow;
    const deeper = overrides?.get(id);
    if (deeper?.moves?.length) {
      const byMove = new Map(deeper.moves);
      row = { ...evalRow, moves: evalRow.moves.map(([uci, cp]) => [uci, byMove.has(uci) ? byMove.get(uci) : cp]) };
    }
    const judged = judgeMoves(row, rarityRow);
    if (!judged) {
      reasons.mismatch = (reasons.mismatch ?? 0) + 1;
      continue;
    }
    const moves = quantise ? quantise(judged.moves) : judged.moves;
    const result = assess(moves, judged.bestCp);
    if (!result.ok) {
      reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
      continue;
    }
    pool.push({ id, moves, bestCp: judged.bestCp, verified: Boolean(deeper?.moves?.length), ...result });
  }
  return { pool, reasons };
}
