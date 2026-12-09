import { describe, expect, it } from 'vitest';
import { RUN } from '../src/shared/config.ts';
import type { Position } from '../src/shared/positions.ts';
import { createSequence, dailyRoute, dailySeed, newCode, newRoute, routeFor } from '../src/shared/run.ts';
import { seededRandom } from '../src/shared/rng.ts';
import { standing, topFloor } from '../src/shared/standing.ts';
import type { Score } from '../src/shared/standing.ts';

const board: Score[] = [
  { name: 'ana', floor: 45 },
  { name: 'bo', floor: 61 },
  { name: 'cy', floor: 30 },
  { name: 'di', floor: 45 },
  { name: 'ed', floor: 12 },
];

describe('where a score stands', () => {
  it('counts the players above, and names the nearest one', () => {
    const s = standing(board, 40);
    expect(s.rank).toBe(4); // bo, ana and di are higher
    expect(s.players).toBe(6);
    expect(s.next?.floor).toBe(45);
    expect(s.behind).toBe(5);
  });

  it('is first with nobody above, and has no one to catch', () => {
    const s = standing(board, 70);
    expect(s.rank).toBe(1);
    expect(s.next).toBeNull();
    expect(s.behind).toBe(0);
    expect(standing([], 6)).toEqual({ rank: 1, players: 1, next: null, behind: 0 });
  });

  it('shares a place with a player on the same floor', () => {
    // Level with ana and di: only bo is above.
    const s = standing(board, 45);
    expect(s.rank).toBe(2);
    expect(s.next?.name).toBe('bo');
    expect(s.behind).toBe(16);
  });

  it('never gets worse as the run climbs, and the gap to the next player only closes', () => {
    let last = standing(board, 0);
    for (let floor = 1; floor <= 80; floor++) {
      const now = standing(board, floor);
      expect(now.rank).toBeLessThanOrEqual(last.rank);
      // Same player still ahead: one floor nearer. Otherwise they have been caught, and
      // the place is better for it. (At the top there is nobody left to catch.)
      if (now.next && last.next && now.next.floor === last.next.floor) expect(now.behind).toBe(last.behind - 1);
      else if (last.next) expect(now.rank).toBeLessThan(last.rank);
      else expect(now).toEqual(last);
      last = now;
    }
    expect(last.rank).toBe(1);
  });

  it('one floor more than "behind" passes them', () => {
    const s = standing(board, 40);
    expect(standing(board, 40 + s.behind).rank).toBe(2); // level with them: a shared place
    expect(standing(board, 40 + s.behind + 1).rank).toBe(2);
    expect(standing(board, 40 + s.behind + 1).next?.name).toBe('bo');
  });

  it('knows the score to beat', () => {
    expect(topFloor(board)).toBe(61);
    expect(topFloor([])).toBe(0);
  });
});

describe('climbs', () => {
  const noon = new Date('2026-12-09T12:00:00Z');

  it("today's is a daily climb, numbered from the first day", () => {
    const today = dailyRoute(noon);
    expect(today).toEqual({ seed: 'daily-2026-12-09', kind: 'daily', number: 2, date: '2026-12-09', by: null });
    expect(dailyRoute(new Date(`${RUN.dailyEpoch}T00:00:00Z`)).number).toBe(1);
    expect(today.seed).toBe(dailySeed(noon).seed);
  });

  it('a daily seed is the same climb again later, with its own number', () => {
    expect(routeFor('daily-2026-12-08', null, noon)).toEqual({
      seed: 'daily-2026-12-08',
      kind: 'daily',
      number: 1,
      date: '2026-12-08',
      by: null,
    });
    expect(routeFor(dailyRoute(noon).seed, null, noon)).toEqual(dailyRoute(noon));
  });

  it("refuses tomorrow's climb, and days that never were", () => {
    expect(routeFor('daily-2026-12-10', null, noon)).toBeNull();
    expect(routeFor('daily-2026-12-07', null, noon)).toBeNull(); // before the first one
    expect(routeFor('daily-2026-02-31', null, new Date('2027-01-01T00:00:00Z'))).toBeNull();
    expect(routeFor('daily-soon', null, noon)).toBeNull();
  });

  it('a player can start one of their own, named by a short code', () => {
    const rand = seededRandom('codes');
    const made = newRoute(rand);
    expect(made.kind).toBe('made');
    expect(made.seed).toMatch(/^[a-z0-9]{6}$/);
    expect(made.by).toBeNull();
    // What newRoute hands out, routeFor takes back: that is how a link or a post reopens it.
    expect(routeFor(made.seed, 'ana', noon)).toEqual({ ...made, by: 'ana' });
    // No vowels, so no words; and no two alike in any sensible number of tries.
    const codes = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const code = newCode(rand);
      expect(code).toMatch(/^[^aeiou01lo]{6}$/);
      codes.add(code);
    }
    expect(codes.size).toBe(2000);
  });

  it('refuses anything that is not a seed', () => {
    for (const junk of ['', 'abc', 'has space', 'UPPER1', '../etc', '<b>x</b>', 'x'.repeat(13)]) {
      expect(routeFor(junk, null, noon)).toBeNull();
    }
  });

  it('the same seed deals the same positions, whoever plays it and whenever', () => {
    const bank: Position[] = [];
    for (let id = 1; id <= 80; id++) bank.push({ id, fen: '', prev: '', tier: 1 + (id % 4), moves: [] } as unknown as Position);
    const seed = newCode(seededRandom('one'));
    const first = createSequence(bank, seed);
    const again = createSequence(bank, seed);
    const other = createSequence(bank, newCode(seededRandom('two')));
    const ids = (run: ReturnType<typeof createSequence<Position>>) => Array.from({ length: 40 }, (_, i) => run.at(i).id);
    expect(ids(again)).toEqual(ids(first));
    expect(ids(other)).not.toEqual(ids(first));
  });
});
