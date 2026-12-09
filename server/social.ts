// What ties the game back into the community: the daily streak, the player's flair, their
// result as a comment, joining the community, and the "Daily" flair on the daily post.
//
//   streak:{user}   hash    day -> the last day (UTC) they played the daily climb's counted
//                           run, n -> how many days in a row that makes
//   best:{user}     string  their best counted floor on any climb
//   flair:ours      hash    user -> the flair text the game last set for them. A flair is
//                           only ever written over one the game set (or none), so a flair a
//                           player picked, or a moderator gave them, is never replaced.
//   joined          hash    user -> "1" once they joined from the game
//   flair:daily     string  id of the community's "Daily" post flair
//   podium:{user}   string  their place in the top three of yesterday's daily climb
//                           ({ rank, number } as JSON), worn in their flair for a day
//   podium:last     string  who those three are (JSON list), so the tag comes off again
//   crowned:{day}   string  set once that day's top three of the day before were named
//   thread:{postId} string  id of the app's pinned comment on a post: results go under it
//   wins:{user}     string  daily climbs they finished first on
//   gems:{user}     string  brilliant moves on their counted runs
import { context, reddit, redis } from '@devvit/web/server';
import { playerFlair } from '../src/shared/flair.ts';
import type { FlairStats, Podium } from '../src/shared/flair.ts';
import { dailySeed } from '../src/shared/run.ts';
import { board, today as todayKey } from './store.ts';

const DAY = 86400000;

/** The days in a row the player has played the daily climb, as of today: 0 if the run is broken. */
export async function streakOf(user: string): Promise<number> {
  const [day, n] = await Promise.all([redis.hGet(`streak:${user}`, 'day'), redis.hGet(`streak:${user}`, 'n')]);
  const today = dailySeed().date;
  const yesterday = dailySeed(new Date(Date.now() - DAY)).date;
  return day === today || day === yesterday ? Number(n ?? 0) : 0;
}

/**
 * A counted run was recorded. On today's daily climb it keeps the streak going, and any
 * counted run can raise the best floor. Returns the streak and the best as they stand now.
 */
export async function afterRun(user: string, seed: string, floor: number, gems = 0): Promise<{ streak: number; best: number }> {
  if (gems > 0) await redis.incrBy(`gems:${user}`, gems);
  const today = dailySeed();
  if (seed === today.seed) {
    const before = await redis.hGet(`streak:${user}`, 'day');
    if (before !== today.date) {
      const yesterday = dailySeed(new Date(Date.now() - DAY)).date;
      const n = before === yesterday ? Number((await redis.hGet(`streak:${user}`, 'n')) ?? 0) + 1 : 1;
      await redis.hSet(`streak:${user}`, { day: today.date, n: String(n) });
    }
  }
  const best = Math.max(floor, Number((await redis.get(`best:${user}`)) ?? 0));
  await redis.set(`best:${user}`, String(best));
  const streak = await streakOf(user);
  await setFlair(user, await statsOf(user));
  return { streak, best };
}

