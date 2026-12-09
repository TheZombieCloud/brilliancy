// What the server keeps, all in the community's Redis.
//
//   profile:{user}          string  the player's Profile (game/services.ts) as JSON
//   board:{seed}            zset    member = user, score = floor of their counted (first) run
//   looks:{seed}            hash    user -> their king's look with that score (JSON)
//   avatars:{seed}          hash    user -> their Reddit avatar's picture, as it was when they
//                                   played it (only for players who have one)
//   avatar:{user}           string  their avatar's picture, "" for none (kept a day)
//   answered:{user}         hash    position id -> "1": only a player's first answer to a
//                                   position goes into the counts
//   crowd:{position}        hash    uci -> how many chose it, "*" -> how many answered
//   today:{day}:{position}  hash    the same, for today only (kept 2 days). What players are
//                                   given is crowd minus today: everybody gets the same counts
//                                   all day (see Services.crowd)
//   (the posts' own keys are listed in posts.ts)
//   players                 hash    user -> "1": everybody who has a profile (for delete-my-data)
import { reddit, redis } from '@devvit/web/server';
import type { CrowdCounts } from '../src/shared/scoring.ts';
import { readLook } from '../src/shared/look.ts';
import type { Score } from '../src/shared/standing.ts';

export const today = (): string => new Date().toISOString().slice(0, 10);

export async function loadProfile(user: string): Promise<unknown> {
  const raw = await redis.get(`profile:${user}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveProfile(user: string, profile: unknown): Promise<void> {
  const raw = JSON.stringify(profile);
  if (raw.length > 60_000) return; // far beyond what the game writes (it keeps 120 climbs)
  await redis.set(`profile:${user}`, raw);
  await redis.hSet('players', { [user]: '1' });
}

/** The player's Reddit avatar's picture, or null if they have none. Asked of Reddit at most once a day. */
export async function avatarOf(user: string): Promise<string | null> {
  const key = `avatar:${user}`;
  const kept = await redis.get(key);
  if (kept !== undefined && kept !== null) return kept || null;
  const url = (await reddit.getSnoovatarUrl(user).catch(() => undefined)) ?? '';
  await redis.set(key, url);
  await redis.expire(key, 86400);
  return url || null;
}

/** A run ended. Only the player's first counted run on a seed goes on its board. */
export async function recordRun(user: string, seed: string, floor: number, counted: boolean, look: unknown): Promise<boolean> {
  if (!counted) return false;
  const key = `board:${seed}`;
  if ((await redis.zScore(key, user)) !== undefined) return false;
  await redis.zAdd(key, { member: user, score: floor });
  await redis.hSet(`looks:${seed}`, { [user]: JSON.stringify(readLook(look)) });
  const avatar = await avatarOf(user).catch(() => null);
  if (avatar) await redis.hSet(`avatars:${seed}`, { [user]: avatar });
  return true;
}

export async function board(seed: string, except: string | null): Promise<Score[]> {
  const [rows, looks, avatars] = await Promise.all([
    redis.zRange(`board:${seed}`, 0, 999, { by: 'rank', reverse: true }),
    redis.hGetAll(`looks:${seed}`),
    redis.hGetAll(`avatars:${seed}`),
  ]);
  const scores: Score[] = [];
  for (const { member, score } of rows) {
    if (member === except) continue;
    let look;
    try {
      look = looks[member] ? readLook(JSON.parse(looks[member])) : undefined;
    } catch {
      look = undefined;
    }
    scores.push({ name: member, floor: score, look, avatar: avatars[member] || undefined });
  }
  return scores;
}

/** The best few counted floors on a climb, best first. */
export async function topOf(seed: string, n: number): Promise<{ name: string; floor: number; avatar?: string }[]> {
  const rows = await redis.zRange(`board:${seed}`, 0, n - 1, { by: 'rank', reverse: true });
  const pictures = rows.length ? await redis.hMGet(`avatars:${seed}`, rows.map((r) => r.member)) : [];
  return rows.map(({ member, score }, i) => ({ name: member, floor: score, avatar: pictures[i] || undefined }));
}

export async function mine(seed: string, user: string | null): Promise<number | null> {
  if (!user) return null;
  return (await redis.zScore(`board:${seed}`, user)) ?? null;
}

export async function playersOn(seed: string): Promise<{ players: number; top: number }> {
  const players = await redis.zCard(`board:${seed}`);
  const top = players ? (await redis.zRange(`board:${seed}`, 0, 0, { by: 'rank', reverse: true }))[0]?.score ?? 0 : 0;
  return { players, top };
}

/** A player answered a position: counted once per player, today and in all. */
export async function recordMove(user: string, position: number, uci: string): Promise<void> {
  const seen = await redis.hGet(`answered:${user}`, String(position));
  if (seen) return;
  await redis.hSet(`answered:${user}`, { [String(position)]: '1' });
  const day = `today:${today()}:${position}`;
  await Promise.all([
    redis.hIncrBy(`crowd:${position}`, uci, 1),
    redis.hIncrBy(`crowd:${position}`, '*', 1),
    redis.hIncrBy(day, uci, 1),
    redis.hIncrBy(day, '*', 1),
  ]);
  await redis.expire(day, 2 * 86400);
}

/** The counts as they stood at the start of today (UTC). */
export async function crowd(ids: number[]): Promise<Record<string, CrowdCounts>> {
  const out: Record<string, CrowdCounts> = {};
  const day = today();
  await Promise.all(
    ids.map(async (id) => {
      const [all, now] = await Promise.all([redis.hGetAll(`crowd:${id}`), redis.hGetAll(`today:${day}:${id}`)]);
      const total = Number(all['*'] ?? 0) - Number(now['*'] ?? 0);
      if (total <= 0) return;
      const chosen: Record<string, number> = {};
      for (const [uci, n] of Object.entries(all)) {
        if (uci === '*') continue;
        const left = Number(n) - Number(now[uci] ?? 0);
        if (left > 0) chosen[uci] = left;
      }
      out[id] = { total, chosen };
    }),
  );
  return out;
}

/**
 * Delete my data: the player's profile, their scores and looks on every climb they have a
 * profile record of, and which positions they answered. Their answers stay in the counts,
 * which hold no names.
 */
export async function forget(user: string): Promise<void> {
  const profile = (await loadProfile(user)) as { firsts?: Record<string, unknown> } | null;
  for (const seed of Object.keys(profile?.firsts ?? {})) {
    await redis.zRem(`board:${seed}`, [user]);
    await redis.hDel(`looks:${seed}`, [user]);
    await redis.hDel(`avatars:${seed}`, [user]);
  }
  await redis.del(`profile:${user}`, `answered:${user}`, `avatar:${user}`);
  await redis.hDel('players', [user]);
}
