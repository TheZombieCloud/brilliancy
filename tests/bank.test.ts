// The position bank the game ships with (src/data/positions.json), checked against the
// rules of chess and against what the game assumes about it.
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import bankJson from '../src/data/positions.json';
import { written } from '../src/game/reveal.ts';
import { RUN, SCORING } from '../src/shared/config.ts';
import { unpackBank } from '../src/shared/positions.ts';
import type { PackedBank } from '../src/shared/positions.ts';
import { createSequence } from '../src/shared/run.ts';
import { gradeMove, summarise } from '../src/shared/scoring.ts';

const bank = unpackBank(bankJson as PackedBank);

describe('the position bank', () => {
  it('is big enough to deal a long run from every tier', () => {
    expect(bank.length).toBeGreaterThanOrEqual(500);
    expect(new Set(bank.map((p) => p.id)).size).toBe(bank.length);
    for (let tier = 1; tier <= 4; tier++) {
      expect(bank.filter((p) => p.tier === tier).length, `tier ${tier}`).toBeGreaterThanOrEqual(60);
    }
  });

  it('has a judgement for every legal move of every position, and for nothing else', () => {
    for (const p of bank) {
      const game = new Chess(p.fen);
      // The player always has White.
      expect(game.turn(), `#${p.id}`).toBe('w');
      const legal = game.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
      const judged = p.moves.map((m) => m.uci);
      expect([...judged].sort(), `#${p.id}`).toEqual([...legal].sort());
    }
  });

  it('arrives at each position by a move Black could have made', () => {
    for (const p of bank) {
      expect(p.prev, `#${p.id}`).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
      // The piece that just moved stands on the square it went to.
      const piece = new Chess(p.fen).get(p.prev.slice(2, 4) as Parameters<Chess['get']>[0]);
      expect(piece?.color, `#${p.id} ${p.prev}`).toBe('b');
    }
  });

  it('gives every position a best move, and shares that add up', () => {
    for (const p of bank) {
      const losses = p.moves.map((m) => m.loss);
      expect(Math.min(...losses), `#${p.id}`).toBe(0);
      for (const m of p.moves) {
        expect(m.loss, `#${p.id} ${m.uci}`).toBeGreaterThanOrEqual(0);
        expect(m.share, `#${p.id} ${m.uci}`).toBeGreaterThanOrEqual(0);
        expect(m.share, `#${p.id} ${m.uci}`).toBeLessThanOrEqual(1);
      }
      // Shares are stored to the nearest tenth of a percent, so the total is only roughly 1.
      const total = p.moves.reduce((sum, m) => sum + m.share, 0);
      expect(total, `#${p.id}`).toBeGreaterThan(0.95);
      expect(total, `#${p.id}`).toBeLessThan(1.05);
    }
  });

  it('is made of real decisions: a few good moves among many worse ones', () => {
    let gems = 0;
    let traps = 0;
    for (const p of bank) {
      const summary = summarise(p.moves);
      expect(summary.strong.length, `#${p.id}`).toBeGreaterThanOrEqual(1);
      expect(summary.strong.length, `#${p.id}`).toBeLessThanOrEqual(5);
      expect(p.moves.length, `#${p.id}`).toBeGreaterThanOrEqual(20);
      const best = p.moves.filter((m) => m.loss <= SCORING.bands[0].maxLoss);
      expect(best.length, `#${p.id}`).toBeLessThanOrEqual(3);
      if (summary.gem) gems++;
      if (gradeMove(summary.crowd).stone <= 0) traps++;
    }
    // Plenty of positions hide a brilliancy, and plenty punish the obvious move.
    expect(gems / bank.length).toBeGreaterThan(0.2);
    expect(traps / bank.length).toBeGreaterThan(0.2);
  });

  it('knows how much winning chance the best move leaves, so a missed win can be told from a blunder', () => {
    let missed = 0;
    let blunders = 0;
    for (const p of bank) {
      expect(p.top, `#${p.id}`).toBeGreaterThan(0);
      expect(p.top, `#${p.id}`).toBeLessThanOrEqual(100);
      for (const m of p.moves) {
        const grade = gradeMove(m, 0, p.top).grade;
        if (grade === 'miss') {
          missed++;
          // Level or better after it.
          expect(p.top - m.loss, `#${p.id} ${m.uci}`).toBeGreaterThanOrEqual(SCORING.missedWin.keeps);
        }
        if (grade === 'blunder') blunders++;
      }
    }
    // Both kinds are there, and a blunder is still by far the commoner.
    expect(missed).toBeGreaterThan(100);
    expect(blunders).toBeGreaterThan(missed);
  });

  it('says what the opponent does about a bad move, in moves that can be played', () => {
    const inaccuracy = SCORING.bands.find((b) => b.id === 'inaccuracy')!.maxLoss;
    let common = 0;
    let answered = 0;
    for (const p of bank) {
      const byMove = new Map(p.moves.map((m) => [m.uci, m]));
      for (const [uci, line] of Object.entries(p.replies)) {
        // Only a mistake or a blunder is answered. A missed win has nothing that punishes it.
        const move = byMove.get(uci);
        expect(move, `#${p.id} ${uci}`).toBeDefined();
        expect(move!.loss, `#${p.id} ${uci}`).toBeGreaterThan(inaccuracy);
        expect(gradeMove(move!, 0, p.top).grade, `#${p.id} ${uci}`).not.toBe('miss');
        // The move, the reply and what follows can all be played.
        expect(line.length, `#${p.id} ${uci}`).toBeGreaterThanOrEqual(1);
        expect(written(p.fen, [uci, ...line]), `#${p.id} ${uci}`).toHaveLength(line.length + 1);
      }
      // The bad moves players make often: nearly every one has its answer.
      for (const m of p.moves) {
        if (m.loss <= inaccuracy || m.share < 0.01 || gradeMove(m, 0, p.top).grade === 'miss') continue;
        common++;
        if (p.replies[m.uci]) answered++;
      }
    }
    expect(common).toBeGreaterThan(1000);
    expect(answered / common).toBeGreaterThan(0.99);
  });

  it('deals a long run without repeating a position', () => {
    const run = createSequence(bank, 'daily-2026-12-07');
    const longest = RUN.schedule[RUN.schedule.length - 2].until + 60;
    const seen = new Set<number>();
    for (let i = 0; i < longest; i++) seen.add(run.at(i).id);
    expect(seen.size).toBe(longest);
  });
});
