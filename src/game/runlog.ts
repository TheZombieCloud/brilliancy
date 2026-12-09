// A run written down move by move, so it can be looked at afterwards: which position,
// which move, what the game called it and on what numbers, how long the player took, and
// how close the pawns were. One record per run.
//
// Where the game is shown inside Claude (the artifact build), a record goes into the
// page's own store, in the part of it that belongs to whoever is playing: nobody else who
// opens the page can read it. Anywhere else there is nowhere to put it, and nothing is
// kept. A record holds nothing about the player: only the game.
import type { GradeId } from '../shared/config.ts';
import type { Verdict } from '../shared/scoring.ts';

/** One move of a run, as it was played and judged. */
export interface MoveLog {
  /** The position's id in the bank. */
  p: number;
  /** The move as the board gives it ("g1f3") and as it is written ("Nf3"). */
  uci: string;
  san: string;
  grade: GradeId;
  /** Points of winning chance it gave up (0–100). */
  loss: number;
  /** The share of players who choose it (0–1). */
  share: number;
  /** Floors it added, or took. */
  floors: number;
  /** Seconds the position had been on the board. */
  thought: number;
  /** As the move was made: how tall the rook was, and how far below it the pawns were. */
  height: number;
  gap: number;
}

export interface RunLog {
  /** The shape of this record, in case it ever changes. */
  v: 1;
  /** The climb that was played. */
  seed: string;
  /** False for a practice run. */
  counted: boolean;
  /** When the run began (ISO time). */
  at: string;
  moves: MoveLog[];
  /** The highest floor reached, and the seconds played, as of the last move written. */
  floor: number;
  seconds: number;
  /** True once the pawns have the king. A record without it is a run that was left. */
  over: boolean;
}

const round = (n: number, places: number): number => Number(n.toFixed(places));

/** What gets written down about one move. */
export function moveLog(positionId: number, verdict: Verdict, san: string, at: { thought: number; height: number; gap: number }): MoveLog {
  return {
    p: positionId,
    uci: verdict.uci,
    san,
    grade: verdict.grade,
    loss: round(verdict.loss, 1),
    share: round(verdict.share, 4),
    floors: verdict.floors,
    thought: round(at.thought, 1),
    height: at.height,
    gap: round(at.gap, 1),
  };
}

// ───────────────────────────── keeping it ─────────────────────────────

/** Somewhere records can be put, under a name each. */
export interface RunStore {
  /** Write a record, in place of whatever had that name. */
  put(name: string, record: RunLog): Promise<void>;
  /** The names in use, oldest first. */
  names(): Promise<string[]>;
  remove(name: string): Promise<void>;
}

/**
 * How the record of the run being played stands. "idle": nothing to write yet. "off":
 * there is nowhere to keep it here. "failed": there is, and it would not take it.
 */
export type KeepState = 'idle' | 'saving' | 'saved' | 'off' | 'failed';

