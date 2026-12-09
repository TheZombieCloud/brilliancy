import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeStore, moveLog, RunKeeper, runName, RUNS_KEPT, surplus } from '../src/game/runlog.ts';
import type { KeepState, RunLog, RunStore } from '../src/game/runlog.ts';
import { gradeMove } from '../src/shared/scoring.ts';

const blunder = gradeMove({ uci: 'c5b4', loss: 23.04, share: 0.94567 });
const at = { thought: 3.2499, height: 31, gap: 6.449 };

/** A run of `moves` moves, as the game would hand it over. */
function run(moves: number, over = false): RunLog {
  return {
    v: 1,
    seed: 'k7m2qx',
    counted: true,
    at: '2026-12-07T22:18:02.123Z',
    moves: Array.from({ length: moves }, (_, i) => moveLog(100 + i, blunder, 'cxb4', at)),
    floor: 30 + moves,
    seconds: 4 * moves,
    over,
  };
}

/** Let everything that is ready to happen, happen. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
};

/**
 * A store in memory. `hold()` makes writes wait until `release()`. `refuse(...)` lines up
 * what the next writes are answered with (an error to throw, or null to accept).
 */
function memory() {
  const docs = new Map<string, RunLog>();
  const puts: { name: string; moves: number; over: boolean }[] = [];
  const removed: string[] = [];
  const answers: (unknown | null)[] = [];
  let held: (() => void)[] | null = null;
  let underWay = 0;
  let overlapped = false;
  const store: RunStore = {
    async put(name, record) {
      underWay++;
      if (underWay > 1) overlapped = true;
      puts.push({ name, moves: record.moves.length, over: record.over });
      try {
        if (held) await new Promise<void>((done) => held!.push(done));
        else await Promise.resolve();
        const answer = answers.length ? answers.shift() : null;
        if (answer) throw answer;
        docs.set(name, JSON.parse(JSON.stringify(record)) as RunLog);
      } finally {
        underWay--;
      }
    },
    names: async () => [...docs.keys()].sort(),
    remove: async (name) => {
      removed.push(name);
      docs.delete(name);
    },
  };
  return {
    store,
    docs,
    puts,
    removed,
    refuse: (...errors: (unknown | null)[]) => answers.push(...errors),
    hold: () => {
      held = [];
    },
    release: () => {
      const waiting = held ?? [];
      held = null;
      for (const done of waiting) done();
    },
    get overlapped() {
      return overlapped;
    },
  };
}

/** A keeper on a store in memory. Pauses before a new try pass at once and are noted; a write is never timed out. */
function keeper(mem: ReturnType<typeof memory> | null = memory()) {
  const waits: number[] = [];
  const states: KeepState[] = [];
  const wait = (seconds: number): Promise<void> => {
    if (seconds >= 30) return new Promise(() => {});
    waits.push(seconds);
    return Promise.resolve();
  };
  const k = new RunKeeper(async () => mem?.store ?? null, wait);
  k.onChange = (state) => states.push(state);
  return { k, mem: mem ?? memory(), waits, states };
}

describe('what is written down about a move', () => {
  it('is the move, what it was called and on what numbers, the time taken, and where the pawns were', () => {
    expect(moveLog(463, blunder, 'cxb4', at)).toEqual({
      p: 463,
      uci: 'c5b4',
      san: 'cxb4',
      grade: 'blunder',
      loss: 23,
      share: 0.9457,
      floors: blunder.floors,
      thought: 3.2,
      height: 31,
      gap: 6.4,
    });
  });

  it('is plain data, and a long run of it is small', () => {
    const record = run(80, true);
    const text = JSON.stringify(record);
    expect(JSON.parse(text)).toEqual(record);
    expect(text.length).toBeLessThan(16 * 1024);
  });
});

