// Development only: plays whole runs for a made-up crowd of players and reports how high
// they get, how long it takes and how it ends. Used to tune the storm and the order of
// positions. Not part of the build.
//
//   node dev/balance.mjs                    the rules as they are in src/shared/config.ts
//   node dev/balance.mjs --players 800      more players per climb (default 400)
//   node dev/balance.mjs --shift -0.5       a weaker crowd (in standard deviations of skill)
//   node dev/balance.mjs --slow 1.4         everyone takes that many times as long over a move
//   node dev/balance.mjs --hurry            players move sooner (and a little worse) once the pawns are close
//   node dev/balance.mjs --try rules.json   other storm rules to compare (see RULE below)
//   node dev/balance.mjs --json out.json    the numbers, and a few runs move by move
//   node dev/balance.mjs --bank old.json    another bank of positions (to compare one with the game's)
//
// WHO PLAYS. Nobody has played yet, so the crowd is a guess, and everything this prints is
// only as good as the guess:
//   - skill is a bell curve. In the middle is someone who plays like the players the
//     position bank was measured on (Maia's odds) but picks a random legal move one time
//     in ten. Weaker players do that more often; stronger ones lean towards better moves.
//   - time per move is about 8 seconds in the middle (quicker for stronger players,
//     longer on harder positions), and varies a lot from move to move.
//   - with the pawns nearly on them, players move at once, and worse.
import { readFileSync, writeFileSync } from 'node:fs';
import { Climb } from '../src/shared/climb.ts';
import { FEEDBACK_SECONDS, RUN, SCORING, STORM } from '../src/shared/config.ts';
import { unpackBank } from '../src/shared/positions.ts';
import { seededRandom } from '../src/shared/rng.ts';
import { createSequence } from '../src/shared/run.ts';
import { gradeMove, leadOf } from '../src/shared/scoring.ts';
import { stormPace } from '../src/shared/storm.ts';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const PLAYERS = Number(flag('players', 400));
const SHIFT = Number(flag('shift', 0));
const CLIMBS = Number(flag('climbs', 12));
const SLOW = Number(flag('slow', 1));
const HURRY = args.includes('--hurry');
const jsonOut = flag('json', '');
const tryFile = flag('try', '');
const bankFile = flag('bank', '');

const bank = unpackBank(JSON.parse(readFileSync(bankFile || new URL('../src/data/positions.json', import.meta.url), 'utf8')));
/** What a plain best move is worth: the yardstick for "one more good move". */
const SCORING_BEST = SCORING.bands[0].floors;
/**
 * How many floors below the top the picture can show (FAR_VIEW in src/scene/scene.ts is
 * the one in use), and how far above its number the highest pawn is drawn (REACH there).
 * The pawns are out of the picture when the gap is more than the two together.
 */
const SHOWN = [14, 16, 18];
const CREST = 1.42;

/**
 * RULE: the storm's pace and the start of a run. Anything left out is taken from
 * src/shared/config.ts. The first rule reported is always the game as it is, played with
 * the game's own code; the others are played with the stand-in below.
 *   base, growth             floors a second = base × growth^(floors built)...
 *   straightFrom, perFloorAfter   ...up to that floor; above it, perFloorAfter more for each floor
 *   perFloor                 and this much more for every floor built, from the start
 *   comfortGap, sprint       the leash: pace + sprint × floors beyond comfortGap
 *   chase                    or, with sprint 0: pace × (1 + chase × floors beyond comfortGap)
 *   surgeSeconds             { blunder, mistake }: the pawns jump as far as they climb in that many seconds
 *   surgeFloors              or { blunder, mistake }: they jump that many floors, at any height
 *                            (a missed win goes by "miss" if the rule names it, else as a mistake)
 *   easeMoves, easePace      while the first easeMoves moves are played, the pace is × easePace
 *   startHeight, grace       the head start
 *   schedule                 which tiers the Nth position is dealt from (as RUN.schedule)
 */
