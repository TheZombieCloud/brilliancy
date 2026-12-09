// The position bank: real game positions with every legal move pre-judged offline.
import type { MoveEval } from './scoring.ts';

/** On-disk form (src/data/positions.json), kept compact. */
export interface PackedPosition {
  id: number;
  /** Position with White (the player) to move. */
  fen: string;
  /** The opponent's move that led here, e.g. "c8f5". */
  prev: string;
  /** Difficulty tier 1–4 (1 = easiest). */
  tier: number;
  /** Winning chance the best move leaves the player with, in tenths of a percent (0–1000). */
  w: number;
  /** "uci,lossTenths,sharePermille;…" for every legal move. */
  m: string;
  /**
   * What follows a bad move: "uci reply answer reply;…". The first move of each is the
   * player's; the rest is the line the engine expects after it, the opponent's reply first.
   * Only for moves that give a lot away, and not for every one of those.
   */
  r?: string;
}

export interface PackedBank {
  version: number;
  generated: string;
  source: string;
  positions: PackedPosition[];
}

export interface Position {
  id: number;
  fen: string;
  prev: string;
  tier: number;
  /**
   * Winning chance (0–100) the best move leaves the player with. A move keeps this less
   * what it gives up, which is how a missed win is told from a blunder.
   */
  top: number;
  moves: MoveEval[];
  /**
   * What follows a bad move, by the move (UCI): the line the engine expects after it, the
   * opponent's reply first. Shown with the verdict, so a blunder comes with its reason.
   */
  replies: Record<string, string[]>;
}

/** The best move's winning chance as it is stored: tenths of a percent. */
export function packTop(top: number): number {
  return Math.max(0, Math.min(1000, Math.round(top * 10)));
}

export function packMoves(moves: MoveEval[]): string {
  return moves
    .map((m) => `${m.uci},${Math.min(999, Math.round(m.loss * 10))},${Math.round(m.share * 1000)}`)
    .join(';');
}

export function unpackMoves(packed: string): MoveEval[] {
  return packed.split(';').map((part) => {
    const [uci, loss, share] = part.split(',');
    return { uci, loss: Number(loss) / 10, share: Number(share) / 1000 };
  });
}

export function packReplies(replies: Record<string, string[]>): string {
  return Object.entries(replies)
    .filter(([, line]) => line.length > 0)
    .map(([uci, line]) => [uci, ...line].join(' '))
    .join(';');
}

export function unpackReplies(packed: string | undefined): Record<string, string[]> {
  const replies: Record<string, string[]> = {};
  if (!packed) return replies;
  for (const part of packed.split(';')) {
    const [uci, ...line] = part.split(' ');
    if (uci && line.length) replies[uci] = line;
  }
  return replies;
}

export function unpackBank(bank: PackedBank): Position[] {
  return bank.positions.map((p) => ({
    id: p.id,
    fen: p.fen,
    prev: p.prev,
    tier: p.tier,
    top: p.w / 10,
    moves: unpackMoves(p.m),
    replies: unpackReplies(p.r),
  }));
}
