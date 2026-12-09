import { describe, expect, it } from 'vitest';
import { botScores, withBots } from '../src/game/bots.ts';
import { mergedFirsts } from '../src/game/services.ts';
import type { Services } from '../src/game/services.ts';
import { STORM } from '../src/shared/config.ts';
import { BODIES, DEFAULT_LOOK, FLOURISHES, readLook } from '../src/shared/look.ts';
import { dailySeed } from '../src/shared/run.ts';
import { listScores, shownRows, standing } from '../src/shared/standing.ts';
import type { Score } from '../src/shared/standing.ts';

const others: Score[] = [
  { name: 'ana', floor: 45 },
  { name: 'bo', floor: 61 },
  { name: 'cy', floor: 30 },
  { name: 'di', floor: 45 },
  { name: 'ed', floor: 12 },
];

describe('the list of scores', () => {
  it('runs best first, and players level on floors share a place', () => {
    const list = listScores(others, null);
    expect(list.map((row) => row.name)).toEqual(['bo', 'ana', 'di', 'cy', 'ed']);
    expect(list.map((row) => row.rank)).toEqual([1, 2, 2, 4, 5]);
    expect(list.some((row) => row.me)).toBe(false);
  });

  it('puts the player among the others, at the place the game gives them', () => {
    for (const floor of [5, 12, 40, 45, 61, 70]) {
      const list = listScores(others, { floor, look: DEFAULT_LOOK });
      const me = list.find((row) => row.me);
      expect(list).toHaveLength(others.length + 1);
      expect(me?.name).toBe('You');
      expect(me?.floor).toBe(floor);
      expect(me?.rank).toBe(standing(others, floor).rank);
    }
  });

  it('lists the player ahead of anyone level with them', () => {
    const list = listScores(others, { floor: 45 });
    expect(list.map((row) => row.name)).toEqual(['bo', 'You', 'ana', 'di', 'cy', 'ed']);
    expect(list.map((row) => row.rank)).toEqual([1, 2, 2, 2, 5, 6]);
  });

  it('shows a short list whole', () => {
    expect(shownRows(0, -1)).toEqual([]);
    expect(shownRows(6, 3)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(shownRows(40, -1)).toHaveLength(40);
  });

  it('cuts a long list down to its top and the rows around the player', () => {
    // Nobody of the player's on it: the top, then the rest left out.
    expect(shownRows(500, -1)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1]);
    // Well down it: the top, a gap, two either side, a gap.
    expect(shownRows(500, 200)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, 198, 199, 200, 201, 202, -1]);
    // In the top already.
    expect(shownRows(500, 4)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1]);
    // Just under it: no gap where no rows are missing.
    expect(shownRows(500, 11)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, -1]);
    // Last of all: nothing left out after them.
    expect(shownRows(500, 499)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, 497, 498, 499]);
  });
});

describe('the demo bots', () => {
  const today = dailySeed().seed;

  it('are the same every time for the same climb, and different on another', () => {
    expect(botScores(today)).toEqual(botScores(today));
    expect(botScores('daily-2026-12-07').map((s) => s.floor)).not.toEqual(botScores('daily-2026-12-08').map((s) => s.floor));
  });

  it('are all named as bots, each with a name of its own', () => {
    const scores = botScores(today);
    expect(scores.length).toBeGreaterThanOrEqual(20);
    for (const score of scores) expect(score.name).toMatch(/bot( \d+)?$/);
    expect(new Set(scores.map((s) => s.name)).size).toBe(scores.length);
    const more = botScores(today, 75);
    expect(new Set(more.map((s) => s.name)).size).toBe(75);
    for (const score of more) expect(score.name).toMatch(/bot( \d+)?$/);
  });

  it('finish where a crowd does: none under the start, most of them in the middle', () => {
    const floors = botScores(today, 2000).map((s) => s.floor);
    expect(Math.min(...floors)).toBeGreaterThanOrEqual(STORM.startHeight);
    const mean = floors.reduce((a, b) => a + b, 0) / floors.length;
    expect(mean).toBeGreaterThan(84);
    expect(mean).toBeLessThan(95);
    const middle = floors.filter((f) => f >= 55 && f <= 123).length / floors.length;
    expect(middle).toBeGreaterThan(0.6);
    expect(middle).toBeLessThan(0.76);
  });

  it('wear something: every body turns up among them', () => {
    const looks = botScores(today, 300).map((s) => s.look);
    for (const body of BODIES) expect(looks.some((look) => look?.body === body)).toBe(true);
  });

  it('are on the daily climb only, and the game is told they are bots', async () => {
    const plain = { standIns: false, board: async (): Promise<Score[]> => [] } as unknown as Services;
    const demo = withBots(plain);
    expect(demo.standIns).toBe(true);
    expect(await demo.board(today)).toEqual(botScores(today));
    // A climb of the player's own, or a seed that is no climb at all.
    expect(await demo.board('k7m2qx')).toEqual([]);
    expect(await demo.board('daily-2999-01-01')).toEqual([]);
    expect(await demo.board('not a seed')).toEqual([]);
  });
});

describe('counted runs saved from two tabs', () => {
  const run = (floor: number, at = '2026-12-08') => ({ floor, grades: [], at });

  it('keeps every climb either copy has', () => {
    expect(mergedFirsts({ a: run(20) }, { b: run(31) })).toEqual({ a: run(20), b: run(31) });
  });

  it('keeps the higher floor where both have the climb: a counted run only goes up', () => {
    // This tab played it on: its copy is the newer one.
    expect(mergedFirsts({ a: run(20) }, { a: run(42) }).a.floor).toBe(42);
    // The other tab played it on since this one last looked.
    expect(mergedFirsts({ a: run(42) }, { a: run(20) }).a.floor).toBe(42);
  });
});

describe("how a king is turned out", () => {
  it('reads a look as saved', () => {
    const look = { body: 'ebony', cape: 'sea', crown: 'paper', flourish: 'toss' };
    expect(readLook(look)).toEqual(look);
  });

  it('gives a look saved before there were bodies the plain one', () => {
    expect(readLook({ cape: 'moss', crown: 'pearls', flourish: 'bow' })).toEqual({ body: 'ivory', cape: 'moss', crown: 'pearls', flourish: 'bow' });
  });

  it('falls back to the plain king for anything it does not know', () => {
    expect(readLook(null)).toEqual(DEFAULT_LOOK);
    expect(readLook('rose')).toEqual(DEFAULT_LOOK);
    expect(readLook({ body: 'marble', cape: 7, crown: null, flourish: 'moonwalk' })).toEqual(DEFAULT_LOOK);
  });

  it('has the crown toss among the flourishes', () => {
    expect(FLOURISHES).toContain('toss');
  });
});
