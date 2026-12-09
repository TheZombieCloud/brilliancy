// The post in the feed shows the first position of its climb and plays a move or two on
// it (server/first.ts). The server works from the bank as it is on disk and the game deals
// from the unpacked one, so the two have to agree, or the card would show a position the
// climb does not start with. And whatever the card plays must not be the answer.
import { describe, expect, it } from 'vitest';
import { cardPosition, firstPosition } from '../server/first.ts';
import bankJson from '../src/data/positions.json';
import { SCORING } from '../src/shared/config.ts';
import { unpackBank } from '../src/shared/positions.ts';
import type { PackedBank } from '../src/shared/positions.ts';
import { createSequence } from '../src/shared/run.ts';
import { bandFor, gradeMove, leadOf } from '../src/shared/scoring.ts';

const packed = (bankJson as PackedBank).positions;
const bank = unpackBank(bankJson as PackedBank);

/** What stands on each square, from the first field of a FEN. */
function squares(pieces: string): Map<string, string> {
  const on = new Map<string, string>();
  pieces.split('/').forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') x += Number(ch);
      else on.set('abcdefgh'[x++] + String(8 - y), ch);
    }
  });
  return on;
}

describe('the first position of a climb, for the post in the feed', () => {
  it('is the one the game deals first', () => {
    for (const seed of ['daily-2026-12-08', 'daily-2026-12-09', 'daily-2027-03-01', 'k7m2qx', 'bcdfgh']) {
      const dealt = createSequence(bank, seed).at(0);
      const shown = firstPosition(seed);
      expect(shown.pieces).toBe(dealt.fen.split(' ')[0]);
      expect(shown.prev).toBe(dealt.prev);
    }
  });

  it('is an easy one', () => {
    for (const seed of ['daily-2026-12-08', 'daily-2026-12-09', 'k7m2qx']) {
      const { pieces } = firstPosition(seed);
      expect(bank.find((p) => p.fen.split(' ')[0] === pieces)?.tier).toBe(1);
    }
  });

  // The card puts the opponent's piece back on the square it came from and then makes the
  // move, which only works if that piece is where the move ended and its old square is free.
  it('can have the last move made on it, whichever position it is', () => {
    for (const p of bank) {
      const on = squares(p.fen.split(' ')[0]);
      const mover = on.get(p.prev.slice(2, 4));
      expect(mover && mover === mover.toLowerCase(), `position ${p.id}`).toBe(true);
      expect(on.has(p.prev.slice(0, 2)), `position ${p.id}`).toBe(false);
    }
  });
});

describe('the moves the card plays on it', () => {
  const best = SCORING.bands[0];

  it('are never one of the best moves, and are worth what the game pays for them', () => {
    packed.forEach((p, i) => {
      const position = bank[i];
      const lead = leadOf(position.moves);
      for (const t of cardPosition(p).tries) {
        const move = position.moves.find((m) => m.uci === t.uci);
        expect(move, `position ${p.id} ${t.uci}`).toBeDefined();
        expect(bandFor(move!.loss), `position ${p.id} ${t.uci}`).not.toBe(best);
        const verdict = gradeMove(move!, lead, position.top);
        expect({ grade: t.grade, stone: t.stone, gold: t.gold }).toEqual({ grade: verdict.grade, stone: verdict.stone, gold: verdict.gold });
      }
    });
  });

  it('are at most one that costs floors, with its answer, and then one that builds', () => {
    for (const p of packed) {
      const { tries } = cardPosition(p);
      expect(tries.length).toBeLessThanOrEqual(2);
      const down = tries.filter((t) => t.stone + t.gold < 0);
      const up = tries.filter((t) => t.stone + t.gold > 0);
      expect(down.length + up.length).toBe(tries.length);
      expect(down.length).toBeLessThanOrEqual(1);
      expect(up.length).toBeLessThanOrEqual(1);
      if (down.length && up.length) expect(tries[0]).toBe(down[0]);
      for (const t of down) {
        expect(t.grade).toBe('blunder');
        expect(t.reply).toMatch(/^[a-h][1-8][a-h][1-8]$/);
      }
      for (const t of up) expect(t.reply).toBeNull();
    }
  });

  // The card slides one piece and takes off whatever stood where it lands. That is not
  // enough for castling, en passant or a promotion, so none of those may be picked.
  it('can each be drawn by sliding one piece', () => {
    for (const p of packed) {
      for (const t of cardPosition(p).tries) {
        // (Each one is played on the position as it stood: the card sets it up again in between.)
        const on = squares(p.fen.split(' ')[0]);
        for (const uci of t.reply ? [t.uci, t.reply] : [t.uci]) {
          const from = uci.slice(0, 2);
          const to = uci.slice(2, 4);
          const piece = on.get(from);
          expect(piece, `position ${p.id} ${uci}`).toBeDefined();
          const kind = piece!.toLowerCase();
          expect(uci.length).toBe(4);
          if (kind === 'k') expect(Math.abs(from.charCodeAt(0) - to.charCodeAt(0))).toBeLessThanOrEqual(1);
          if (kind === 'p') {
            expect(to[1] === '1' || to[1] === '8').toBe(false);
            if (from[0] !== to[0]) expect(on.has(to)).toBe(true);
          }
          on.set(to, piece!);
          on.delete(from);
        }
      }
    }
  });

  it('are there for most easy positions', () => {
    const easy = packed.filter((p) => p.tier === 1);
    const both = easy.filter((p) => cardPosition(p).tries.length === 2).length;
    const none = easy.filter((p) => cardPosition(p).tries.length === 0).length;
    expect(both / easy.length).toBeGreaterThan(0.6);
    expect(none / easy.length).toBeLessThan(0.1);
  });

  it('go by what players have chosen, as the game does', () => {
    // A good move that few players choose earns more than one that most do.
    const p = packed.find((q) => cardPosition(q).tries.some((t) => t.grade === 'good' && t.gold > 0));
    expect(p).toBeDefined();
    const rare = cardPosition(p!).tries.find((t) => t.grade === 'good')!;
    const common = cardPosition(p!, { total: 100000, chosen: { [rare.uci]: 90000 } }).tries.find((t) => t.uci === rare.uci);
    if (common) expect(common.gold).toBe(0);
  });
});
