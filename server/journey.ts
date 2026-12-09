// Devvit Journeys: one journey for each run.
//
//   App.Ready           page, when the game can be played
//   Journey.Start       page, when a run starts
//   Journey.Progress    here, for each move the player makes
//   Journey.Interaction page, for practice, new climb, share, comment, join, scores, review, post
//   Journey.End         here, when the run is recorded (score = the floor reached)
//
// The page sends its journey's id in the x-devvit-journey-id header. Nothing here may get in
// the way of playing, so every call swallows its own errors.
import { telemetry } from '@devvit/analytics/server/reddit';
import { Hono } from 'hono';
import type { Context } from 'hono';

/** About how many moves a long run has, for how far along a journey is. */
const LONG_RUN = 25;

const quietly = async (what: string, fn: () => Promise<unknown>): Promise<void> => {
  try {
    await fn();
  } catch (error) {
    console.warn(`telemetry ${what} failed`, error);
  }
};

const journeyOf = (c: Context): string => c.req.header('x-devvit-journey-id') ?? '';

export function trackMove(c: Context, moves: number, uci: string): Promise<void> {
  const journeyId = journeyOf(c);
  if (!journeyId) return Promise.resolve();
  return quietly('progress', () =>
    telemetry.journeyProgress({ journeyId, progress: Math.min(0.95, moves / LONG_RUN), action: 'move', actionDetails: `move_${moves} ${uci}` }),
  );
}

export function trackEnd(c: Context, floor: number, counted: boolean): Promise<void> {
  const journeyId = journeyOf(c);
  if (!journeyId) return Promise.resolve();
  return quietly('end', () => telemetry.endJourney({ journeyId, complete: true, game: { win: counted, score: floor } }));
}

const unrecorded = { receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Not recorded' } };
const text = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 64) : '');

/** What @devvit/analytics/client/reddit calls (its own router is Express, this server is Hono). Mounted at /api/telemetry. */
export const journeyRoutes = new Hono();

journeyRoutes.post('/journey/start', async (c) => {
  try {
    return c.json(await telemetry.startJourney());
  } catch (error) {
    console.warn('telemetry start failed', error);
    return c.json({ journeyId: '', ...unrecorded });
  }
});

journeyRoutes.post('/journey/app-ready', async (c) => {
  try {
    return c.json(await telemetry.appReady());
  } catch (error) {
    console.warn('telemetry app-ready failed', error);
    return c.json(unrecorded);
  }
});

journeyRoutes.post('/journey/interaction', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const field = (k: string) => (typeof body === 'object' && body !== null && k in body ? text(Reflect.get(body, k)) : '');
  const action = field('action');
  if (!action) return c.json({ error: 'action is required.', ...unrecorded }, 400);
  try {
    return c.json(await telemetry.journeyInteraction({ journeyId: field('journeyId'), action, actionDetails: field('actionDetails') }));
  } catch (error) {
    console.warn('telemetry interaction failed', error);
    return c.json(unrecorded);
  }
});
