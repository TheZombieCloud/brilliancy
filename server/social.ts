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
import { context, reddit, redis } from '@devvit/web/server';
import { playerFlair } from '../src/shared/flair.ts';
import { dailySeed } from '../src/shared/run.ts';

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
export async function afterRun(user: string, seed: string, floor: number): Promise<{ streak: number; best: number }> {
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
  await setFlair(user, best, streak);
  return { streak, best };
}

/** The player's flair in the community: the piece their best floor has earned them, and their streak. */
async function setFlair(user: string, best: number, streak: number): Promise<void> {
  const subredditName = context.subredditName;
  const flair = playerFlair(best, streak);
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
  await redis.del(`streak:${user}`, `best:${user}`);
  await redis.hDel('flair:ours', [user]);
  await redis.hDel('joined', [user]);
}

export const hasJoined = async (user: string): Promise<boolean> => (await redis.hGet('joined', user)) === '1';

/** Joins the community as the player. False if Reddit has not let the app do that. */
export async function join(user: string): Promise<boolean> {
  try {
    await reddit.subscribeToCurrentSubreddit();
  } catch (error) {
    if (String(error).includes('permission')) return false;
    throw error;
  }
  await redis.hSet('joined', { [user]: '1' });
  return true;
}

/** The player's result as a comment on the post, from their own account. Resolves with the comment's address. */
export async function commentResult(postId: string, text: string): Promise<string | null> {
  const comment = await reddit.submitComment({ id: postId as `t3_${string}`, text, runAs: 'USER' });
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
