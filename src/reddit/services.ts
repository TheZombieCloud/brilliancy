// The game's Services (game/services.ts) on Reddit: the same game, with its server behind it.
// The player's progress, everybody's scores, the counts of what players chose, and posting
// a climb all go through /api (server/). The bank of positions stays in the page.
import { telemetry } from '@devvit/analytics/client/reddit';
import { context, navigateTo, showShareSheet } from '@devvit/web/client';
import type { Profile, RunReport, Services } from '../game/services.ts';
import { localServices, mergedFirsts, PROFILE_KEY } from '../game/services.ts';
import { createSequence } from '../shared/run.ts';
import type { CrowdCounts } from '../shared/scoring.ts';
import { setMyAvatar } from '../ui/avatar.ts';
import type { BoardResponse, ClimbPostData, CommentResponse, CrowdResponse, InitResponse, JoinResponse, PublishResponse, RunResponse } from './api.ts';
import { call, journey } from './call.ts';

// (The feed card loads call.ts but not this file, so it never loads the analytics.)
journey.id = () => telemetry.getActiveJourneyId() ?? undefined;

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
  setMyAvatar(init?.avatar ?? null);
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
  /** Moves made in the run under way, and what the server said about the last run reported. */
  let moves = 0;
  let lastRun: Promise<RunResponse | null> = Promise.resolve(null);
  const quietly = (p: Promise<unknown>) => void p.catch(() => undefined);

  const services: Services = {
    positions: local.positions,
    loadProfile: local.loadProfile,
    saveProfile(profile: Profile): void {
      local.saveProfile(profile);
      if (loggedIn) send('profile', local.loadProfile());
    },
    crowd: (id) => crowd.get(id) ?? null,
    recordMove: (position, uci) => {
      moves++;
      if (loggedIn) send('move', { seed: current, position, uci, n: moves });
    },
    recordRun: (report: RunReport) => {
      lastRun = loggedIn ? call<RunResponse>('run', report).catch(() => null) : Promise.resolve(null);
      // (The server ends the run's journey: the next run starts a new one.)
      lastRun.finally(() => telemetry.clearJourneyId());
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
    social: {
      streak: init?.streak ?? 0,
      community: (() => {
        try {
          return context.subredditName ?? 'Brilliancy';
        } catch {
          return 'Brilliancy';
        }
      })(),
      joined: init?.joined ?? false,
      async share(text: string) {
        try {
          await showShareSheet({ title: 'Brilliancy', text });
          return true;
        } catch {
          return false;
        }
      },
      async comment(text: string) {
        if (!loggedIn) return false;
        return call<CommentResponse>('comment', { text })
          .then(() => true)
          .catch(() => false);
      },
      async join() {
        if (!loggedIn) return false;
        const { joined } = await call<JoinResponse>('join', {}).catch(() => ({ joined: false }));
        if (joined) return true;
        // Reddit would not let the app do it: the community's own page, where its Join button is.
        try {
          navigateTo(`https://www.reddit.com/r/${context.subredditName ?? 'Brilliancy'}`);
          return true;
        } catch {
          return false;
        }
      },
      runStarted() {
        moves = 0;
        quietly(telemetry.startJourney());
      },
      lastRun: () => lastRun.then((r) => (r ? { streak: r.streak } : null)),
      interact(action: string, details?: string) {
        quietly(telemetry.interaction(details ? { action, actionDetails: details } : { action }));
      },
    },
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
