// Stages 2 and 3 — score every legal move with Stockfish.
//
//   screen : small network, shallow.  Cheap pass over every candidate to find positions
//            with the right shape (a few good moves, most moves clearly worse).
//   deep   : full network, deeper.    Only for the most promising positions (needs rarity data).
//   verify : full network, deepest.   Re-checks just the moves that could still be good,
//            so the top grades rest on the most reliable numbers.
//
// usage: node pipeline/2-evaluate.mjs screen [--workers=9] [--depth=10]
//        node pipeline/2-evaluate.mjs deep   [--workers=9] [--depth=14] [--limit=1150]
//        node pipeline/2-evaluate.mjs verify [--workers=9] [--depth=18] [--limit=900]
// All are resumable: positions already in the output file are skipped.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonl, appendJsonl, workFile, argv, passesScreen, mulberry32 } from './lib/util.mjs';
import { assessAll, shortlist } from './lib/select.mjs';
import { runPool } from './lib/pool.mjs';
import { packMoves, unpackMoves } from '../src/shared/positions.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2];
if (!['screen', 'deep', 'verify'].includes(mode)) throw new Error('first argument must be "screen", "deep" or "verify"');

const workers = argv('workers', 9);
const depth = argv('depth', { screen: 10, deep: 14, verify: 18 }[mode]);
const limit = argv('limit', mode === 'verify' ? 900 : 1150);
const flavor = mode === 'screen' ? 'lite-single' : 'single';
const outFile = workFile(`${mode}.jsonl`);

const candidates = new Map(readJsonl(workFile('candidates.jsonl')).map((c) => [c.id, c]));
let tasks = [...candidates.values()].map((c) => ({ id: c.id, fen: c.fen }));

if (mode !== 'screen') {
  // Work only on the positions most likely to reach the final bank, judged with the
  // best data so far (screen scores for the deep pass, deep scores for the re-check).
  const from = mode === 'deep' ? 'screen' : 'deep';
  const evals = new Map(readJsonl(workFile(`${from}.jsonl`)).map((r) => [r.id, r]));
  const rarity = new Map(readJsonl(workFile('rarity.jsonl')).map((r) => [r.id, r]));
  const usable = mode === 'deep' ? new Map([...evals].filter(([, r]) => passesScreen(r))) : evals;
  // A re-check can change which positions make the cut, so the re-check chooses its work
  // the way the final build does: with the re-checks done so far counted in. Run it again
  // (with --limit set to the bank's size) until it reports nothing to do, and every
  // position in the bank has been re-checked.
  const options =
    mode === 'verify'
      ? { overrides: new Map(readJsonl(outFile).map((r) => [r.id, r])), quantise: (moves) => unpackMoves(packMoves(moves)) }
      : {};
  const { pool } = assessAll(usable, rarity, options);
  const rand = mulberry32(20261207);
  const jitter = new Map(pool.map((p) => [p.id, rand()]));
  const picked = shortlist(pool, limit, (id) => jitter.get(id));
  console.log(`[${mode}] ${pool.length} usable after "${from}", working on the top ${picked.length}`);
  tasks = picked.map((p) => {
    const task = { id: p.id, fen: candidates.get(p.id).fen };
    // The re-check looks only at moves that could still be good, at greater depth.
    if (mode === 'verify') task.searchmoves = p.moves.filter((m) => m.loss <= 12).map((m) => m.uci);
    return task;
  });
}

const done = new Set(readJsonl(outFile).map((r) => r.id));
tasks = tasks.filter((t) => !done.has(t.id));
console.log(`[${mode}] ${tasks.length} to do (${done.size} already done), ${workers} workers, ${flavor} depth ${depth}`);

await runPool({
  workerFile: path.join(here, 'worker-eval.mjs'),
  workerArgs: [flavor, String(depth)],
  tasks,
  concurrency: workers,
  label: mode,
  onResult: (task, result) => appendJsonl(outFile, { id: task.id, ...result }),
});
console.log(`[${mode}] finished -> ${outFile}`);
