// Everything the game needs from outside itself: the position bank, the player's saved
// progress, what other players chose, and how they did. This file is the seam for a
// hosted build.
//
// The local version below keeps everything on the device. A Reddit (Devvit) build
// replaces `localServices()` with one that asks its server instead — the rest of the game
// does not change. On a server, `crowd()` is what turns the rarity estimate into real
// rarity: it returns how many players chose each move, and the shared scoring rules blend
// that into the estimate (see withCrowd in src/shared/scoring.ts). `board()` is what puts
// a player among the others, and `publish()` is what makes a climb a post.
import bankJson from '../data/positions.json';
import type { GradeId } from '../shared/config.ts';
import { DEFAULT_LOOK, readLook } from '../shared/look.ts';
import type { Look } from '../shared/look.ts';
import type { PackedBank, Position } from '../shared/positions.ts';
import { unpackBank } from '../shared/positions.ts';
import type { CrowdCounts } from '../shared/scoring.ts';
import type { Score } from '../shared/standing.ts';
import type { RunKeeper } from './runlog.ts';

/** The run that counts on a climb: the player's first. */
export interface FirstRun {
  /** The highest floor it reached. */
  floor: number;
  grades: GradeId[];
  /** The day it was played (UTC), e.g. "2026-12-07". */
  at: string;
}

export interface Profile {
  /** Highest floor ever reached. */
  best: number;
  runs: number;
  brilliancies: number;
  muted: boolean;
  /** How the player has turned their king out. */
  look: Look;
  /**
   * The counted run on every climb the player has tried, by the climb's seed. It is
   * written when the run starts and again after every move, so walking away half-way
   * does not buy a second go.
   */
  firsts: Record<string, FirstRun>;
}

export interface RunReport {
  seed: string;
  floor: number;
  grades: GradeId[];
  /** False for a practice run: the player already has a counted score on this climb. */
  counted: boolean;
  /** The player's king, to go on the board with a counted score. */
  look: Look;
}

export interface Services {
  /** Every position, with every legal move already judged. */
  positions(): Position[];
  /** The player's saved progress as it stands now. Asked for again before every run. */
  loadProfile(): Profile;
  saveProfile(profile: Profile): void;
  /**
   * Real answers so far for a position, or null when there are none to go on.
   *
   * To keep a climb fair, a server must give every player the same counts for as long as
   * the climb is being played (for instance: everything up to the end of yesterday). If
   * the counts moved during the day, the same move would be worth more floors to an early
   * player than to a late one.
   */
  crowd(positionId: number): CrowdCounts | null;
  /** The player answered a position. */
  recordMove(positionId: number, uci: string): void;
  /** A run ended. */
  recordRun(report: RunReport): void;

  /**
   * The climb this page was opened for, when it is not simply today's: on Reddit, the one
   * the post is for. `by` is who made it, where the host knows.
   */
  entry(): { seed: string; by: string | null } | null;
  /**
   * The other players' counted scores on a climb, never the player's own. A server must
   * keep only each player's first run on a seed and ignore the rest. Each score carries
   * the look that came with it (see RunReport), so their king can be shown as theirs.
   */
  board(seed: string): Promise<Score[]>;
  /**
   * Put a climb up for other players. Resolves with where it can be found, or null if it
   * could not be done.
   */
  publish(seed: string): Promise<string | null>;
  /**
   * What `publish` does here. "post": it makes a post as the player. "link": it only
   * makes an address, which the game then copies for the player to pass on. "none": there
   * is nowhere to put a climb up, so the game only offers the result as text.
   */
  readonly posting: 'post' | 'link' | 'none';
  /**
   * True where the other players on a climb are bots standing in for real ones (the demo:
   * see game/bots.ts). The game says so where it lists them.
   */
  readonly standIns: boolean;
  /**
   * Where each run is written down move by move so it can be looked at afterwards (see
   * game/runlog.ts), or null where this build keeps none.
   */
  readonly log: RunKeeper | null;
  /** Where the game lives inside a community (Reddit): its ties back into it. */
  readonly social?: Social;
}

/** What a community host adds around the game: streaks, sharing, comments, joining, and analytics. */
export interface Social {
  /** Days in a row the player has played the daily climb, as of the page opening. */
  readonly streak: number;
  /** The name of the community, e.g. "Brilliancy". */
  readonly community: string;
  /** They have joined the community from the game. */
  joined: boolean;
  /** Share the result with the host's own share sheet. Resolves false if it could not. */
  share(text: string): Promise<boolean>;
  /** Post the result as a comment on the post, from the player. Resolves false if it could not. */
  comment(text: string): Promise<boolean>;
  /** Join the community. Resolves false if it could not. */
  join(): Promise<boolean>;
  /** A run is starting. */
  runStarted(): void;
  /** What the server made of the last run reported: the streak as it stands. Null if it is not known. */
  lastRun(): Promise<{ streak: number } | null>;
  /** Something the player chose to do, for the analytics (Devvit Journeys). Never waited on. */
  interact(action: string, details?: string): void;
}

