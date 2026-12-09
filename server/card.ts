// What the post in the feed shows of a climb's first position. Worked out once a day for
// each climb, because what its moves are worth goes by the counts as they stood when the
// day began, as in the game. Kept in this server's memory and in Redis, so a server that
// has just started does not have to work it out again.
//
//   card:{seed}:{day}   string   the FirstPosition as JSON (kept 2 days)
import { redis } from '@devvit/web/server';
import type { FirstPosition } from '../src/reddit/api.ts';
import { firstOf, firstPosition } from './first.ts';
import { crowd, today } from './store.ts';

const cards = new Map<string, FirstPosition>();

export async function cardFirst(seed: string): Promise<FirstPosition> {
  const key = `card:${seed}:${today()}`;
  let first = cards.get(key);
  if (first) return first;
  const kept = await redis.get(key).catch(() => undefined);
  if (kept) {
    try {
      first = JSON.parse(kept) as FirstPosition;
    } catch {
      first = undefined;
    }
  }
  if (!first) {
    const { id } = firstOf(seed);
    const counts = await crowd([id])
      .then((all) => all[id] ?? null)
      .catch(() => null);
    first = firstPosition(seed, counts);
    await redis.set(key, JSON.stringify(first)).catch(() => undefined);
    await redis.expire(key, 2 * 86400).catch(() => undefined);
  }
  if (cards.size >= 200) cards.clear();
  cards.set(key, first);
  return first;
}