const current = () => ({
  name: 'as it is',
  real: true,
  base: STORM.baseSpeed,
  growth: STORM.growth,
  straightFrom: Infinity,
  perFloorAfter: 0,
  perFloor: 0,
  easeMoves: STORM.easeMoves,
  easePace: STORM.easePace,
  comfortGap: STORM.leash,
  chase: 0,
  sprint: STORM.sprint,
  surgeSeconds: { blunder: STORM.reactions.blunder.lunge, mistake: STORM.reactions.mistake.lunge, miss: STORM.reactions.miss.lunge },
  startHeight: STORM.startHeight,
  grace: STORM.grace,
  schedule: RUN.schedule,
});

class SimClimb extends Climb {
  constructor(rule) {
    super();
    this.rule = rule;
    this.height = rule.startHeight;
    this.peak = rule.startHeight;
  }
  /** Floors a second the pawns climb at this height, left to themselves, with so many moves played. */
  pace(moves = this.moves) {
    const r = this.rule;
    const built = Math.max(0, this.height - r.startHeight);
    const knee = Math.max(0, (r.straightFrom ?? Infinity) - r.startHeight);
    let pace = built <= knee ? r.base * r.growth ** built : r.base * r.growth ** knee + (r.perFloorAfter ?? 0) * (built - knee);
    pace += (r.perFloor ?? 0) * built;
    if (moves < (r.easeMoves ?? 0)) pace *= r.easePace ?? 1;
    return pace;
  }
  apply(verdict) {
    // The game's own lunge is switched off for the moment, and this rule's put in its place.
    const reaction = STORM.reactions[verdict.grade];
    const usual = reaction.lunge;
    const played = this.moves;
    reaction.lunge = 0;
    let result;
    try {
      result = super.apply(verdict);
    } finally {
      reaction.lunge = usual;
    }
    // As in the game: the jump goes by the pace this move was played at.
    const r = this.rule;
    const as = (table) => table?.[verdict.grade] ?? (verdict.grade === 'miss' ? table?.mistake : undefined);
    const surge = as(r.surgeFloors) ?? this.pace(played) * (as(r.surgeSeconds) ?? 0);
    if (surge > 0) {
      const before = this.storm;
      this.storm = Math.min(this.height, this.storm + surge);
      result.surge = this.storm - before;
    }
    return result;
  }
  speed(judging) {
    const r = this.rule;
    let speed = 0;
    if (this.seconds >= r.grace) {
      const own = this.pace();
      const ahead = Math.max(0, this.gap - r.comfortGap);
      speed = r.sprint ? own + r.sprint * ahead : own * (1 + (r.chase ?? 0) * ahead);
    }
    if (judging) speed *= STORM.feedbackFactor;
    if (this.slowLeft > 0) speed *= this.slowTo;
    return speed;
  }
}

/** The pawns' own pace where a climb stands, whichever kind of climb it is. */
const paceOf = (climb) => (climb instanceof SimClimb ? climb.pace() : stormPace(climb.height, climb.moves));

// ───────────────────────────── the players ─────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function gauss(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** A player of skill `s` (standard deviations from the middle) and their own pace. */
function makePlayer(s, pace = 1) {
  return {
    s,
    // How often the move is simply a random legal one.
    wild: clamp(0.1 * Math.exp(-0.9 * s), 0, 0.5),
    // How strongly they lean towards moves that give up less.
    lean: 0.02 * Math.exp(0.9 * s),
    // Seconds for a move on a position of middling difficulty.
    think: 8 * Math.exp(-0.18 * s) * pace * SLOW,
  };
}

const TIER_TIME = [0.85, 1, 1.12, 1.25];

function choose(moves, who, hurried, rand) {
  const wild = hurried ? Math.min(0.8, who.wild + 0.3) : who.wild;
  const lean = hurried ? who.lean * 0.5 : who.lean;
  const n = moves.length;
  let total = 0;
  const w = moves.map((m) => {
    const x = ((1 - wild) * m.share + wild / n) * Math.exp(-lean * m.loss);
    total += x;
    return x;
  });
  let roll = rand() * total;
  for (let i = 0; i < n; i++) {
    roll -= w[i];
    if (roll <= 0) return moves[i];
  }
  return moves[n - 1];
}

