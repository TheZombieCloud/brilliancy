// How each judgement looks and reads. One place, so the board, the scene, the banner
// and the results sheet always agree.
import { SCORING } from '../shared/config.ts';
import type { GradeId } from '../shared/config.ts';
import type { Verdict } from '../shared/scoring.ts';

export interface GradeMeta {
  label: string;
  /** Chess annotation shown on the badge; "star" and "check" are drawn as icons. */
  glyph: string;
  /** Colour on dark backgrounds (the scene, the board badge). */
  color: string;
  /** The same hue, dark enough to read as writing on parchment. */
  ink: string;
  /** Emoji used in the shareable result line. */
  emoji: string;
}

export const GRADES: Record<GradeId, GradeMeta> = {
  brilliant: { label: 'Brilliant', glyph: '!!', color: '#6ff3ff', ink: '#0d8794', emoji: '💎' },
  great: { label: 'Great find', glyph: '!', color: '#ffd166', ink: '#a86f00', emoji: '🟨' },
  best: { label: 'Best move', glyph: 'star', color: '#5fe08a', ink: '#23834a', emoji: '🟩' },
  excellent: { label: 'Excellent', glyph: 'check', color: '#8fdc9f', ink: '#3f8a55', emoji: '🟩' },
  good: { label: 'Good', glyph: 'check', color: '#b7d3c2', ink: '#5d7468', emoji: '⬜' },
  inaccuracy: { label: 'Inaccuracy', glyph: '?!', color: '#e8c468', ink: '#96730f', emoji: '🟧' },
  mistake: { label: 'Mistake', glyph: '?', color: '#f59a4a', ink: '#b9560f', emoji: '🟧' },
  // Costs what a mistake costs, so it looks like one. Only the name differs.
  miss: { label: 'Missed win', glyph: '?', color: '#f59a4a', ink: '#b9560f', emoji: '🟧' },
  blunder: { label: 'Blunder', glyph: '??', color: '#ff5470', ink: '#c22742', emoji: '🟥' },
};

/**
 * How many players find a move, said the way the scoring counts it: "62%" while it is
 * common, then "1 in 5", "1 in 40", "1 in 333". Always rounded toward "more common", so
 * the number on screen never promises a floor the move did not earn.
 */
export function oneIn(share: number): string {
  const { firstAt, smallestShare } = SCORING.rarity;
  if (share > firstAt) return `${Math.ceil(share * 100)}%`;
  if (share < smallestShare) return `under 1 in ${Math.round(1 / smallestShare)}`;
  return `1 in ${Math.floor(1 / share + 1e-9)}`;
}

/** "+6", "+0", "−2" */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '+0';
}

/** The annotation a chess player would write after the move: "!!", "?", or nothing. */
export function annotation(grade: GradeId): string {
  const glyph = GRADES[grade].glyph;
  return glyph === 'star' || glyph === 'check' ? '' : glyph;
}

/** The word that lands on screen: "Brilliant!!", "Best move", "Blunder??". */
export function gradeTitle(grade: GradeId): string {
  // ("Missed win?" would read as a question.)
  return grade === 'miss' ? GRADES[grade].label : GRADES[grade].label + annotation(grade);
}

/**
 * How much winning chance a move cost: "gave up 24%". Given to the tenth when it is
 * within half a point of a line between two grades, so a close call can be seen to be one.
 */
export function gaveUp(loss: number): string {
  const close = SCORING.bands.some((b) => Math.abs(loss - b.maxLoss) < 0.5);
  return `gave up ${close ? Number(loss.toFixed(1)) : Math.round(loss)}%`;
}

export interface VerdictLines {
  /** Step 1 — how strong the move was, and the floors that earned. */
  quality: string;
  qualityFloors: string;
  /** Step 2 — how few players find it, and the bonus floors (empty when there are none). */
  rarity: string;
  rarityFloors: string;
}

const QUALITY_NAME: Record<Verdict['band'], string> = {
  best: 'best move',
  excellent: 'excellent',
  good: 'good',
  inaccuracy: 'inaccuracy',
  mistake: 'mistake',
  blunder: 'blunder',
};

/** What a move was, in a word or two. A best move far ahead of the rest is "only move". */
export function qualityName(v: Verdict): string {
  if (v.grade === 'miss') return 'missed win';
  return v.alone > 0 ? 'only move' : QUALITY_NAME[v.band];
}

/**
 * The word that lands on screen for a judged move. A rare find keeps its own name; a
 * plain best move that nothing else came close to is called what it was.
 */
export function verdictTitle(v: Verdict): string {
  return v.grade === 'best' && v.alone > 0 ? 'Only move' : gradeTitle(v.grade);
}

/** The two-part explanation shown after a move: quality first, then rarity. */
export function verdictLines(v: Verdict): VerdictLines {
  return {
    quality: qualityName(v),
    qualityFloors: signed(v.stone),
    rarity: `${oneIn(v.share)} ${v.stone >= 2 ? 'find it' : 'play this'}`,
    rarityFloors: v.gold > 0 ? `+${v.gold}` : '',
  };
}
