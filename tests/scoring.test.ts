import { describe, expect, it } from 'vitest';
import { FEEDBACK_SECONDS, SCORING, STORM } from '../src/shared/config.ts';
import {
  bandFor,
  bandRange,
  blendShare,
  gradeMove,
  isMissedWin,
  leadBonus,
  leadForBonus,
  leadOf,
  rarityBonus,
  rarityFor,
  rarityRungs,
  shareForRung,
  summarise,
  winPct,
} from '../src/shared/scoring.ts';
import type { MoveEval } from '../src/shared/scoring.ts';
import { knockedBack, stormPace, stormSpeed } from '../src/shared/storm.ts';
import { createSequence, dailySeed } from '../src/shared/run.ts';
import { packMoves, unpackMoves } from '../src/shared/positions.ts';
import type { Position } from '../src/shared/positions.ts';

const move = (loss: number, share: number, uci = 'e2e4'): MoveEval => ({ uci, loss, share });

describe('quality comes first, rarity second', () => {
  it('bands are ordered from best to worst and cover every loss', () => {
    const losses = SCORING.bands.map((b) => b.maxLoss);
    expect(losses).toEqual(losses.slice().sort((a, b) => a - b));
    expect(losses[losses.length - 1]).toBe(Infinity);
    const floors = SCORING.bands.map((b) => b.floors);
    expect(floors).toEqual(floors.slice().sort((a, b) => b - a));
  });

  it('no amount of rarity lets a weaker band outscore a stronger one', () => {
    // The guarantee the whole game rests on: for any two bands, the worst total of the
    // stronger band is strictly above the best total of the weaker band.
    for (let i = 0; i < SCORING.bands.length - 1; i++) {
      const stronger = bandRange(SCORING.bands[i]);
      const weaker = bandRange(SCORING.bands[i + 1]);
      expect(stronger.min).toBeGreaterThan(weaker.max);
    }
  });

  it('holds for every pair of concrete moves', () => {
    const losses = [0, 0.5, 1, 1.01, 2, 2.5, 2.6, 4, 5, 5.1, 8, 10, 10.1, 15, 20, 20.1, 40, 99];
    const shares = [0, 0.000001, 0.001, 0.03, 0.0625, 0.1, 0.125, 0.2, 0.25, 0.26, 0.6, 1];
    // …and however far ahead of the rest the best move of the position is.
    for (const lead of [0, 6, 25, 99]) {
      const all = losses.flatMap((l) => shares.map((s) => gradeMove(move(l, s), lead)));
      for (const a of all) {
        for (const b of all) {
          if (bandFor(a.loss).id !== bandFor(b.loss).id && a.loss < b.loss) {
            expect(a.floors).toBeGreaterThan(b.floors);
          }
        }
      }
    }
  });

  it('rarity never takes floors away and only helps moves that pass on quality', () => {
    for (const band of SCORING.bands) {
      const loss = band.maxLoss === Infinity ? 60 : band.maxLoss;
      const common = gradeMove(move(loss, 0.6));
      const hidden = gradeMove(move(loss, 0.01));
      expect(hidden.floors).toBeGreaterThanOrEqual(common.floors);
      expect(hidden.stone).toBe(common.stone);
      if (band.floors <= 1) expect(hidden.gold).toBe(0);
    }
  });

  it('within the best band, rarer moves earn more', () => {
    const common = gradeMove(move(0, 0.5));
    const rare = gradeMove(move(0.4, 0.1));
    const hidden = gradeMove(move(0.9, 0.02));
    expect(common.grade).toBe('best');
    expect(rare.grade).toBe('great');
    expect(hidden.grade).toBe('brilliant');
    expect(hidden.floors).toBeGreaterThan(rare.floors);
    expect(rare.floors).toBeGreaterThan(common.floors);
  });

  it('twice as rare is always worth exactly one more rung, and every rung the same', () => {
    // The ladder: 1 in 4, 1 in 8, 1 in 16 … each rung the same step above the last.
    const step = SCORING.rarity.floorsPerRung;
    expect(step).toBeGreaterThanOrEqual(1);
    expect(rarityRungs(0.26)).toBe(0);
    expect(rarityRungs(0.25)).toBe(1);
    expect(rarityRungs(0.125)).toBe(2);
    expect(rarityRungs(0.0625)).toBe(3);
    for (let n = 1; n <= 8; n++) {
      const rung = shareForRung(n);
      expect(rarityRungs(rung)).toBe(n);
      expect(rarityRungs(rung * 1.02)).toBe(n - 1);
      expect(rarityRungs(rung / 2)).toBe(n + 1);
      expect(rarityBonus(rung)).toBe(n * step);
    }
    // Anywhere on the scale, not only on the rungs.
    for (const share of [0.21, 0.17, 0.09, 0.043, 0.012, 0.004]) {
      expect(rarityRungs(share / 2)).toBe(rarityRungs(share) + 1);
      expect(rarityBonus(share / 2)).toBe(rarityBonus(share) + step);
    }
    expect(rarityBonus(0.5)).toBe(0);
  });

  it('pays a best move in full for rarity, and a weaker move only up to its cap', () => {
    const step = SCORING.rarity.floorsPerRung;
    const [best, ...weaker] = SCORING.bands;
    expect(gradeMove(move(0, 0.25)).gold).toBe(step);
    expect(gradeMove(move(0, 0.0625)).gold).toBe(3 * step);
    expect(gradeMove(move(0, 0.0625)).floors).toBe(best.floors + 3 * step);
    for (const band of weaker) {
      const loss = band.maxLoss === Infinity ? 60 : band.maxLoss;
      expect(gradeMove(move(loss, 0.0001)).gold).toBe(band.bonusCap);
    }
  });

  it('pays a rare excellent or good move a whole rung, and still less than the band above', () => {
    // Rarity has to count for something below the best band too. The bands are far
    // enough apart for the first rung to be paid in full.
    const step = SCORING.rarity.floorsPerRung;
    for (const [i, id] of [
      [1, 'excellent'],
      [2, 'good'],
    ] as const) {
      const band = SCORING.bands[i];
      expect(band.id).toBe(id);
      const common = gradeMove(move(band.maxLoss, 0.6));
      const rare = gradeMove(move(band.maxLoss, 0.25));
      expect(rare.floors - common.floors).toBeGreaterThanOrEqual(step);
      expect(rare.floors).toBeLessThan(SCORING.bands[i - 1].floors);
    }
  });

  it('puts no ceiling on a best move', () => {
    // Real answers can show a move to be far rarer than the estimate could say.
    const before = SCORING.rarity.smallestShare;
    SCORING.rarity.smallestShare = 0;
    try {
      let last = gradeMove(move(0, 0.3)).floors;
      for (const share of [0.2, 0.05, 0.01, 0.001, 0.0001, 0.00001, 0.000001]) {
        const floors = gradeMove(move(0, share)).floors;
        expect(floors).toBeGreaterThan(last);
        last = floors;
      }
      expect(last).toBeGreaterThan(20);
    } finally {
      SCORING.rarity.smallestShare = before;
    }
    expect(bandRange(SCORING.bands[0]).max).toBe(Infinity);
  });

  it('is the same rule in every position: only the numbers matter', () => {
    // Nothing else about the position goes in, so the same quality, lead and rarity
    // always pay the same.
    const a = gradeMove(move(0.2, 0.031, 'e2e4'), 12);
    const b = gradeMove(move(0.2, 0.031, 'g1f3'), 12);
    expect([a.grade, a.stone, a.gold]).toEqual([b.grade, b.stone, b.gold]);
    // How rare a move is never changes what it earns for quality.
    expect(gradeMove(move(0, 0.9)).stone).toBe(gradeMove(move(0, 0.001)).stone);
    expect(gradeMove(move(0, 0.9), 30).stone).toBe(gradeMove(move(0, 0.001), 30).stone);
  });

  it('a rare bad move is still a bad move', () => {
    expect(gradeMove(move(30, 0.001)).grade).toBe('blunder');
    expect(gradeMove(move(30, 0.001)).floors).toBeLessThan(0);
    expect(gradeMove(move(12, 0.001)).grade).toBe('mistake');
    expect(gradeMove(move(12, 0.001)).gold).toBe(0);
  });

  it('only a best-band move can be brilliant or great', () => {
    expect(gradeMove(move(1.5, 0.01)).grade).toBe('excellent');
    expect(gradeMove(move(4, 0.01)).grade).toBe('good');
  });
});