// ───────────────────────────── one run ─────────────────────────────

const STEP = 0.1;

function playRun(rule, who, seed, rand, trace = null) {
  RUN.schedule = rule.schedule;
  const seq = createSequence(bank, seed);
  const climb = rule.real ? new Climb() : new SimClimb(rule);
  // When the pawns first came within six floors: the moment a run starts to bite.
  let firstClose = -1;
  // Seconds spent with the pawns at his heels (<2), close (2–6), in the picture (up to 11:
  // the scene shows about that much below the top) and out of it.
  const zone = [0, 0, 0, 0];
  // ...and of that last part, the seconds with them a long way down (over 14 floors).
  let wayDown = 0;
  // Seconds with the highest pawn below the bottom of the picture, for each depth in SHOWN.
  const gone = SHOWN.map(() => 0);
  const tick = (judging) => {
    climb.tick(STEP, judging);
    zone[climb.gap < 2 ? 0 : climb.gap <= 6 ? 1 : climb.gap <= 11 ? 2 : 3] += STEP;
    if (climb.gap > 14) wayDown += STEP;
    SHOWN.forEach((far, i) => {
      if (climb.gap > far + CREST) gone[i] += STEP;
    });
    if (firstClose < 0 && climb.gap < 6) firstClose = climb.seconds;
  };
  let moves = 0;
  let lastBad = -99;
  let end = '';
  let closeCalls = 0;
  let wasClose = false;
  const stamp = () => `${Math.floor(climb.seconds / 60)}:${String(Math.floor(climb.seconds % 60)).padStart(2, '0')}`;

  for (let step = 0; step < 3000 && !end; step++) {
    const pos = seq.at(step);
    const want = clamp(who.think * TIER_TIME[pos.tier - 1] * Math.exp(0.45 * gauss(rand)), 1.2, 45);
    let thought = 0;
    let hurried = false;
    while (thought < want) {
      tick(false);
      thought += STEP;
      if (climb.caught) break;
      if (climb.gap < 1.2 && thought >= 1.2) {
        hurried = true;
        break;
      }
      // (With --hurry: once they are close, a player settles for the move they have.)
      if (HURRY && climb.gap < 4 && thought >= Math.max(1.5, want * 0.5)) {
        hurried = true;
        break;
      }
    }
    if (climb.gap < 2 && !wasClose) closeCalls++;
    wasClose = climb.gap < 2;
    if (climb.caught) {
      end = climb.seconds - lastBad < 5 ? 'caught just after a bad move' : 'caught while thinking';
      trace?.push(`${stamp()}  the pawns reach the king while thinking about move ${moves + 1}. Floor ${climb.peak}.`);
      break;
    }
    const move = choose(pos.moves, who, hurried, rand);
    const verdict = gradeMove(move, leadOf(pos.moves), pos.top);
    const before = climb.gap;
    climb.apply(verdict);
    moves++;
    if (verdict.grade === 'blunder' || verdict.grade === 'mistake' || verdict.grade === 'miss') lastBad = climb.seconds;
    if (trace) {
      const what = verdict.alone > 0 && verdict.grade === 'best' ? 'only move' : verdict.grade;
      trace.push(
        `${stamp()}  move ${moves} after ${thought.toFixed(0)}s${hurried ? ' (rushed)' : ''}, tier ${pos.tier} position: ${what} ${verdict.floors >= 0 ? '+' : ''}${verdict.floors} -> floor ${climb.height}, pawns ${climb.gap.toFixed(1)} below (were ${before.toFixed(1)}), their pace ${paceOf(climb).toFixed(2)}/s`,
      );
    }
    if (climb.caught) {
      end = 'caught on a bad move';
      trace?.push(`${stamp()}  that move let the pawns reach the king. Floor ${climb.peak}.`);
      break;
    }
    for (let t = 0; t < FEEDBACK_SECONDS[verdict.grade]; t += STEP) {
      tick(true);
      if (climb.caught) break;
    }
    if (climb.caught) {
      end = 'caught just after a bad move';
      trace?.push(`${stamp()}  the pawns reach the king right after that move. Floor ${climb.peak}.`);
    }
  }
  return { floor: climb.peak, moves, seconds: climb.seconds, end: end || 'still going', zone, wayDown, gone, closeCalls, firstClose: firstClose < 0 ? climb.seconds : firstClose };
}