/** How many runs are kept for one player. Older ones are dropped. */
export const RUNS_KEPT = 60;
/** Every record's name starts with this, so nothing else in the store is taken for one. */
const PREFIX = 'run-';
/** Seconds to wait before trying a write again, one entry per try. Then it waits for the next move. */
const RETRY_AFTER = [1.5, 5, 15];
/** What a store says when trying again cannot help. */
const FINAL = new Set(['invalid_argument', 'quota_exceeded', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error']);

/** A record's name. Names sort by when the run began. */
export function runName(began: Date, random: () => number = Math.random): string {
  const stamp = began.toISOString().replace(/[-:]/g, '').slice(0, 15);
  const tail = Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `${PREFIX}${stamp}-${tail}`;
}

/** Of these names, the records that are over the number kept: the oldest. */
export function surplus(names: string[], keep = RUNS_KEPT): string[] {
  const runs = names.filter((name) => name.startsWith(PREFIX)).sort();
  return runs.slice(0, Math.max(0, runs.length - keep));
}

const pause = (seconds: number): Promise<void> => new Promise((done) => setTimeout(done, seconds * 1000));

/** A store that has not answered a write in this many seconds is taken to have dropped it. */
const WRITE_SECONDS = 30;

/**
 * Writes the run being played into a store as it goes: after every move, and once more
 * when it ends. A run that is closed half-way is there up to its last move.
 *
 * One write is under way at a time. When moves come faster than the store takes them, only
 * the newest state of a run is written. Nothing here ever throws, and the game never waits
 * for it.
 */
export class RunKeeper {
  /** Called when `state` changes. */
  onChange: (state: KeepState) => void = () => {};

  private store: Promise<RunStore | null>;
  private wait: (seconds: number) => Promise<void>;
  private name = '';
  /** Records waiting to be written, by name: at most one each, the newest. */
  private waiting = new Map<string, RunLog>();
  private writing = false;
  /** Why nothing more will be written on this visit, once that is so. */
  private stopped: 'off' | 'failed' | null = null;
  private tidied = false;
  private current: KeepState = 'idle';

  /**
   * @param open asked once, straight away. Resolves with the store, or with null if there
   *             is none here. (It may take a minute to find that out.)
   * @param wait how a pause is taken: before trying again, and while a write is given
   *             time to answer. Tests pass their own.
   */
  constructor(open: () => Promise<RunStore | null>, wait: (seconds: number) => Promise<void> = pause) {
    this.wait = wait;
    this.store = Promise.resolve()
      .then(open)
      .catch(() => null);
  }

  get state(): KeepState {
    return this.current;
  }

  /** A new run has started. What is written next goes into a record of its own. */
  begin(began = new Date()): void {
    this.name = runName(began);
    this.set(this.stopped ?? 'idle');
  }

  /** The run as it now stands. Call it after every move and when the run ends. */
  save(record: RunLog): void {
    if (!this.name) this.begin();
    if (this.stopped) return;
    this.waiting.set(this.name, record);
    this.set('saving');
    void this.work();
  }

  private set(state: KeepState): void {
    if (state === this.current) return;
    this.current = state;
    try {
      this.onChange(state);
    } catch {
      // Whoever is listening has its own troubles.
    }
  }

  /** Report on a write, if it was for the run now being played. */
  private report(name: string, state: KeepState): void {
    if (name === this.name) this.set(state);
  }

  /** Nothing more is written on this visit. */
  private stop(why: 'off' | 'failed'): void {
    this.stopped = why;
    this.waiting.clear();
    this.set(why);
  }

  /** One write, given `WRITE_SECONDS` to answer. */
  private put(store: RunStore, name: string, record: RunLog): Promise<void> {
    return new Promise<void>((done, fail) => {
      let open = true;
      const settle = (act: () => void): void => {
        if (!open) return;
        open = false;
        act();
      };
      store.put(name, record).then(
        () => settle(done),
        (error: unknown) => settle(() => fail(error)),
      );
      void this.wait(WRITE_SECONDS).then(() => settle(() => fail({ code: 'unavailable' })));
    });
  }

  private async work(): Promise<void> {
    if (this.writing) return;
    this.writing = true;
    try {
      const store = await this.store;
      if (!store) {
        this.stop('off');
        return;
      }
      let tries = 0;
      while (this.waiting.size && !this.stopped) {
        const [name, record] = this.waiting.entries().next().value as [string, RunLog];
        this.waiting.delete(name);
        try {
          await this.put(store, name, record);
          tries = 0;
          // (Unless a newer state of the same run came in meanwhile: that one is next.)
          if (!this.waiting.has(name)) this.report(name, 'saved');
          if (!this.tidied) {
            this.tidied = true;
            void this.tidy(store);
          }
        } catch (error) {
          const code = (error as { code?: unknown } | null)?.code;
          if (typeof code === 'string' && FINAL.has(code)) {
            this.stop('failed');
            return;
          }
          // Anything else may pass: put it back (unless a newer state has come) and try again.
          if (!this.waiting.has(name)) this.waiting.set(name, record);
          if (tries >= RETRY_AFTER.length) {
            // Enough for now. It stays waiting, and goes out with the next move.
            this.report(name, 'failed');
            return;
          }
          await this.wait(RETRY_AFTER[tries++]);
        }
      }
    } finally {
      this.writing = false;
    }
  }

  /** Drop the oldest records over the number kept. Once per visit, after the first write. */
  private async tidy(store: RunStore): Promise<void> {
    try {
      for (const name of surplus(await store.names())) await store.remove(name);
    } catch {
      // They stay a little longer.
    }
  }
}

// ───────────────────────────── inside Claude ─────────────────────────────

// The little of a Claude artifact's page runtime that is used here. A page asks for a
// capability by name and gets it, or null where this view has none.
interface HostDoc {
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}
interface HostCollection {
  doc(id: string): HostDoc;
  limit(n: number): { get(): Promise<{ docs: { id: string }[] }> };
}
interface HostDb {
  collection(path: string): HostCollection;
}
interface HostUser {
  id(): Promise<string | null>;
}
interface Host {
  use(name: string): Promise<unknown>;
}

/** The page's runtime, once it is there. Null if it has not turned up in `seconds`. */
async function host(seconds: number): Promise<Host | null> {
  const find = (): Host | null => {
    const claude = (globalThis as { claude?: Partial<Host> }).claude;
    return claude && typeof claude.use === 'function' ? (claude as Host) : null;
  };
  for (let waited = 0; waited < seconds; waited += 0.25) {
    const found = find();
    if (found) return found;
    await pause(0.25);
  }
  return find();
}

/**
 * The store of the Claude artifact this page is shown as: the player's own corner of it,
 * which only they can read. Null where there is none: the page is not inside Claude, or
 * nobody is signed in.
 */
export async function claudeStore(): Promise<RunStore | null> {
  const claude = await host(10);
  if (!claude) return null;
  const [db, user] = (await Promise.all([claude.use('db'), claude.use('user')])) as [HostDb | null, HostUser | null];
  const id = db && user ? await user.id() : null;
  if (!db || !id) return null;
  // Everything under data/users/<id> is that player's alone.
  const runs = db.collection(`data/users/${id}`);
  return {
    put: (name, record) => runs.doc(name).set({ ...record }),
    // (Without an order asked for, a list comes back by name: oldest run first.)
    names: async () => (await runs.limit(1000).get()).docs.map((doc) => doc.id),
    remove: (name) => runs.doc(name).delete(),
  };
}