describe('a best move is worth more when nothing else comes close', () => {
  const first = SCORING.lead.firstAt;

  it('measures how far ahead of the next best move the best one is', () => {
    expect(leadOf([move(0, 0.2, 'a'), move(12, 0.5, 'b'), move(30, 0.3, 'c')])).toBe(12);
    expect(leadOf([move(30, 0.3, 'c'), move(0.4, 0.5, 'b'), move(0, 0.2, 'a')])).toBe(0.4);
    // Two equally good moves: neither stands alone.
    expect(leadOf([move(0, 0.5, 'a'), move(0, 0.5, 'b'), move(40, 0, 'c')])).toBe(0);
    // Nothing to compare with.
    expect(leadOf([move(0, 1, 'a')])).toBe(0);
    expect(leadOf([])).toBe(0);
  });

  it('twice the gap is always worth exactly one more floor', () => {
    expect(leadBonus(0)).toBe(0);
    expect(leadBonus(first)).toBe(0);
    for (let n = 1; n <= 4; n++) {
      const rung = leadForBonus(n);
      expect(leadBonus(rung)).toBe(n - 1);
      expect(leadBonus(rung + 0.1)).toBe(n);
      expect(leadBonus(rung * 2 + 0.1)).toBe(n + 1);
    }
    for (const lead of [5.3, 7, 11.5, 19, 33, 48]) {
      expect(leadBonus(lead * 2)).toBe(leadBonus(lead) + 1);
    }
  });

  it('has no cap of its own: it ends where winning chance does', () => {
    let last = 0;
    for (let lead = 0; lead <= 100; lead += 0.1) {
      const bonus = leadBonus(lead);
      expect(bonus).toBeGreaterThanOrEqual(last);
      last = bonus;
    }
    // With the first floor at 5 points, 100 points is four doublings and a bit: +5.
    expect(leadBonus(100)).toBe(Math.ceil(Math.log2(100 / first)));
    expect(leadBonus(1000)).toBeGreaterThan(leadBonus(100));
  });

  it('goes to the best move only, and counts as quality', () => {
    const plain = gradeMove(move(0, 0.5));
    const alone = gradeMove(move(0, 0.5), 25);
    expect(alone.alone).toBe(leadBonus(25));
    expect(alone.stone).toBe(plain.stone + alone.alone);
    expect(alone.gold).toBe(plain.gold);
    expect(alone.floors).toBe(alone.stone + alone.gold);
    // It does not change what the move is called: that is still about how few find it.
    expect(alone.grade).toBe('best');
    expect(gradeMove(move(0, 0.01), 25).grade).toBe('brilliant');
    // The moves it is ahead of get nothing from it.
    for (const loss of [2, 4, 8, 15, 40]) {
      expect(gradeMove(move(loss, 0.5), 25).alone).toBe(0);
      expect(gradeMove(move(loss, 0.5), 25).stone).toBe(gradeMove(move(loss, 0.5)).stone);
    }
  });

  it('adds to rarity, with neither taking from the other', () => {
    const v = gradeMove(move(0, 0.02), 45);
    expect(v.stone).toBe(SCORING.bands[0].floors + leadBonus(45));
    expect(v.gold).toBe(rarityBonus(0.02));
  });

  it('is only earned when every other move is short of good', () => {
    // So "only move" on screen is true: the hint above the board counts the same way.
    expect(first).toBeGreaterThanOrEqual(SCORING.strongMaxLoss);
    const moves = [move(0, 0.3, 'a'), move(first + 0.1, 0.5, 'b'), move(30, 0.2, 'c')];
    expect(leadBonus(leadOf(moves))).toBe(1);
    expect(summarise(moves).onlyMove).toBe(true);
  });
});

