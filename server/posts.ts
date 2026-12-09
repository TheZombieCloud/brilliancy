// The posts a climb is played from: the daily one, posted by the app at midnight UTC, and
// a player's own, posted from their account when they press "Post it".
//
//   post:{postId}   string   the climb a post is for ({ seed, by } as JSON)
//   posted:{day}    string   id of the daily post made for that day ("pending:…" while one
//                            is being made, so two checks at once cannot both post)
//   made:{user}:{day}  string  how many climbs the player has posted that day
import { context, reddit, redis } from '@devvit/web/server';
import type { ClimbPostData } from '../src/reddit/api.ts';
import { dailySeed } from '../src/shared/run.ts';
import { cardFirst } from './card.ts';
import { crownYesterday, flairDaily } from './social.ts';
import { mine, playersOn, today } from './store.ts';

/** Climbs one player may post in a day. */
export const MADE_PER_DAY = 5;

const fallback = { text: 'Brilliancy is a daily chess game where every good move builds your rook taller while a storm of pawns climbs up after your king.' };

const isPostId = (id: string | undefined | null): id is `t3_${string}` => !!id && id.startsWith('t3_');

export const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace('t3_', '')}`;

/** The climb a post is for, as it was written down when the post was made. */
export async function climbOf(postId: string | undefined): Promise<ClimbPostData | null> {
  if (!postId) return null;
  const raw = await redis.get(`post:${postId}`);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ClimbPostData>;
    return typeof data.seed === 'string' ? { seed: data.seed, by: typeof data.by === 'string' ? data.by : null } : null;
  } catch {
    return null;
  }
}

/** Yesterday's best floor, for the title of today's post. Empty if nobody played. */
async function yesterdaysTop(): Promise<string> {
  const { seed } = dailySeed(new Date(Date.now() - 86400000));
  const { players, top } = await playersOn(seed);
  return players > 0 ? ` · yesterday's best was floor ${top}` : '';
}

async function makeDailyPost(key: string): Promise<string> {
  const { seed, number } = dailySeed();
  // (The post carries its first position, so the card in the feed can draw it at once.)
  const data: ClimbPostData = { seed, by: null, first: JSON.stringify(await cardFirst(seed)) };
  const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const dare = await yesterdaysTop().catch(() => '');
  const post = await reddit.submitCustomPost({
    title: `Brilliancy No. ${number} · ${date}: how high can you climb before the pawns catch your king?${dare}`,
    textFallback: fallback,
    postData: data,
  });
  await redis.set(`post:${post.id}`, JSON.stringify(data));
  await redis.set(key, post.id);
  await flairDaily(post.id);
  await crownYesterday(post.id).catch((error: unknown) => console.warn('podium failed', error));
  return post.id;
}

/**
 * Today's climb as a post, unless it is up already. The scheduler calls this at midnight
 * UTC and every 15 minutes after, so a missed or failed post is caught up the same day.
 * Returns the post's id if one was made.
 */
export async function ensureDailyPost(): Promise<string | null> {
  const key = `posted:${today()}`;
  const claim = `pending:${Date.now()}:${Math.random()}`;
  await redis.set(key, claim, { nx: true });
  if ((await redis.get(key)) !== claim) return null;
  try {
    return await makeDailyPost(key);
  } catch (error) {
    await redis.del(key); // the next check tries again
    throw error;
  }
}

/**
 * For the moderators' menu: today's post, made now if there is none (also when an earlier
 * try was left half done).
 */
export async function dailyPostNow(): Promise<{ id: string; made: boolean }> {
  const key = `posted:${today()}`;
  const existing = await redis.get(key);
  if (isPostId(existing)) return { id: existing, made: false };
  return { id: await makeDailyPost(key), made: true };
}

/** A player's climb, posted as them. */
export async function postClimb(user: string, seed: string): Promise<string> {
  const count = `made:${user}:${today()}`;
  const made = await redis.incrBy(count, 1);
  await redis.expire(count, 2 * 86400);
  if (made > MADE_PER_DAY) throw new Error('too many');
  const data: ClimbPostData = { seed, by: user, first: JSON.stringify(await cardFirst(seed)) };
  const floor = await mine(seed, user).catch(() => null);
  const title = floor !== null ? `Brilliancy climb by u/${user}: floor ${floor} to beat` : `Brilliancy climb by u/${user}`;
  const post = await reddit.submitCustomPost({
    title,
    textFallback: fallback,
    postData: data,
    runAs: 'USER',
    userGeneratedContent: { text: title },
  });
  await redis.set(`post:${post.id}`, JSON.stringify(data));
  return postUrl(post.id);
}
