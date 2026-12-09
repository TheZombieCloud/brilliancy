// Stage 7 — what happens next after a bad move.
//
// The game tells a player their move was a mistake or a blunder. This stage finds the
// reason to show with it: for every move in the bank that gives up more than an inaccuracy
// does, and that anybody plays, the opponent's best reply and the moves after it. Each is
// one ordinary search of the position after the move.
//
// A missed win gets none: the player is still level or better after it, so there is no
// reply that punishes it. What it missed is the best move, which the game points at.
//
// A reply only explains the call if the engine, looking from there, sees what the bank
// says the move costs: a winning chance within 10 points of the bank's, or a loss that
// makes the move the same call (a mistake, a blunder) or a worse one. Where a first search
// at --depth does not (it has not got to the point yet), the position is searched again at
// --deeper. If that does not see it either, the move gets no reply, rather than one that
// does not show why. Those are listed: each is a place where the bank and a fresh search
// disagree. (On the first run there were 9 of 5,697 after depth 18 and 1 after depth 22,
// and every one of the nine moved towards the bank's number as the search got deeper.)
//
// Searches are kept in pipeline/work/replies.jsonl, so the stage can be stopped and run
// again; the lines are written into the bank (field r) at the end.
//
// usage: node pipeline/7-replies.mjs [--depth=14] [--deeper=22] [--workers=9]
//                                    [--min-share=0.002] [--plies=3] [--report]
//   --min-share  moves fewer players than this choose are left out. At 0.002 (1 in 500)
//                the replies cover 99% of the times such a move is played and add about
//                110 KB to the bank; at 0.001, the smallest share the bank records, they
//                cover all of them and add about 160 KB.
//   --plies      how much of the line is kept: 3 is the reply, the answer, and the reply.
//   --report     searches nothing new and writes nothing: says where things stand.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { runPool } from './lib/pool.mjs';
import { ROOT, appendJsonl, argv, readJsonl, workFile } from './lib/util.mjs';
import { SCORING } from '../src/shared/config.ts';
import { packReplies, unpackMoves } from '../src/shared/positions.ts';
import { bandFor, isMissedWin, winPct } from '../src/shared/scoring.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const depth = argv('depth', 14);
const deeper = argv('deeper', 22);
const workers = argv('workers', 9);
const minShare = argv('min-share', 0.002);
const plies = argv('plies', 3);
const reportOnly = process.argv.includes('--report');

/** A move is given a reply when it gives up more than this: it is a mistake or worse. */
const FROM = SCORING.bands.find((b) => b.id === 'inaccuracy').maxLoss;
/**
 * How far the winning chance the engine sees after the move may be above what the bank
 * says is left, and the reply still count as showing why.
 */
const CLOSE = 10;

const bankPath = path.join(ROOT, 'src', 'data', 'positions.json');
const bank = JSON.parse(readFileSync(bankPath, 'utf8'));
const outFile = workFile('replies.jsonl');

// Every move that needs a reply, with what the bank says is left after it.
const wanted = new Map();
for (const p of bank.positions) {
  const top = p.w / 10;
  for (const m of unpackMoves(p.m)) {
    if (m.loss > FROM && m.share >= minShare && !isMissedWin(m.loss, top)) wanted.set(`${p.id}:${m.uci}`, { id: p.id, fen: p.fen, uci: m.uci, top, left: top - m.loss, loss: m.loss, share: m.share });
  }
}

/** What the engine sees after the move: the winning chance left to the player. */
const seen = (result) => winPct(-result.cp);
const BANDS = SCORING.bands.map((b) => b.id);
const sameCallOrWorse = (want, result) => BANDS.indexOf(bandFor(want.top - seen(result)).id) >= BANDS.indexOf(bandFor(want.loss).id);
const explains = (want, result) => seen(result) <= want.left + CLOSE || sameCallOrWorse(want, result);

