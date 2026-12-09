// "Brilliancy: catch up", in the moderators' menu: what a new version would otherwise only
// do as things happen, done now for what is already there.
//
//   - posts made before their first position was put in them get it, so their card in the
//     feed draws the board at once
//   - scores already on a board get their player's Reddit avatar
//   - yesterday's top three get their place (see crownYesterday), if today's post has not
//     given it to them yet
//   - every player's flair is set again, so titles show up without waiting for a new run
import { context, reddit, redis } from '@devvit/web/server';
import { cardFirst } from './card.ts';
import { climbOf } from './posts.ts';
import { crownYesterday, refreshFlair } from './social.ts';
import { avatarOf, today } from './store.ts';

/** The most of each kind of thing it goes through in one go, to stay inside a request's time. */
const POSTS = 100;
const PLAYERS = 300;

export async function catchUp(): Promise<string> {
  const subredditName = context.subredditName;
  if (!subredditName) return 'No community';
  let posts = 0;
  let avatars = 0;
  const seeds = new Set<string>();
  for (const post of await reddit.getNewPosts({ subredditName, limit: POSTS, pageSize: POSTS }).all()) {
    const climb = await climbOf(post.id);
    if (!climb) continue;
    seeds.add(climb.seed);
    try {
      await post.mergePostData({ first: JSON.stringify(await cardFirst(climb.seed)) });
      posts++;
    } catch (error) {
      console.warn('post data failed', post.id, error);
    }
  }
  for (const seed of seeds) {
    const [rows, have] = await Promise.all([redis.zRange(`board:${seed}`, 0, PLAYERS - 1, { by: 'rank', reverse: true }), redis.hGetAll(`avatars:${seed}`)]);
    for (const { member } of rows) {
      if (have[member]) continue;
      const url = await avatarOf(member).catch(() => null);
      if (!url) continue;
      await redis.hSet(`avatars:${seed}`, { [member]: url });
      avatars++;
    }
  }
  const daily = await redis.get(`posted:${today()}`);
  if (daily?.startsWith('t3_')) await crownYesterday(daily).catch((error: unknown) => console.warn('podium failed', error));
  const players = (await redis.hKeys('players')).slice(0, PLAYERS);
  for (const user of players) await refreshFlair(user);
  return `Updated ${posts} posts, ${avatars} avatars, ${players.length} flairs`;
}