// ───────────────────────────── the numbers ─────────────────────────────

const sorted = (xs) => xs.slice().sort((a, b) => a - b);
const at = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Inverse of the normal curve's running total (Acklam's approximation). */
function normalQuantile(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - 0.02425) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** How a list of scores is spread, and how close to a bell curve that is. */
function shape(values) {
  const xs = sorted(values);
  const n = xs.length;
  const m = mean(xs);
  const sd = Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
  const skew = mean(xs.map((x) => ((x - m) / sd) ** 3));
  const tails = mean(xs.map((x) => ((x - m) / sd) ** 4)) - 3;
  // How straight the line is when the scores are set against a bell curve's (1 = exactly a bell).
  const qs = xs.map((_, i) => normalQuantile((i + 0.5) / n));
  const mq = mean(qs);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - m) * (qs[i] - mq);
    sxx += (xs[i] - m) ** 2;
    syy += (qs[i] - mq) ** 2;
  }
  return {
    mean: m,
    sd,
    skew,
    tails,
    bell: sxy / Math.sqrt(sxx * syy),
    p: Object.fromEntries([1, 5, 10, 25, 50, 75, 90, 95, 99].map((k) => [k, at(xs, k / 100)])),
    max: xs[n - 1],
  };
}

function histogram(values, width = 10) {
  const top = Math.max(...values);
  const bins = Array(Math.floor(top / width) + 1).fill(0);
  for (const v of values) bins[Math.floor(v / width)]++;
  return bins.map((count, i) => ({ from: i * width, share: count / values.length }));
}