// The best search so far for each move: the deepest one.
const found = new Map();
const take = (r) => {
  if (r.error || !r.pv?.length) return;
  const have = found.get(r.key);
  if (!have || r.depth >= have.depth) found.set(r.key, r);
};
for (const r of readJsonl(outFile)) take(r);

async function search(keys, toDepth, label) {
  if (!keys.length) return;
  console.log(`[${label}] ${keys.length} positions at depth ${toDepth}, ${workers} workers`);
  await runPool({
    workerFile: path.join(here, 'worker-eval.mjs'),
    workerArgs: ['single', String(toDepth)],
    tasks: keys.map((key) => {
      const want = wanted.get(key);
      return { id: key, fen: want.fen, after: want.uci, depth: toDepth, multipv: 1, lines: true };
    }),
    concurrency: Math.min(workers, keys.length),
    label,
    timeoutMs: 300000,
    onResult: (task, result) => {
      const best = result.moves?.[0];
      const record = best
        ? { key: task.id, depth: result.depth, asked: toDepth, cp: best[1], pv: best[2] }
        : { key: task.id, asked: toDepth, error: result.error ?? 'no move' };
      appendJsonl(outFile, record);
      take(record);
    },
  });
}

if (!reportOnly) {
  await search(
    [...wanted.keys()].filter((key) => !found.has(key)),
    depth,
    'replies',
  );
  // Where the first look does not see what the move costs: look again, deeper.
  await search(
    [...wanted.keys()].filter((key) => found.has(key) && found.get(key).asked < deeper && !explains(wanted.get(key), found.get(key))),
    deeper,
    'deeper',
  );
}

/** As much of an engine line as can be played from a position, after the move `first`. */
function playable(fen, first, line) {
  const game = new Chess(fen);
  const out = [];
  try {
    game.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
    for (const uci of line) {
      if (out.length >= plies) break;
      game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push(uci);
    }
  } catch {
    // The rest of the line is not playable: keep what was.
  }
  return out;
}

const byPosition = new Map();
const unseen = [];
let missing = 0;
let kept = 0;
for (const [key, want] of wanted) {
  const result = found.get(key);
  if (!result) {
    missing++;
    continue;
  }
  if (!explains(want, result)) {
    unseen.push({ ...want, sees: seen(result), depth: result.depth });
    continue;
  }
  const line = playable(want.fen, want.uci, result.pv);
  if (!line.length) continue;
  if (!byPosition.has(want.id)) byPosition.set(want.id, {});
  byPosition.get(want.id)[want.uci] = line;
  kept++;
}

console.log(`${wanted.size} moves give up more than ${FROM}, are not missed wins, and are played by ${minShare * 100}% or more`);
console.log(`replies kept: ${kept}. Not searched yet: ${missing}. The engine does not see the cost: ${unseen.length}`);
unseen.sort((a, b) => b.share - a.share);
for (const u of unseen.slice(0, 30)) {
  console.log(`  #${u.id} ${u.uci}: the bank leaves ${u.left.toFixed(1)}% (gives up ${u.loss}), depth ${u.depth} sees ${u.sees.toFixed(1)}% left; ${(u.share * 100).toFixed(1)}% play it`);
}
if (unseen.length > 30) console.log(`  … and ${unseen.length - 30} more`);

if (reportOnly) process.exit(0);
if (missing) {
  console.log('Some searches did not come back. Nothing written: run the stage again.');
  process.exit(1);
}

const positions = bank.positions.map((p) => {
  const { r: _old, ...rest } = p;
  const replies = byPosition.get(p.id);
  return replies ? { ...rest, r: packReplies(replies) } : rest;
});
const json = JSON.stringify({ ...bank, positions });
writeFileSync(bankPath, json);
const added = positions.reduce((n, p) => n + (p.r ? p.r.length + 7 : 0), 0);
console.log(`wrote ${bankPath}: ${(json.length / 1024).toFixed(0)} KB, of which replies ${(added / 1024).toFixed(0)} KB`);
