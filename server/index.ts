// The Reddit (Devvit) server: one Hono app. /api is what the game page asks; /internal is
// what Reddit calls (menu items, the install trigger, the midnight post). See devvit.json.
import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { BoardResponse, CardResponse, ClimbPostData, CommentResponse, CrowdResponse, FirstPosition, InitResponse, JoinResponse, PublishResponse, RunResponse } from '../src/reddit/api.ts';
import { routeFor } from '../src/shared/run.ts';
import { firstOf, firstPosition } from './first.ts';
import { climbOf, dailyPostNow, ensureDailyPost, postClimb, postUrl } from './posts.ts';
import { journeyRoutes, trackEnd, trackMove } from './journey.ts';
import { afterRun, commentResult, forgetSocial, hasJoined, join, streakOf } from './social.ts';
import { board, crowd, forget, loadProfile, mine, playersOn, recordMove, recordRun, saveProfile, today } from './store.ts';

const api = new Hono();
const internal = new Hono();

const user = async (): Promise<string | null> => (await reddit.getCurrentUsername()) ?? null;

/** A seed the game would accept, or null. */
const seedOf = (value: unknown): string | null => (typeof value === 'string' && routeFor(value.trim().toLowerCase()) ? value.trim().toLowerCase() : null);

const body = async (c: Context): Promise<Record<string, unknown>> => {
  const b: unknown = await c.req.json().catch(() => null);
  return typeof b === 'object' && b !== null ? (b as Record<string, unknown>) : {};
};

const bad = (c: Context) => c.json({ status: 'error' }, 400);

/** The climb the post this request came from is for. */
const currentClimb = async (): Promise<ClimbPostData | null> => {
  const data = context.postData as Partial<ClimbPostData> | undefined;
  if (typeof data?.seed === 'string') return { seed: data.seed, by: typeof data.by === 'string' ? data.by : null };
  return climbOf(context.postId);
};

api.get('/init', async (c) => {
  const name = await user();
  const [profile, climb, streak, joined] = await Promise.all([
    name ? loadProfile(name) : null,
    currentClimb(),
    name ? streakOf(name) : 0,
    name ? hasJoined(name) : false,
  ]);
  return c.json<InitResponse>({ user: name, profile, climb, streak, joined });
});

api.post('/profile', async (c) => {
  const name = await user();
  if (!name) return c.json({ status: 'error' }, 401);
  await saveProfile(name, await body(c));
  return c.json({ status: 'ok' });
});

api.get('/board', async (c) => {
  const seed = seedOf(c.req.query('seed'));
  if (!seed) return bad(c);
  return c.json<BoardResponse>({ scores: await board(seed, await user()) });
});

api.post('/crowd', async (c) => {
  const { ids } = await body(c);
  if (!Array.isArray(ids)) return bad(c);
  const wanted = ids.filter((id): id is number => Number.isInteger(id)).slice(0, 60);
  return c.json<CrowdResponse>({ counts: await crowd(wanted) });
});

api.post('/move', async (c) => {
  const name = await user();
  const b = await body(c);
  if (!name || !Number.isInteger(b.position) || typeof b.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(b.uci)) return bad(c);
  await recordMove(name, b.position as number, b.uci);
  if (Number.isInteger(b.n)) await trackMove(c, b.n as number, b.uci);
  return c.json({ status: 'ok' });
});

api.post('/run', async (c) => {
  const name = await user();
  const b = await body(c);
  const seed = seedOf(b.seed);
  const floor = b.floor;
  if (!name || !seed || typeof floor !== 'number' || !Number.isInteger(floor) || floor < 0 || floor > 100_000) return bad(c);
  const counted = b.counted === true;
  const kept = await recordRun(name, seed, floor, counted, b.look);
  await trackEnd(c, floor, counted);
  // (Only the run that counts moves the streak, the best floor and the flair.)
  const after = kept ? await afterRun(name, seed, floor) : { streak: await streakOf(name), best: null };
  return c.json<RunResponse>(after);
});