async function podiumOf(user: string): Promise<Podium | null> {
  const raw = await redis.get(`podium:${user}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Podium;
  } catch {
    return null;
  }
}

/** What the player's flair is made from. */
async function statsOf(user: string): Promise<FlairStats> {
  const [best, streak, podium, wins, gems] = await Promise.all([
    redis.get(`best:${user}`),
    streakOf(user),
    podiumOf(user),
    redis.get(`wins:${user}`),
    redis.get(`gems:${user}`),
  ]);
  return { best: Number(best ?? 0), streak, podium, wins: Number(wins ?? 0), gems: Number(gems ?? 0) };
}

/** Sets the player's flair again from what is kept for them. */
export async function refreshFlair(user: string): Promise<void> {
  await setFlair(user, await statsOf(user));
}

/**
 * When the day's post goes up: yesterday's top three get their place in their flair (and
 * the three before them lose theirs), and the post gets a comment from the app with
 * their names, stickied, so they are the first thing anyone reading the post sees.
 */
export async function crownYesterday(postId: string): Promise<void> {
  // (Once a day, whoever asks: the scheduler's post, or the moderators' catch-up.)
  const once = `crowned:${dailySeed().date}`;
  const claim = `${Date.now()}:${Math.random()}`;
  await redis.set(once, claim, { nx: true });
  if ((await redis.get(once)) !== claim) return;
  await redis.expire(once, 3 * 86400);
  const { seed, number } = dailySeed(new Date(Date.now() - DAY));
  const top = (await board(seed, null)).slice(0, 3);
  let before: string[] = [];
  try {
    before = JSON.parse((await redis.get('podium:last')) ?? '[]') as string[];
  } catch {
    before = [];
  }
  if (before.length) await redis.del(...before.map((u) => `podium:${u}`));
  if (top[0]) await redis.incrBy(`wins:${top[0].name}`, 1);
  for (const [i, s] of top.entries()) {
    const key = `podium:${s.name}`;
    await redis.set(key, JSON.stringify({ rank: i + 1, number }));
    await redis.expire(key, 2 * 86400);
  }
  await redis.set('podium:last', JSON.stringify(top.map((s) => s.name)));
  for (const user of new Set([...before, ...top.map((s) => s.name)])) await refreshFlair(user);
  if (!top.length) return;
  // (Names without "u/": a mention would send each of them a notification every day.)
  const lines = top.map((s, i) => `${i + 1}. ${s.name}, floor ${s.floor}`);
  await resultsThread(postId, [`Top of No. ${number} yesterday:`, '', ...lines, '', THREAD].join('\n'));
}

/** What the pinned comment says, under anything else it has to say. */
const THREAD = 'Results from the game go under this comment.';

type CommentId = `t1_${string}`;

/**
 * The app's pinned comment on a post, that players' results go under as replies (Reddit
 * asks games to put plain score comments under a pinned comment, not loose on the post).
 * Made the first time it is needed. With `text`, it says that.
 */
async function resultsThread(postId: string, text?: string): Promise<CommentId> {
  const key = `thread:${postId}`;
  let id = await redis.get(key);
  if (id?.startsWith('t1_')) {
    if (text) {
      await reddit
        .getCommentById(id as CommentId)
        .then((comment) => comment.edit({ text }))
        .catch((error: unknown) => console.warn('thread edit failed', error));
    }
    return id as CommentId;
  }
  // (Two players at once: only one makes it, and the other waits for it.)
  const claim = `pending:${Date.now()}:${Math.random()}`;
  await redis.set(key, claim, { nx: true });
  if ((await redis.get(key)) !== claim) {
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      id = await redis.get(key);
      if (id?.startsWith('t1_')) return id as CommentId;
    }
    throw new Error('no results thread');
  }
  try {
    const comment = await reddit.submitComment({ id: postId as `t3_${string}`, text: text ?? THREAD });
    await comment.distinguish(true).catch((error: unknown) => console.warn('sticky failed', error));
    await redis.set(key, comment.id);
    return comment.id;
  } catch (error) {
    await redis.del(key);
    throw error;
  }
}

/** A post was deleted: what was kept about it goes too. */
export async function forgetPost(postId: string): Promise<void> {
  await redis.del(`post:${postId}`, `thread:${postId}`);
  // If it was today's daily post, the check every 15 minutes must not put it straight back
  // up (a moderator took it down). The moderators' menu can still post it again.
  const today = `posted:${todayKey()}`;
  if ((await redis.get(today)) === postId) await redis.set(today, 'deleted');
}

/** A comment was deleted: if it was the pinned one, the next result makes a new one. */
export async function forgetComment(postId: string, commentId: string): Promise<void> {
  if ((await redis.get(`thread:${postId}`)) === commentId) await redis.del(`thread:${postId}`);
}

/** The player's flair in the community: the piece their best floor has earned them, and their streak. */
async function setFlair(user: string, stats: FlairStats): Promise<void> {
  const subredditName = context.subredditName;
  const flair = playerFlair(stats);
  if (!subredditName || !flair) return;
  try {
    const [ours, sub] = await Promise.all([redis.hGet('flair:ours', user), reddit.getCurrentSubreddit()]);
    const current = (await sub.getUserFlair({ usernames: [user] })).users[0]?.flairText ?? '';
    if (current && current !== ours) return; // their own flair: left alone
    if (current === flair.text) return;
    await reddit.setUserFlair({ subredditName, username: user, ...flair });
    await redis.hSet('flair:ours', { [user]: flair.text });
  } catch (error) {
    console.warn('flair failed', error);
  }
}

/** For delete-my-data: the streak and best go, and the flair too if it is still the game's. */
export async function forgetSocial(user: string): Promise<void> {
  const subredditName = context.subredditName;
  const ours = await redis.hGet('flair:ours', user);
  if (ours && subredditName) {
    try {
      const sub = await reddit.getCurrentSubreddit();
      const current = (await sub.getUserFlair({ usernames: [user] })).users[0]?.flairText ?? '';
      if (current === ours) await reddit.removeUserFlair(subredditName, user);
    } catch (error) {
      console.warn('flair removal failed', error);
    }
  }
  await redis.del(`streak:${user}`, `best:${user}`, `podium:${user}`, `wins:${user}`, `gems:${user}`);
  await redis.hDel('flair:ours', [user]);
  await redis.hDel('joined', [user]);
}

export const hasJoined = async (user: string): Promise<boolean> => (await redis.hGet('joined', user)) === '1';

/** Joins the community as the player. False if Reddit has not let the app do that. */
export async function join(user: string): Promise<boolean> {
  try {
    await reddit.subscribeToCurrentSubreddit();
  } catch (error) {
    console.warn('join refused', error);
    return false;
  }
  await redis.hSet('joined', { [user]: '1' });
  return true;
}

/** The player's result as a reply to the post's pinned comment, from their own account. Resolves with the comment's address. */
export async function commentResult(postId: string, text: string): Promise<string | null> {
  const comment = await reddit.submitComment({ id: await resultsThread(postId), text, runAs: 'USER' });
  return comment?.permalink ? `https://www.reddit.com${comment.permalink}` : null;
}

/** Gives a daily post the community's "Daily" post flair, making that flair the first time. */
export async function flairDaily(postId: string): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName) return;
  try {
    let id = await redis.get('flair:daily');
    if (!id) {
      const templates = await reddit.getPostFlairTemplates(subredditName);
      const template =
        templates.find((t) => t.text === 'Daily') ??
        (await reddit.createPostFlairTemplate({ subredditName, text: 'Daily', backgroundColor: '#ffc94a', textColor: 'dark' }));
      id = template.id;
      await redis.set('flair:daily', id);
    }
    try {
      await reddit.setPostFlair({ subredditName, postId: postId as `t3_${string}`, flairTemplateId: id });
    } catch (error) {
      await redis.del('flair:daily'); // the flair may have been deleted: it is looked up again next time
      throw error;
    }
  } catch (error) {
    console.warn('daily flair failed', error);
  }
}
