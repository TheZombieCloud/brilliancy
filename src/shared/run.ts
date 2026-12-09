// Which position comes Nth in a run. Deterministic per seed, so everyone playing the same
// seed (the daily climb, or a shared challenge) meets the same positions in the same order.
import { RUN } from './config.ts';
import { seededRandom } from './rng.ts';
import type { Position } from './positions.ts';

export interface RunSequence<P = Position> {
  /** The position for the given step (0-based). Never repeats until the bank runs dry. */
  at(index: number): P;
}

/**
 * Positions are dealt by their tier alone, so the bank can also be given as it is on disk:
 * the server does that to tell the post in the feed what the first position of a climb is.
 */
export function createSequence<P extends { tier: number }>(bank: P[], seed: string): RunSequence<P> {
  const rand = seededRandom(`run:${seed}`);
  const pools: P[][] = [[], [], [], []];
  for (const p of bank) pools[Math.min(4, Math.max(1, p.tier)) - 1].push(p);
  // Shuffle each tier once (Fisher–Yates) and deal from the top.
  for (const pool of pools) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }
  const cursor = [0, 0, 0, 0];
  const picked: P[] = [];

  function weightsFor(index: number): number[] {
    for (const row of RUN.schedule) if (index < row.until) return row.weights;
    return RUN.schedule[RUN.schedule.length - 1].weights;
  }

  function deal(index: number): P {
    const weights = weightsFor(index).map((w, t) => (cursor[t] < pools[t].length ? w : 0));
    let total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) {
      // Preferred tiers are exhausted: take from any tier that still has positions.
      for (let t = 0; t < 4; t++) weights[t] = cursor[t] < pools[t].length ? 1 : 0;
      total = weights.reduce((a, b) => a + b, 0);
    }
    if (total === 0) {
      // The whole bank has been played: start over.
      cursor.fill(0);
      return deal(index);
    }
    let roll = rand() * total;
    for (let t = 0; t < 4; t++) {
      roll -= weights[t];
      if (roll < 0) return pools[t][cursor[t]++];
    }
    const last = weights.lastIndexOf(Math.max(...weights));
    return pools[last][cursor[last]++];
  }

  return {
    at(index: number): P {
      while (picked.length <= index) picked.push(deal(picked.length));
      return picked[index];
    },
  };
}

/** Seed and number for today's shared climb (UTC days since the epoch, starting at 1). */
export function dailySeed(now = new Date()): { seed: string; number: number; date: string } {
  const date = now.toISOString().slice(0, 10);
  const days = Math.floor((Date.parse(date) - Date.parse(RUN.dailyEpoch)) / 86400000);
  return { seed: `daily-${date}`, number: Math.max(1, days + 1), date };
}

// ───────────────────────────── climbs ─────────────────────────────

/**
 * A climb: one set of positions in one order, which any number of players can try. Every
 * run is on one. Today's is the same for everyone; a player can also start one of their
 * own and put it up for others. Whoever plays the same seed meets the same positions.
 */
export interface Route {
  /** What the positions are dealt from. */
  seed: string;
  kind: 'daily' | 'made';
  /** Daily climbs are numbered from the first one. 0 for a climb a player made. */
  number: number;
  /** The UTC date of a daily climb, e.g. "2026-12-07". Empty for a player's. */
  date: string;
  /** Who made it, where that is known. A daily climb is nobody's. */
  by: string | null;
}

const DAILY_SEED = /^daily-(\d{4}-\d{2}-\d{2})$/;
const CODE = /^[a-z0-9]{4,12}$/;
/** No vowels, so a code never spells anything, and nothing that reads as another letter. */
const CODE_LETTERS = 'bcdfghjkmnpqrstvwxz23456789';
const CODE_LENGTH = 6;

/** Today's climb. */
export function dailyRoute(now = new Date()): Route {
  const { seed, number, date } = dailySeed(now);
  return { seed, kind: 'daily', number, date, by: null };
}

/** The seed for a climb of a player's own: six letters and digits, e.g. "k7m2qx". */
export function newCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length) % CODE_LETTERS.length];
  return code;
}

/** A new climb of the player's own. */
export function newRoute(random: () => number = Math.random): Route {
  return { seed: newCode(random), kind: 'made', number: 0, date: '', by: null };
}

/**
 * The climb a seed stands for, or null if it is not one: a daily climb that has already
 * begun (its seed carries its date), or a player's code. Anything else — a mistyped link,
 * tomorrow's daily climb — is refused, so it can be neither played nor practised early.
 */
export function routeFor(seed: string, by: string | null = null, now = new Date()): Route | null {
  const daily = DAILY_SEED.exec(seed);
  if (daily) {
    const date = daily[1];
    const time = Date.parse(date);
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
    const days = Math.floor((time - Date.parse(RUN.dailyEpoch)) / 86400000);
    if (days < 0 || date > now.toISOString().slice(0, 10)) return null;
    return { seed, kind: 'daily', number: days + 1, date, by: null };
  }
  if (!CODE.test(seed)) return null;
  return { seed, kind: 'made', number: 0, date: '', by };
}