describe('the names records go under', () => {
  it('sort by when the run began', () => {
    const early = runName(new Date('2026-12-07T09:05:00Z'), () => 0.9999999);
    const late = runName(new Date('2026-12-07T21:40:00Z'), () => 0);
    expect(early).toBe('run-20261207T090500-zzzz');
    expect(late).toBe('run-20261207T214000-0000');
    expect([late, early].sort()).toEqual([early, late]);
  });

  it('use only what a path in the store may hold', () => {
    for (let i = 0; i < 50; i++) expect(runName(new Date())).toMatch(/^run-\d{8}T\d{6}-[0-9a-z]{4}$/);
  });

  it('the oldest records over the number kept are the ones to drop, and nothing else is', () => {
    const names = Array.from({ length: RUNS_KEPT + 3 }, (_, i) => runName(new Date(Date.UTC(2026, 11, 1, 0, i)), () => 0.5));
    const mixed = [...names.slice().reverse(), 'profile', 'settings'];
    expect(surplus(mixed)).toEqual(names.slice(0, 3));
    expect(surplus(names.slice(0, RUNS_KEPT))).toEqual([]);
    expect(surplus(['profile'])).toEqual([]);
  });
});

describe('keeping a run', () => {
  it('writes it after every move, each time whole, under one name', async () => {
    const { k, mem, states } = keeper();
    k.begin();
    expect(k.state).toBe('idle');
    for (let n = 1; n <= 3; n++) {
      k.save(run(n));
      await settle();
    }
    k.save(run(3, true));
    await settle();
    expect(mem.puts.map((p) => p.moves)).toEqual([1, 2, 3, 3]);
    expect(new Set(mem.puts.map((p) => p.name)).size).toBe(1);
    expect(mem.docs.size).toBe(1);
    const kept = [...mem.docs.values()][0];
    expect(kept.over).toBe(true);
    expect(kept.moves).toHaveLength(3);
    expect(k.state).toBe('saved');
    // Each move: being saved, then saved.
    expect(states).toEqual(['saving', 'saved', 'saving', 'saved', 'saving', 'saved', 'saving', 'saved']);
  });

  it('has one write under way at a time, and skips to the newest state when moves come faster', async () => {
    const { k, mem } = keeper();
    k.begin();
    mem.hold();
    k.save(run(1));
    await settle();
    k.save(run(2));
    k.save(run(3));
    k.save(run(4));
    await settle();
    expect(mem.puts).toHaveLength(1);
    expect(k.state).toBe('saving');
    mem.release();
    await settle();
    expect(mem.puts.map((p) => p.moves)).toEqual([1, 4]);
    expect(mem.overlapped).toBe(false);
    expect([...mem.docs.values()][0].moves).toHaveLength(4);
    expect(k.state).toBe('saved');
  });

  it('gives every run a record of its own, and a new run does not cost the last one its ending', async () => {
    const { k, mem } = keeper();
    k.begin(new Date('2026-12-07T10:00:00Z'));
    mem.hold();
    k.save(run(5));
    await settle();
    // The run ends while that write is still out, and the next one starts straight away.
    k.save(run(6, true));
    k.begin(new Date('2026-12-07T10:03:00Z'));
    expect(k.state).toBe('idle');
    k.save(run(1));
    mem.release();
    await settle();
    const [first, second] = [...mem.docs.keys()].sort();
    expect(mem.docs.size).toBe(2);
    expect(mem.docs.get(first)).toMatchObject({ over: true, floor: 36 });
    expect(mem.docs.get(first)?.moves).toHaveLength(6);
    expect(mem.docs.get(second)?.moves).toHaveLength(1);
    expect(mem.overlapped).toBe(false);
    expect(k.state).toBe('saved');
  });

  it('starts a record by itself if nobody said a run had begun', async () => {
    const { k, mem } = keeper();
    k.save(run(1));
    await settle();
    expect(mem.docs.size).toBe(1);
  });
});

