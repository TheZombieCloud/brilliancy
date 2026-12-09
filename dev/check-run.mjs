// Check a recorded run against the engine, move by move.
//
// The game judges a move from numbers worked out beforehand (src/data/positions.json). This
// goes back to each position of a run somebody actually played, searches it again from
// nothing, deeper, and prints for every move: what the game called it, what the fresh
// search calls it, and the line the engine expects after the move played and after the
// best one. So a call can be seen for what it is: the reply that punishes a blunder is
// written out, and a call that only just falls on the wrong side of a line shows as that.
//
// usage: node dev/check-run.mjs <runs.json> [--depth=22] [--workers=6] [--only=bad] [--plies=7]
//   runs.json  one record as the game keeps it (src/game/runlog.ts), or several: the text
//              "Copy moves" gives, an array of them, or one per line. Lines as the
//              artifact's database lists them ({ id, data }) are read too.
//   --only=bad leaves out the moves the game called best, excellent or good.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { runPool } from '../pipeline/lib/pool.mjs';
import { ROOT, argv } from '../pipeline/lib/util.mjs';
import { unpackBank } from '../src/shared/positions.ts';
import { bandFor, gradeMove, leadOf, winPct } from '../src/shared/scoring.ts';
import { GRADES } from '../src/ui/grades.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file || file.startsWith('--') || !existsSync(file)) {
  console.error('usage: node dev/check-run.mjs <runs.json> [--depth=22] [--workers=6] [--only=bad] [--plies=7]');
  process.exit(1);
}
const depth = argv('depth', 22);
const workers = argv('workers', 6);
const plies = argv('plies', 7);
const onlyBad = argv('only', '') === 'bad';

/** Every run in the file, whichever of the accepted shapes it is in. */
function readRuns(text) {
  const runs = [];
  const take = (thing) => {
    if (Array.isArray(thing)) thing.forEach(take);
    else if (thing && Array.isArray(thing.moves)) runs.push(thing);
    else if (thing && thing.data && Array.isArray(thing.data.moves)) runs.push({ ...thing.data, name: thing.id });
  };
  try {
    take(JSON.parse(text));
  } catch {
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) continue;
      try {
        take(JSON.parse(trimmed));
      } catch {
        // Not a record: something else that was in the file.
      }
    }
  }
  return runs;
}

const runs = readRuns(readFileSync(file, 'utf8'));
if (!runs.length) {
  console.error(`no runs found in ${file}`);
  process.exit(1);
}
const bank = new Map(unpackBank(JSON.parse(readFileSync(path.join(ROOT, 'src/data/positions.json'), 'utf8'))).map((p) => [p.id, p]));

const name = (grade) => GRADES[grade]?.label.toLowerCase() ?? grade;
const isBad = (grade) => !['brilliant', 'great', 'best', 'excellent', 'good'].includes(grade);
/** What to search in a position: the move played, and the moves the bank has near the top. */
function candidates(position, uci) {
  const near = position.moves
    .filter((m) => m.loss <= 5)
    .slice(0, 5)
    .map((m) => m.uci);
  return [...new Set([uci, ...near])];
}

// One search per position played (the same one may come up in two runs).
const tasks = new Map();
let unknown = 0;
for (const run of runs) {
  for (const move of run.moves) {
    const position = bank.get(move.p);
    if (!position) {
      unknown++;
      continue;
    }
    if (onlyBad && !isBad(move.grade)) continue;
    const task = tasks.get(move.p) ?? { id: move.p, fen: position.fen, depth, lines: true, searchmoves: [] };
    task.searchmoves = [...new Set([...task.searchmoves, ...candidates(position, move.uci)])];
    tasks.set(move.p, task);
  }
}
console.log(`${runs.length} ${runs.length === 1 ? 'run' : 'runs'}, ${tasks.size} positions to search at depth ${depth}${unknown ? ` (${unknown} moves are in positions the bank no longer has)` : ''}`);

const found = new Map();
await runPool({
  workerFile: path.join(here, '../pipeline/worker-eval.mjs'),
  workerArgs: ['single', String(depth)],
  tasks: [...tasks.values()],
  concurrency: Math.min(workers, tasks.size),
  label: 'check',
  timeoutMs: 900000,
  onResult: (task, result) => found.set(task.id, result),
});