function report(rule) {
  const runs = [];
  for (let c = 0; c < CLIMBS; c++) {
    const seed = `balance-${c}`;
    const rand = seededRandom(`crowd:${c}`);
    for (let i = 0; i < PLAYERS; i++) {
      const s = clamp(gauss(rand) + SHIFT, -3.2, 3.2);
      const who = makePlayer(s, Math.exp(0.3 * gauss(rand)));
      runs.push({ s, climb: c, ...playRun(rule, who, seed, rand) });
    }
  }
  const floors = runs.map((r) => r.floor);
  const sh = shape(floors);
  const seconds = sorted(runs.map((r) => r.seconds));
  const perClimb = [];
  for (let c = 0; c < CLIMBS; c++) perClimb.push(at(sorted(runs.filter((r) => r.climb === c).map((r) => r.floor)), 0.5));

  // The same five players on every climb: two below the middle, the middle, two above.
  const kinds = [-2, -1, 0, 1, 2].map((s) => {
    const who = makePlayer(s + SHIFT);
    const rand = seededRandom(`kind:${s}`);
    const mine = [];
    for (let i = 0; i < 600; i++) mine.push(playRun(rule, who, `balance-${i % CLIMBS}`, rand));
    const total = mine.reduce((a, r) => a + r.seconds, 0);
    const ends = {};
    for (const r of mine) ends[r.end] = (ends[r.end] ?? 0) + 1 / mine.length;
    return {
      s,
      floor: at(sorted(mine.map((r) => r.floor)), 0.5),
      floorLow: at(sorted(mine.map((r) => r.floor)), 0.1),
      floorHigh: at(sorted(mine.map((r) => r.floor)), 0.9),
      seconds: at(sorted(mine.map((r) => r.seconds)), 0.5),
      moves: at(sorted(mine.map((r) => r.moves)), 0.5),
      goneBy3: mine.filter((r) => r.moves < 3).length / mine.length,
      goneBy6: mine.filter((r) => r.moves < 6).length / mine.length,
      close: mine.reduce((a, r) => a + r.zone[0], 0) / total,
      inSight: mine.reduce((a, r) => a + r.zone[1], 0) / total,
      inView: mine.reduce((a, r) => a + r.zone[2], 0) / total,
      farOff: mine.reduce((a, r) => a + r.zone[3], 0) / total,
      wayDown: mine.reduce((a, r) => a + r.wayDown, 0) / total,
      gone: SHOWN.map((_, i) => mine.reduce((a, r) => a + r.gone[i], 0) / total),
      closeCalls: mean(mine.map((r) => r.closeCalls)),
      firstClose: at(sorted(mine.map((r) => r.firstClose)), 0.5),
      ends,
    };
  });
  const early = { 3: runs.filter((r) => r.moves < 3).length / runs.length, 6: runs.filter((r) => r.moves < 6).length / runs.length };

  // BETWEEN PLAYERS ON ONE CLIMB: is there room to beat somebody, and does it mean anything?
  // The spread on a single climb, how much of it is skill, how often the better of two
  // players finishes higher, and how many of a field one more best move gets past.
  const rivalry = { sd: 0, skill: 0, wins: {}, passes: 0 };
  const gaps = { 0.5: [0.4, 0.6], 1: [0.9, 1.1], 2: [1.8, 2.2] };
  const won = Object.fromEntries(Object.keys(gaps).map((k) => [k, [0, 0]]));
  for (let c = 0; c < CLIMBS; c++) {
    const here = runs.filter((r) => r.climb === c);
    const mf = mean(here.map((r) => r.floor));
    const ms = mean(here.map((r) => r.s));
    const vf = mean(here.map((r) => (r.floor - mf) ** 2));
    const vs = mean(here.map((r) => (r.s - ms) ** 2));
    const cov = mean(here.map((r) => (r.floor - mf) * (r.s - ms)));
    rivalry.sd += Math.sqrt(vf) / CLIMBS;
    rivalry.skill += (cov * cov) / (vf * vs) / CLIMBS;
    const mid = at(sorted(here.map((r) => r.floor)), 0.5);
    const step = SCORING_BEST;
    rivalry.passes += here.filter((r) => r.floor >= mid && r.floor < mid + step).length / here.length / CLIMBS;
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const apart = Math.abs(here[i].s - here[j].s);
        for (const [k, [lo, hi]] of Object.entries(gaps)) {
          if (apart < lo || apart >= hi) continue;
          const [better, worse] = here[i].s > here[j].s ? [here[i], here[j]] : [here[j], here[i]];
          won[k][0] += better.floor > worse.floor ? 1 : better.floor === worse.floor ? 0.5 : 0;
          won[k][1]++;
        }
      }
    }
  }
  for (const k of Object.keys(gaps)) rivalry.wins[k] = won[k][0] / Math.max(1, won[k][1]);

  return { rule: rule.name, early, rivalry, shape: sh, seconds: { p10: at(seconds, 0.1), p50: at(seconds, 0.5), p90: at(seconds, 0.9) }, perClimb, histogram: histogram(floors), kinds };
}

