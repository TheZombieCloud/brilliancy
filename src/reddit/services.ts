// The game's Services (game/services.ts) on Reddit: the same game, with its server behind it.
// The player's progress, everybody's scores, the counts of what players chose, and posting
// a climb all go through /api (server/). The bank of positions stays in the page.
import { context } from '@devvit/web/client';
import type { Profile, RunReport, Services } from '../game/services.ts';
import { localServices, mergedFirsts, PROFILE_KEY } from '../game/services.ts';
import { createSequence } from '../shared/run.ts';
import type { CrowdCounts } from '../shared/scoring.ts';
import type { BoardResponse, ClimbPostData, CrowdResponse, InitResponse, PublishResponse } from './api.ts';
import { call } from './call.ts';

/** How many positions of a climb have their counts fetched ahead (a long run is about 25). */
const AHEAD = 40;

/** Fire and forget: the game never waits on the server to keep playing. */
function send(path: string, body: unknown): void {
  call(path, body).catch(() => {});
}

/** The climb a post is for. */
export function postClimb(): ClimbPostData | null {
  let data: Partial<ClimbPostData> | undefined;
  try {
    data = context.postData as Partial<ClimbPostData> | undefined;
  } catch {
    return null; // (outside Reddit there is no post)
  }
  return typeof data?.seed === 'string' ? { seed: data.seed, by: typeof data.by === 'string' ? data.by : null } : null;
}

const OWNER_KEY = 'brilliancy.profile.owner';

/**
 * The copy of the progress on this device belongs to whoever played here last. If somebody
 * else is logged in now, it is not theirs and is dropped. (Progress made logged out is
 * kept by the first account to log in.)
 */
function keepFor(user: string): void {
  try {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner && owner !== user) localStorage.removeItem(PROFILE_KEY);
    localStorage.setItem(OWNER_KEY, user);
  } catch {
    // No storage here: nothing kept, nothing to drop.
  }
}

/**
 * Asks the server for the player before the game starts, since the game reads its profile
 * straight away. If the server cannot be reached, the device's copy is used.
 */
export async function redditServices(): Promise<Services> {
  const local = localServices(false);
  const init = await call<InitResponse>('init').catch(() => null);
  if (init?.user) keepFor(init.user);
  if (init?.profile) {
    // The server's copy is put on the device, joined with anything newer kept there.
    const mine = local.loadProfile();
    const saved = init.profile as Profile;
    const joined: Profile = {
      ...mine,
      ...saved,
      best: Math.max(mine.best, saved.best ?? 0),
      runs: Math.max(mine.runs, saved.runs ?? 0),
      brilliancies: Math.max(mine.brilliancies, saved.brilliancies ?? 0),
      firsts: mergedFirsts(saved.firsts ?? {}, mine.firsts),
    };
    local.saveProfile(joined);
  }
  const loggedIn = !!init?.user;
  const crowd = new Map<number, CrowdCounts>();
  const asked = new Set<string>();

  const services: Services = {
    positions: local.positions,
    loadProfile: local.loadProfile,
    saveProfile(profile: Profile): void {
      local.saveProfile(profile);
      if (loggedIn) send('profile', local.loadProfile());
    },
    crowd: (id) => crowd.get(id) ?? null,
    recordMove: (position, uci) => {
      if (loggedIn) send('move', { seed: current, position, uci });
    },
    recordRun: (report: RunReport) => {
      if (loggedIn) send('run', report);
    },
    entry: () => init?.climb ?? postClimb(),
    async board(seed: string) {
      current = seed;
      fetchCrowd(seed);
      return (await call<BoardResponse>(`board?seed=${encodeURIComponent(seed)}`)).scores;
    },
    async publish(seed: string) {
      if (!loggedIn) return null;
      return (await call<PublishResponse>('publish', { seed })).url;
    },
    posting: loggedIn ? 'post' : 'none',
    standIns: false,
    log: null,
  };

  // The counts for the positions a climb deals, fetched once per climb before they are needed.
  let current = '';
  function fetchCrowd(seed: string): void {
    if (asked.has(seed)) return;
    asked.add(seed);
    const sequence = createSequence(local.positions(), seed);
    const ids = Array.from({ length: AHEAD }, (_, i) => sequence.at(i).id);
    call<CrowdResponse>('crowd', { ids })
      .then(({ counts }) => {
        for (const [id, c] of Object.entries(counts)) crowd.set(Number(id), c);
      })
      .catch(() => asked.delete(seed));
  }

  return services;
}