api.post('/comment', async (c) => {
  const name = await user();
  const { text } = await body(c);
  if (!name) return c.json({ status: 'error' }, 401);
  if (typeof text !== 'string' || !text.trim() || text.length > 1000 || !context.postId) return bad(c);
  try {
    return c.json<CommentResponse>({ url: await commentResult(context.postId, text.trim()) });
  } catch (error) {
    console.warn('comment failed', error);
    return bad(c);
  }
});

api.post('/join', async (c) => {
  const name = await user();
  if (!name) return c.json({ status: 'error' }, 401);
  try {
    return c.json<JoinResponse>({ joined: await join(name) });
  } catch (error) {
    console.warn('join failed', error);
    return bad(c);
  }
});

api.post('/publish', async (c) => {
  const name = await user();
  const seed = seedOf((await body(c)).seed);
  if (!name || !seed || seed.startsWith('daily-')) return bad(c);
  try {
    return c.json<PublishResponse>({ url: await postClimb(name, seed) });
  } catch (error) {
    console.warn('post failed', error);
    return bad(c);
  }
});

const cards = new Map<string, FirstPosition>();

/**
 * What the post in the feed shows of a climb's first position. Worked out once a day for
 * each climb, because what its moves are worth goes by the counts as they stood when the
 * day began, as in the game.
 */
async function cardFirst(seed: string): Promise<FirstPosition> {
  const key = `${seed}|${today()}`;
  let first = cards.get(key);
  if (!first) {
    const { id } = firstOf(seed);
    const counts = await crowd([id])
      .then((all) => all[id] ?? null)
      .catch(() => null);
    first = firstPosition(seed, counts);
    if (cards.size >= 200) cards.clear();
    cards.set(key, first);
  }
  return first;
}

api.get('/card', async (c) => {
  const climb = await currentClimb();
  const route = climb && routeFor(climb.seed, climb.by);
  if (!route) return bad(c);
  const [name, counts] = await Promise.all([user(), playersOn(route.seed)]);
  return c.json<CardResponse>({
    seed: route.seed,
    kind: route.kind,
    number: route.number,
    by: route.by,
    ...counts,
    mine: await mine(route.seed, name),
    first: await cardFirst(route.seed),
  });
});

// ───────────────────────────── called by Reddit ─────────────────────────────

internal.post('/menu/post-daily', async (c) => {
  try {
    const { id } = await dailyPostNow();
    return c.json<UiResponse>({ navigateTo: postUrl(id) });
  } catch (error) {
    console.error('post-daily failed', error);
    return c.json<UiResponse>({ showToast: "Couldn't post it" }, 400);
  }
});

internal.post('/menu/delete-my-data', async (c) => {
  const name = await user();
  if (!name) return c.json<UiResponse>({ showToast: 'Log in first' }, 400);
  await forget(name);
  await forgetSocial(name);
  return c.json<UiResponse>({ showToast: { text: 'Your scores and progress here are deleted.', appearance: 'success' } });
});

internal.post('/triggers/on-app-install', async (c) => {
  try {
    const id = await ensureDailyPost();
    return c.json<TriggerResponse>({ status: 'success', message: id ? `Posted ${id}` : 'Already up' });
  } catch (error) {
    console.error('install post failed', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to post' }, 400);
  }
});

// Midnight UTC, and every 15 minutes after in case that one failed.
internal.post('/scheduler/daily-post', async (c) => {
  try {
    const id = await ensureDailyPost();
    if (id) console.log(`daily post ${id}`);
    return c.json({ status: 'ok' });
  } catch (error) {
    console.error('daily post failed', error);
    return c.json({ status: 'error' }, 500);
  }
});

const app = new Hono();
api.route('/telemetry', journeyRoutes);
app.route('/api', api);
app.route('/internal', internal);

serve({ fetch: app.fetch, createServer, port: getServerPort() });
