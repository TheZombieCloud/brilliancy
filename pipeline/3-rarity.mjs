// Stage 4 — how likely is a human to play each move?
//
// Maia-3 predicts the move distribution of human players at a given rating. Averaged over
// a spread of ratings, that is our prior for "what share of players find this move" before
// any real answers exist. Once the game is live, real counts are blended in on top
// (see blendShare in src/shared/scoring.ts).
//
// usage: node pipeline/3-rarity.mjs [--workers=4] [--ratings=1100,1500,1900]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonl, appendJsonl, workFile, argv, passesScreen } from './lib/util.mjs';
import { runPool } from './lib/pool.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const workers = argv('workers', 4);
const ratings = argv('ratings', '1100,1500,1900');
const outFile = workFile('rarity.jsonl');

const screen = new Map(readJsonl(workFile('screen.jsonl')).map((r) => [r.id, r]));
const candidates = readJsonl(workFile('candidates.jsonl')).filter((c) => passesScreen(screen.get(c.id)));
const done = new Set(readJsonl(outFile).map((r) => r.id));
const tasks = candidates.filter((c) => !done.has(c.id)).map((c) => ({ id: c.id, fen: c.fen }));
console.log(`[rarity] ${tasks.length} to do (${done.size} already done), ${workers} workers, ratings ${ratings}`);

await runPool({
  workerFile: path.join(here, 'worker-maia.mjs'),
  workerArgs: [ratings],
  tasks,
  concurrency: workers,
  label: 'rarity',
  onResult: (task, result) => appendJsonl(outFile, { id: task.id, ...result }),
});
console.log(`[rarity] finished -> ${outFile}`);