export const PROFILE_KEY = 'brilliancy.profile.v1';
/** How many climbs a device remembers the player's counted run on. The oldest go first. */
const FIRSTS_KEPT = 120;

const emptyProfile = (): Profile => ({ best: 0, runs: 0, brilliancies: 0, muted: false, look: DEFAULT_LOOK, firsts: {} });

/** A saved profile, as it may have been written by an earlier version. */
type Saved = Partial<Profile> & { daily?: { date: string; floor: number; grades: GradeId[] } | null };

function readProfile(saved: Saved): Profile {
  const blank = emptyProfile();
  const profile: Profile = {
    best: saved.best ?? blank.best,
    runs: saved.runs ?? blank.runs,
    brilliancies: saved.brilliancies ?? blank.brilliancies,
    muted: saved.muted ?? blank.muted,
    look: readLook(saved.look),
    firsts: { ...(saved.firsts ?? {}) },
  };
  // Before every climb had a seed of its own, only the last daily attempt was kept.
  const old = saved.daily;
  if (old?.date && !profile.firsts[`daily-${old.date}`]) {
    profile.firsts[`daily-${old.date}`] = { floor: old.floor, grades: old.grades ?? [], at: old.date };
  }
  return profile;
}

/** The same profile with no more than the newest `FIRSTS_KEPT` counted runs. */
function trimmed(profile: Profile): Profile {
  const seeds = Object.keys(profile.firsts);
  if (seeds.length <= FIRSTS_KEPT) return profile;
  seeds.sort((a, b) => (profile.firsts[a].at < profile.firsts[b].at ? 1 : -1));
  const firsts: Record<string, FirstRun> = {};
  for (const seed of seeds.slice(0, FIRSTS_KEPT)) firsts[seed] = profile.firsts[seed];
  return { ...profile, firsts };
}

/**
 * Two copies of the counted runs, put together. Where both have a climb, the copy that got
 * higher is the newer one: a counted run's floor only ever goes up.
 */
export function mergedFirsts(saved: Record<string, FirstRun>, mine: Record<string, FirstRun>): Record<string, FirstRun> {
  const firsts = { ...saved };
  for (const [seed, run] of Object.entries(mine)) {
    if (!firsts[seed] || run.floor >= firsts[seed].floor) firsts[seed] = run;
  }
  return firsts;
}

/** What is saved on the device right now, or null when there is nothing or it cannot be read. */
function stored(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? readProfile(JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

/**
 * @param links false where the page's own address is no use to anybody else (the game
 *              shown inside another page, as in the artifact build): a climb is then
 *              neither opened from a link nor put up as one.
 * @param log   where the moves of each run are kept, if anywhere.
 */
export function localServices(links = true, log: RunKeeper | null = null): Services {
  const bank = unpackBank(bankJson as PackedBank);
  // Some hosts (private windows, embedded webviews) refuse storage: fall back to memory.
  let memory: Profile | null = null;

  return {
    positions: () => bank,

    // What is saved comes first: the game may be open in a second tab, and that one may
    // have played since this one last looked.
    loadProfile: () => stored() ?? memory ?? emptyProfile(),

    saveProfile(profile: Profile): void {
      // A save never takes away a counted run that another tab has written meanwhile, nor
      // any of the floors it has reached since this one last looked.
      const other = stored();
      const kept = other ? { ...profile, best: Math.max(profile.best, other.best), firsts: mergedFirsts(other.firsts, profile.firsts) } : profile;
      memory = trimmed(kept);
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(memory));
      } catch {
        // Kept in memory for this session only.
      }
    },

    // One player on one device is not a crowd: rarity stays on the model's estimate.
    crowd: () => null,
    recordMove: () => {},
    recordRun: () => {},

    // A link someone passed on carries the climb's seed.
    entry() {
      if (!links) return null;
      try {
        const seed = new URLSearchParams(location.search).get('seed');
        return seed ? { seed: seed.trim().toLowerCase(), by: null } : null;
      } catch {
        return null;
      }
    },

    // ...and nobody else has played on this device.
    board: async () => [],

    async publish(seed: string): Promise<string | null> {
      if (!links) return null;
      try {
        const url = new URL(location.href);
        url.search = '';
        url.hash = '';
        url.searchParams.set('seed', seed);
        return url.toString();
      } catch {
        return null;
      }
    },
    posting: links ? 'link' : 'none',
    standIns: false,
    log,
  };
}