describe('a missed win is not a blunder', () => {
  const { keeps, costsAs } = SCORING.missedWin;
  const last = SCORING.bands[SCORING.bands.length - 1];
  const paidAs = SCORING.bands.find((b) => b.id === costsAs)!;
  /** The most a move can give up without being in the last band. */
  const line = SCORING.bands[SCORING.bands.length - 2].maxLoss;

  it('is a move in the last band that still leaves the player level or better', () => {
    // From a winning position (90), giving up 30 leaves 60: a win was missed, nothing was
    // thrown away.
    const v = gradeMove(move(30, 0.4), 0, 90);
    expect(v.grade).toBe('miss');
    expect(v.band).toBe(last.id);
    // The same loss from a level game leaves the player losing: that is a blunder.
    expect(gradeMove(move(30, 0.4), 0, 50).grade).toBe('blunder');
    // Exactly `keeps` left counts. A tenth less does not.
    expect(gradeMove(move(30, 0.4), 0, keeps + 30).grade).toBe('miss');
    expect(gradeMove(move(30, 0.4), 0, keeps + 29.9).grade).toBe('blunder');
    expect(isMissedWin(30, keeps + 30)).toBe(true);
    expect(isMissedWin(line, 100)).toBe(false);
  });

  it('costs what the milder band costs: its floors and its seconds', () => {
    const v = gradeMove(move(30, 0.0001), 0, 95);
    expect(v.stone).toBe(paidAs.floors);
    expect(v.gold).toBe(Math.min(paidAs.bonusCap, rarityBonus(0.0001)));
    expect(v.floors).toBeGreaterThan(last.floors);
    expect(STORM.reactions.miss).toEqual(STORM.reactions[costsAs]);
    expect(FEEDBACK_SECONDS.miss).toBe(FEEDBACK_SECONDS[costsAs]);
  });

  it('softens the last band and nothing else', () => {
    expect(gradeMove(move(15, 0.4), 0, 95).grade).toBe('mistake');
    expect(gradeMove(move(4, 0.4), 0, 95).grade).toBe('good');
    expect(gradeMove(move(0, 0.4), 0, 95).grade).toBe('best');
    expect(gradeMove(move(0, 0.01), 0, 95).grade).toBe('brilliant');
    // Without the position's winning chance, nothing is a missed win.
    expect(gradeMove(move(30, 0.4)).grade).toBe('blunder');
  });

  it('never puts a worse move ahead of a better one in the same position', () => {
    const losses = [0, 0.5, 1, 1.01, 2.5, 2.6, 5, 5.1, 10, 10.1, 15, 20, 20.1, 25, 30, 35, 40, 45, 50, 60, 99];
    for (const top of [40, 50, 55, 70, 85, 100]) {
      for (const lead of [0, 6, 25]) {
        // The same rarity for all, so only quality is compared.
        const all = losses.map((l) => gradeMove(move(l, 0.5), lead, top));
        for (let i = 1; i < all.length; i++) {
          // The more a move gives up, the fewer floors it gets and the more the storm gains.
          expect(all[i].floors).toBeLessThanOrEqual(all[i - 1].floors);
          expect(STORM.reactions[all[i].grade].lunge).toBeGreaterThanOrEqual(STORM.reactions[all[i - 1].grade].lunge);
        }
      }
    }
  });

  it('still loses to every move of a stronger band, however rare it is', () => {
    for (const top of [75, 85, 100]) {
      const miss = gradeMove(move(line + 5, 0.0001), 0, top);
      expect(miss.grade).toBe('miss');
      for (const band of SCORING.bands.slice(0, -2)) {
        expect(gradeMove(move(band.maxLoss, 0.9), 0, top).floors).toBeGreaterThan(miss.floors);
      }
    }
  });
});