describe('when the store will not take a record', () => {
  it('tries again after a pause, and the record lands', async () => {
    const { k, mem, waits } = keeper();
    mem.refuse({ code: 'unavailable' });
    k.begin();
    k.save(run(2));
    await settle();
    expect(mem.puts).toHaveLength(2);
    expect(waits).toEqual([1.5]);
    expect([...mem.docs.values()][0].moves).toHaveLength(2);
    expect(k.state).toBe('saved');
  });

  it('writes the newest state when one came in while it was waiting to try again', async () => {
    const mem = memory();
    let pass: () => void = () => {};
    const k = new RunKeeper(
      async () => mem.store,
      (seconds) => (seconds >= 30 ? new Promise(() => {}) : new Promise<void>((done) => (pass = done))),
    );
    mem.refuse({ code: 'unavailable' });
    k.begin();
    k.save(run(2));
    await settle();
    k.save(run(3));
    pass();
    await settle();
    expect(mem.puts.map((p) => p.moves)).toEqual([2, 3]);
    expect([...mem.docs.values()][0].moves).toHaveLength(3);
  });

  it('stops trying after a few goes, says so, and sends it with the next move instead', async () => {
    const { k, mem, waits } = keeper();
    const down = { code: 'unavailable' };
    mem.refuse(down, down, down, down);
    k.begin();
    k.save(run(7, true));
    await settle();
    expect(mem.puts).toHaveLength(4);
    expect(waits).toEqual([1.5, 5, 15]);
    expect(mem.docs.size).toBe(0);
    expect(k.state).toBe('failed');

    // The next run: its first move takes the one that was left behind with it.
    k.begin(new Date('2027-01-01T00:00:00Z'));
    k.save(run(1));
    await settle();
    expect(mem.docs.size).toBe(2);
    expect([...mem.docs.values()].map((d) => d.moves.length).sort()).toEqual([1, 7]);
    expect(k.state).toBe('saved');
  });

  it('does not try again where that cannot help, and writes nothing more', async () => {
    for (const code of ['invalid_argument', 'quota_exceeded', 'revoked', 'not_granted']) {
      const { k, mem, waits, states } = keeper();
      mem.refuse({ code });
      k.begin();
      k.save(run(1));
      await settle();
      k.save(run(2));
      k.begin();
      k.save(run(1));
      await settle();
      expect(mem.puts).toHaveLength(1);
      expect(waits).toEqual([]);
      expect(k.state).toBe('failed');
      expect(states).toEqual(['saving', 'failed']);
    }
  });

  it('treats a write that never answers as one that failed', async () => {
    const mem = memory();
    let timedOut = false;
    const k = new RunKeeper(
      async () => mem.store,
      (seconds) => {
        // The time allowed for the first write passes at once. Later ones are never timed out.
        if (seconds >= 30 && timedOut) return new Promise(() => {});
        if (seconds >= 30) timedOut = true;
        return Promise.resolve();
      },
    );
    mem.hold();
    k.begin();
    k.save(run(1));
    await settle();
    // Still held: the first write hangs. The keeper has moved on to another go.
    expect(mem.puts.length).toBeGreaterThanOrEqual(2);
    mem.release();
    await settle();
    expect([...mem.docs.values()][0].moves).toHaveLength(1);
    expect(k.state).toBe('saved');
  });
});

describe('where there is nowhere to keep a run', () => {
  it('says so, writes nothing, and never throws', async () => {
    const { k, states } = keeper(null);
    k.begin();
    k.save(run(1));
    await settle();
    expect(k.state).toBe('off');
    k.save(run(2));
    k.begin();
    expect(k.state).toBe('off');
    k.save(run(1));
    await settle();
    expect(states).toEqual(['saving', 'off']);
  });

  it('is the same when asking for the store goes wrong', async () => {
    const k = new RunKeeper(() => Promise.reject(new Error('no')));
    k.begin();
    k.save(run(1));
    await settle();
    expect(k.state).toBe('off');
    const thrower = new RunKeeper(() => {
      throw new Error('no');
    });
    thrower.save(run(1));
    await settle();
    expect(thrower.state).toBe('off');
  });

  it('a listener that throws does not stop the keeping', async () => {
    const mem = memory();
    const k = new RunKeeper(async () => mem.store);
    k.onChange = () => {
      throw new Error('listener');
    };
    k.begin();
    k.save(run(1));
    await settle();
    expect(mem.docs.size).toBe(1);
    expect(k.state).toBe('saved');
  });
});

