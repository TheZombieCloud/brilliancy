// Stage 5 — score the bank's own positions again, deeper.
//
// The bank is built from a depth-14 pass over every move and a depth-18 pass over the best
// few (2-evaluate). A call that sits near a line between two grades can still move with
// more depth. This stage goes over every legal move of every position in the bank once
// more, without using any of the earlier scores:
//   near : moves within 12 points of the best one, and any move 5% of players or more
//          choose (the calls players actually run into). Depth 20.
//   rest : every other legal move. Depth 16.
// 6-refresh then writes the new numbers into the bank.
//
// usage: node pipeline/5-recheck.mjs [--workers=9] [--near=20] [--rest=16]
// About an hour and a half for 629 positions on nine workers. Resumable: searches already
// in the output file are skipped. A search that runs past the time limit is done again as
// several smaller ones (see the end).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, readJsonl, appendJsonl, workFile, argv } from './lib/util.mjs';
import { runPool } from './lib/pool.mjs';
import { unpackBank } from '../src/shared/positions.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const workers = argv('workers', 9);
const nearDepth = argv('near', 20);
const restDepth = argv('rest', 16);
const outFile = workFile('recheck.jsonl');
const bank = unpackBank(JSON.parse(readFileSync(path.join(ROOT, 'src/data/positions.json'), 'utf8')));

const isNear = (m) => m.loss <= 12 || m.share >= 0.05;
const near = [];
const rest = [];
for (const p of bank) {
  const a = p.moves.filter(isNear).map((m) => m.uci);
  const b = p.moves.filter((m) => !isNear(m)).map((m) => m.uci);
  near.push({ id: p.id, kind: 'near', fen: p.fen, depth: nearDepth, searchmoves: a });
  if (b.length) rest.push({ id: p.id, kind: 'rest', fen: p.fen, depth: restDepth, searchmoves: b });
}

const done = new Set(
  readJsonl(outFile)
    .filter((r) => !r.error)
    .map((r) => `${r.id}:${r.kind}`),
);
// The moves that matter most first.
const tasks = [...near, ...rest].filter((t) => !done.has(`${t.id}:${t.kind}`));
const count = (list) => list.reduce((n, t) => n + t.searchmoves.length, 0);
console.log(`[recheck] ${bank.length} positions: ${count(near)} moves at depth ${nearDepth}, ${count(rest)} moves at depth ${restDepth}`);
console.log(`[recheck] ${tasks.length} searches to do (${done.size} already done), ${workers} workers`);

await runPool({
  workerFile: path.join(here, 'worker-eval.mjs'),
  workerArgs: ['single', String(restDepth)],
  tasks,
  concurrency: workers,
  label: 'recheck',
  // A deep search over thirty moves can take minutes.
  timeoutMs: 900000,
  onResult: (task, result) => appendJsonl(outFile, { id: task.id, kind: task.kind, ...result }),
});
// A search that ran past the time limit: the same moves again, a few at a time. (In the
// first bank one position never finished with all 47 of its other moves in one search,
// and took under a minute as six searches.)
const PART = 8;
const finished = new Set(
  readJsonl(outFile)
    .filter((r) => !r.error)
    .map((r) => `${r.id}:${r.kind}`),
);
const left = [...near, ...rest].filter((t) => !finished.has(`${t.id}:${t.kind}`));
if (left.length) {
  const parts = [];
  for (const t of left) {
    for (let i = 0; i < t.searchmoves.length; i += PART) parts.push({ ...t, of: `${t.id}:${t.kind}`, searchmoves: t.searchmoves.slice(i, i + PART) });
  }
  console.log(`[recheck] ${left.length} searches did not finish: again as ${parts.length} smaller ones`);
  const got = new Map();
  await runPool({
    workerFile: path.join(here, 'worker-eval.mjs'),
    workerArgs: ['single', String(restDepth)],
    tasks: parts,
    concurrency: Math.min(workers, parts.length),
    label: 'recheck, in parts',
    timeoutMs: 900000,
    onResult: (task, result) => {
      if (result.error || !result.moves?.length) return;
      const sofar = got.get(task.of) ?? { depth: Infinity, moves: [] };
      sofar.depth = Math.min(sofar.depth, result.depth);
      sofar.moves.push(...result.moves);
      got.set(task.of, sofar);
    },
  });
  for (const t of left) {
    const whole = got.get(`${t.id}:${t.kind}`);
    if (whole?.moves.length === t.searchmoves.length) {
      appendJsonl(outFile, { id: t.id, kind: t.kind, depth: whole.depth, moves: whole.moves.sort((a, b) => b[1] - a[1]) });
    } else {
      console.log(`[recheck] position ${t.id} (${t.kind}) is still not scored`);
    }
  }
}
console.log(`[recheck] finished -> ${outFile}`);