describe('helpers', () => {
  it('win probability is symmetric and monotonic', () => {
    expect(winPct(0)).toBeCloseTo(50, 5);
    expect(winPct(100) + winPct(-100)).toBeCloseTo(100, 5);
    expect(winPct(300)).toBeGreaterThan(winPct(100));
    expect(winPct(100000)).toBeLessThanOrEqual(100);
  });

  it('names how rare a move is from the same ladder', () => {
    expect(rarityFor(0.01)).toBe('hidden');
    expect(rarityFor(0.1)).toBe('rare');
    expect(rarityFor(0.5)).toBe('common');
  });

  it('blending moves from the estimate toward the real crowd', () => {
    expect(blendShare(0.04, 0, 0)).toBeCloseTo(0.04);
    expect(blendShare(0.04, 500, 1000)).toBeGreaterThan(0.4);
    expect(blendShare(0.04, 1, 3)).toBeLessThan(0.1);
  });

  it('summarises a position', () => {
    const s = summarise([move(0, 0.03, 'a'), move(0.5, 0.5, 'b'), move(4, 0.2, 'c'), move(30, 0.27, 'd')]);
    expect(s.best.uci).toBe('a');
    expect(s.crowd.uci).toBe('b');
    expect(s.strong.map((m) => m.uci)).toEqual(['a', 'b', 'c']);
    expect(s.gem?.uci).toBe('a');
    expect(s.onlyMove).toBe(false);
    expect(s.ease).toBeCloseTo(0.73);
  });

  it('packs and unpacks moves', () => {
    const back = unpackMoves(packMoves([move(1.24, 0.0326, 'e7e8q'), move(150, 0.5, 'a2a3')]));
    expect(back).toEqual([move(1.2, 0.033, 'e7e8q'), move(99.9, 0.5, 'a2a3')]);
  });
});