function print(r) {
  const s = r.shape;
  console.log(`\n=== ${r.rule} ===`);
  console.log(
    `floors   middle ${s.p[50]}, mean ${s.mean.toFixed(1)}, spread (sd) ${s.sd.toFixed(1)}, lean ${s.skew.toFixed(2)} (0 = even), tails ${s.tails.toFixed(2)} (0 = bell), bell fit ${s.bell.toFixed(3)}`,
  );
  console.log(`         1% ${s.p[1]}  5% ${s.p[5]}  10% ${s.p[10]}  25% ${s.p[25]}  50% ${s.p[50]}  75% ${s.p[75]}  90% ${s.p[90]}  95% ${s.p[95]}  99% ${s.p[99]}  top ${s.max}`);
  console.log(`time     10% ${r.seconds.p10.toFixed(0)}s  middle ${r.seconds.p50.toFixed(0)}s  90% ${r.seconds.p90.toFixed(0)}s      out before 3 moves ${(r.early[3] * 100).toFixed(1)}%, before 6 ${(r.early[6] * 100).toFixed(1)}%      middle floor on each climb: ${r.perClimb.join(' ')}`);
  const v = r.rivalry;
  const pc = (x) => `${(x * 100).toFixed(0)}%`;
  console.log(
    `rivals   on one climb the scores spread ${v.sd.toFixed(1)} floors (sd), ${pc(v.skill)} of it skill. The better player finishes higher: ${pc(v.wins[0.5])} of the time when half a step of skill apart, ${pc(v.wins[1])} one step, ${pc(v.wins[2])} two steps. One more best move (+${SCORING_BEST}) from the middle passes ${(v.passes * 100).toFixed(1)}% of the field.`,
  );
  for (const bin of r.histogram) {
    if (bin.share < 0.002) continue;
    console.log(`  ${String(bin.from).padStart(3)}-${String(bin.from + 9).padEnd(3)} ${'#'.repeat(Math.round(bin.share * 200))} ${(bin.share * 100).toFixed(1)}%`);
  }
  console.log(`  player        floor (10%..90%)   time  moves  out<3  out<6  pawns: at heels / close / in view / over 11 down (over 14)   out of picture if it shows ${SHOWN.join(' / ')}   scares  bites at  how it ends`);
  for (const k of r.kinds) {
    const ends = Object.entries(k.ends)
      .sort((a, b) => b[1] - a[1])
      .map(([what, share]) => `${what} ${(share * 100).toFixed(0)}%`)
      .join(', ');
    console.log(
      `  skill ${k.s >= 0 ? '+' : ''}${k.s}     ${String(k.floor).padStart(4)} (${String(k.floorLow).padStart(3)}..${String(k.floorHigh).padEnd(4)})  ${k.seconds.toFixed(0).padStart(4)}s  ${String(k.moves).padStart(4)}   ${(k.goneBy3 * 100).toFixed(0).padStart(3)}%   ${(k.goneBy6 * 100).toFixed(0).padStart(3)}%   ${(k.close * 100).toFixed(0).padStart(3)}% / ${(k.inSight * 100).toFixed(0).padStart(3)}% / ${(k.inView * 100).toFixed(0).padStart(3)}% / ${(k.farOff * 100).toFixed(0).padStart(3)}% (${(k.wayDown * 100).toFixed(0).padStart(2)}%)   ${k.gone.map((g) => `${(g * 100).toFixed(0).padStart(2)}%`).join(' / ').padEnd(34)}   ${k.closeCalls.toFixed(1).padStart(4)}   ${k.firstClose.toFixed(0).padStart(5)}s   ${ends}`,
    );
  }
}

// ───────────────────────────── run it ─────────────────────────────

const base = current();
const rules = [base];
if (tryFile) for (const extra of JSON.parse(readFileSync(tryFile, 'utf8'))) rules.push({ ...base, ...extra, real: false });

const out = [];
for (const rule of rules) {
  const r = report(rule);
  print(r);
  if (jsonOut) {
    // A few runs move by move, for reading: a typical player of each kind on one climb.
    const traces = {};
    for (const s of [-1.5, 0, 1.5]) {
      const who = makePlayer(s + SHIFT);
      const rand = seededRandom(`trace:${s}`);
      const tries = [];
      for (let i = 0; i < 41; i++) {
        const lines = [];
        const run = playRun(rule, who, `balance-${i % 3}`, rand, lines);
        tries.push({ floor: run.floor, lines });
      }
      tries.sort((a, b) => a.floor - b.floor);
      traces[`skill ${s}`] = { typical: tries[20].lines, 'a bad one': tries[6].lines, 'a good one': tries[34].lines };
    }
    out.push({ ...r, settings: { ...rule, schedule: undefined }, traces });
  }
}
RUN.schedule = base.schedule;
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 1));