describe('old records', () => {
  it('are dropped once, after the first write of a visit: the oldest over the number kept', async () => {
    const { k, mem } = keeper();
    const old = Array.from({ length: RUNS_KEPT + 4 }, (_, i) => runName(new Date(Date.UTC(2026, 10, 1, 0, i)), () => 0.5));
    for (const name of old) mem.docs.set(name, run(1, true));
    mem.docs.set('profile', run(0));
    k.begin(new Date('2026-12-07T10:00:00Z'));
    k.save(run(1));
    await settle();
    // The new one makes five too many.
    expect(mem.removed).toEqual(old.slice(0, 5));
    expect(mem.docs.has('profile')).toBe(true);
    expect([...mem.docs.keys()].filter((n) => n.startsWith('run-'))).toHaveLength(RUNS_KEPT);
    k.save(run(2));
    await settle();
    expect(mem.removed).toHaveLength(5);
  });
});

describe('the store inside Claude', () => {
  afterEach(() => {
    delete (globalThis as { claude?: unknown }).claude;
    vi.useRealTimers();
  });

  /** A page runtime with a store that notes the paths it is asked for. */
  function runtime(options: { db?: boolean; id?: string | null } = {}) {
    const paths: string[] = [];
    const written = new Map<string, unknown>();
    const db = {
      collection(path: string) {
        if (path.split('/').length % 2 === 0) throw new TypeError(`"${path}" names a document`);
        return {
          doc: (id: string) => ({
            set: async (data: Record<string, unknown>) => {
              paths.push(`${path}/${id}`);
              written.set(`${path}/${id}`, data);
            },
            delete: async () => {
              written.delete(`${path}/${id}`);
            },
          }),
          limit: () => ({
            get: async () => ({ docs: [...written.keys()].sort().map((key) => ({ id: key.slice(path.length + 1) })) }),
          }),
        };
      },
    };
    (globalThis as { claude?: unknown }).claude = {
      use: async (name: string) => (name === 'db' ? (options.db === false ? null : db) : name === 'user' ? { id: async () => (options.id === undefined ? 'u_abc' : options.id) } : null),
    };
    return { paths, written };
  }

  it("keeps each record in the player's own corner, one document per run", async () => {
    const { paths, written } = runtime();
    const store = await claudeStore();
    expect(store).not.toBeNull();
    await store!.put('run-20261207T100000-abcd', run(2));
    await store!.put('run-20261207T110000-abcd', run(1));
    expect(paths).toEqual(['data/users/u_abc/run-20261207T100000-abcd', 'data/users/u_abc/run-20261207T110000-abcd']);
    expect(await store!.names()).toEqual(['run-20261207T100000-abcd', 'run-20261207T110000-abcd']);
    await store!.remove('run-20261207T100000-abcd');
    expect(written.size).toBe(1);
  });

  it('is not there for someone with no store or no identity on the page', async () => {
    runtime({ db: false });
    expect(await claudeStore()).toBeNull();
    runtime({ id: null });
    expect(await claudeStore()).toBeNull();
  });

  it('is not there outside Claude, after a short wait for the runtime to turn up', async () => {
    vi.useFakeTimers();
    const looking = claudeStore();
    await vi.advanceTimersByTimeAsync(11000);
    expect(await looking).toBeNull();
  });

  it('is found when the runtime turns up a little late', async () => {
    vi.useFakeTimers();
    const looking = claudeStore();
    await vi.advanceTimersByTimeAsync(600);
    runtime();
    await vi.advanceTimersByTimeAsync(600);
    expect(await looking).not.toBeNull();
  });
});