describe('storm', () => {
  const start = STORM.startHeight;

  it('waits out the grace period, then never stops', () => {
    expect(stormSpeed(0, start, 5)).toBe(0);
    expect(stormSpeed(STORM.grace + 1, start, 5)).toBe(STORM.baseSpeed);
    expect(stormSpeed(1e6, start, 5)).toBeGreaterThan(0);
  });

  it('climbs faster the higher the rook stands, with no top speed', () => {
    const speeds = [start, 20, 60, 150, 400, 1000].map((height) => stormSpeed(60, height, 5));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
    // Every floor multiplies it by the same amount, wherever the rook stands.
    expect(stormSpeed(60, 31, 5) / stormSpeed(60, 30, 5)).toBeCloseTo(STORM.growth, 9);
    expect(stormSpeed(60, 201, 5) / stormSpeed(60, 200, 5)).toBeCloseTo(STORM.growth, 9);
    // Below the starting height (floors have crumbled) it is no slower than at the start.
    expect(stormPace(start - 4)).toBe(STORM.baseSpeed);
  });

  it('goes by the height, not by the clock', () => {
    // The same floor means the same storm, however long it took to get there.
    expect(stormSpeed(10, 80, 5)).toBe(stormSpeed(5000, 80, 5));
  });

  it('goes easy while the opening moves are played', () => {
    expect(stormPace(30, 0)).toBeCloseTo(stormPace(30) * STORM.easePace, 12);
    expect(stormPace(30, STORM.easeMoves - 1)).toBe(stormPace(30, 0));
    expect(stormPace(30, STORM.easeMoves)).toBe(stormPace(30));
    expect(STORM.easePace).toBeGreaterThan(0); // easy, never stopped
    // The leash is not eased: the pawns close up to it as fast as ever.
    expect(stormSpeed(60, 30, STORM.leash + 5, 0) - stormSpeed(60, 30, STORM.leash, 0)).toBeCloseTo(5 * STORM.sprint, 9);
  });

  it('sprints when the rook is further clear than the leash, and only then', () => {
    expect(stormSpeed(60, 30, STORM.leash)).toBe(stormSpeed(60, 30, 2));
    expect(stormSpeed(60, 30, STORM.leash + 5)).toBeCloseTo(stormPace(30) + 5 * STORM.sprint, 9);
    expect(stormSpeed(60, 30, STORM.leash + 15)).toBeGreaterThan(stormSpeed(60, 30, STORM.leash + 5));
  });

  it('knockback is bounded, and never moves the storm up', () => {
    expect(knockedBack(20, 24, 3)).toBe(17);
    expect(knockedBack(1, 4, 3)).toBe(0);
    // Not thrown further below the top than the limit…
    expect(knockedBack(40 - STORM.maxGapAfterKnockback + 2, 40, 3)).toBe(40 - STORM.maxGapAfterKnockback);
    // …but a lead that is already bigger than that is left alone, however big.
    expect(knockedBack(10, 40, 3)).toBe(10);
    expect(knockedBack(10, 400, 3)).toBe(10);
  });
});

describe('run sequence', () => {
  const bank: Position[] = Array.from({ length: 80 }, (_, i) => ({
    id: i + 1,
    fen: '',
    prev: '',
    tier: (i % 4) + 1,
    top: 50,
    moves: [],
    replies: {},
  }));

  it('is the same for the same seed and different for another', () => {
    const a = createSequence(bank, 'daily-2026-12-07');
    const b = createSequence(bank, 'daily-2026-12-07');
    const c = createSequence(bank, 'daily-2026-12-08');
    const ids = (s: ReturnType<typeof createSequence<Position>>) => Array.from({ length: 30 }, (_, i) => s.at(i).id);
    expect(ids(a)).toEqual(ids(b));
    expect(ids(a)).not.toEqual(ids(c));
  });

  it('starts easy and does not repeat a position', () => {
    const s = createSequence(bank, 'x');
    const first = Array.from({ length: 60 }, (_, i) => s.at(i));
    expect(first.slice(0, 3).every((p) => p.tier === 1)).toBe(true);
    expect(new Set(first.map((p) => p.id)).size).toBe(60);
  });

  it('keeps going after the bank is exhausted', () => {
    const s = createSequence(bank, 'y');
    expect(s.at(200)).toBeDefined();
  });

  it('numbers the daily climb from the epoch', () => {
    expect(dailySeed(new Date('2026-12-08T10:00:00Z'))).toEqual({ seed: 'daily-2026-12-08', number: 1, date: '2026-12-08' });
    expect(dailySeed(new Date('2026-12-10T00:00:00Z')).number).toBe(3);
  });
});