/** A line of moves from a position, written the way players write them. */
function written(fen, line, count) {
  const game = new Chess(fen);
  const out = [];
  for (const uci of line.slice(0, count)) {
    try {
      const fullmove = game.moveNumber();
      const white = game.turn() === 'w';
      const made = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push(white ? `${fullmove}.${made.san}` : out.length ? made.san : `${fullmove}...${made.san}`);
    } catch {
      break;
    }
  }
  return out.join(' ');
}
const pawns = (cp) => (Math.abs(cp) >= 29000 ? (cp > 0 ? 'mate' : '-mate') : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(2)}`);
const pct = (share) => (share >= 0.1 ? `${Math.round(share * 100)}%` : `${(share * 100).toFixed(1)}%`);

const tally = { moves: 0, bad: 0, held: 0, softer: 0, harsher: 0 };
for (const run of runs) {
  console.log(`\n=== ${run.name ?? 'run'}: climb ${run.seed}, ${run.counted ? 'counted' : 'practice'}, began ${run.at}, floor ${run.floor}, ${run.seconds}s, ${run.over ? 'caught' : 'left before the end'} ===`);
  run.moves.forEach((move, index) => {
    const position = bank.get(move.p);
    const result = position ? found.get(move.p) : null;
    const head = `${String(index + 1).padStart(2)}. #${move.p} ${move.san.padEnd(7)}`;
    const told = `game: ${name(move.grade)}${move.loss > 0 ? `, gave up ${move.loss}%` : ''} (${pct(move.share)} play it, ${move.floors >= 0 ? '+' : ''}${move.floors} floors, ${move.thought}s, pawns ${move.gap} below)`;
    if (!position) return console.log(`${head} ${told}\n      not in the bank any more`);
    if (!result) return onlyBad && !isBad(move.grade) ? console.log(`${head} ${told}`) : console.log(`${head} ${told}\n      no search result`);
    if (result.error) return console.log(`${head} ${told}\n      search failed: ${result.error}`);

    const scored = new Map(result.moves.map(([uci, cp, line]) => [uci, { cp, line }]));
    const mine = scored.get(move.uci);
    const [bestUci, bestCp, bestLine] = result.moves[0];
    if (!mine) return console.log(`${head} ${told}\n      the search did not return this move`);
    const top = winPct(bestCp);
    const loss = Math.max(0, top - winPct(mine.cp));
    // Graded by the game's own rules on the fresh numbers (rarity as the game had it).
    const fresh = gradeMove({ uci: move.uci, loss, share: move.share }, leadOf(result.moves.map(([uci, cp]) => ({ uci, loss: Math.max(0, top - winPct(cp)), share: 0 }))), top);
    const was = bandFor(move.loss).id;
    const now = bandFor(loss).id;
    const order = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
    const shift = order.indexOf(now) - order.indexOf(was);
    tally.moves++;
    if (isBad(move.grade)) {
      tally.bad++;
      if (shift === 0 && fresh.grade === move.grade) tally.held++;
      else if (shift < 0 || (fresh.grade === 'miss' && move.grade === 'blunder')) tally.softer++;
      else tally.harsher++;
    }
    const verdict = fresh.grade === move.grade ? 'same call' : `now ${name(fresh.grade)}`;
    console.log(`${head} ${told}`);
    console.log(`      depth ${result.depth}: gave up ${loss.toFixed(1)}% -> ${verdict}. Winning chance ${top.toFixed(0)}% with the best move, ${winPct(mine.cp).toFixed(0)}% after this one.`);
    console.log(`      ${position.fen}`);
    console.log(`      played ${pawns(mine.cp).padStart(6)}  ${written(position.fen, mine.line, plies)}`);
    if (bestUci !== move.uci) console.log(`      best   ${pawns(bestCp).padStart(6)}  ${written(position.fen, bestLine, plies)}`);
  });
}
console.log(`\n${tally.moves} moves checked. Of the ${tally.bad} the game marked down (inaccuracy or worse): ${tally.held} get the same call at depth ${depth}, ${tally.softer} a milder one, ${tally.harsher} a harsher one.`);
