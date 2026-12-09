// Final stage — judge every move, keep the positions that make good puzzles, and write
// the bank the game ships with (src/data/positions.json).
//
// usage: node pipeline/4-build.mjs [--evals=deep|screen] [--size=720] [--out=src/data/positions.json]
//        add --report to print examples without writing anything
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';
import { ROOT, readJsonl, workFile, argv, mulberry32 } from './lib/util.mjs';
import { assessAll, shortlist } from './lib/select.mjs';
import { gradeMove, leadOf, winPct } from '../src/shared/scoring.ts';
import { packMoves, packTop, unpackMoves } from '../src/shared/positions.ts';

const evalsName = argv('evals', 'deep');
const SIZE = argv('size', 720);
const outPath = path.resolve(ROOT, argv('out', 'src/data/positions.json'));
const reportOnly = process.argv.includes('--report');

const candidates = new Map(readJsonl(workFile('candidates.jsonl')).map((c) => [c.id, c]));
const evals = new Map(readJsonl(workFile(`${evalsName}.jsonl`)).map((r) => [r.id, r]));
const rarity = new Map(readJsonl(workFile('rarity.jsonl')).map((r) => [r.id, r]));
// Deeper re-checks of the top moves, when that stage has been run.
const verify = new Map(readJsonl(workFile('verify.jsonl')).map((r) => [r.id, r]));

// Judge on exactly the rounded numbers the game will read back.
const { pool, reasons } = assessAll(evals, rarity, { overrides: verify, quantise: (moves) => unpackMoves(packMoves(moves)) });
for (const p of pool) p.cand = candidates.get(p.id);
console.log(`evaluated ${evals.size}, usable ${pool.length}; rejected:`, reasons);

const rand = mulberry32(20261207);
const jitter = new Map(pool.map((p) => [p.id, rand()]));
const chosen = shortlist(pool, SIZE, (id) => jitter.get(id), console.log);

const stat = (fn) => chosen.filter(fn).length;
console.log(`bank: ${chosen.length} positions`);
console.log(`  with a brilliancy available: ${stat((p) => p.flags.hasGem)}`);
console.log(`  with a great move available: ${stat((p) => p.flags.hasGreat)}`);
console.log(`  crowd favourite is a mistake or blunder: ${stat((p) => p.flags.trap)}`);
console.log(`  only one move holds: ${stat((p) => p.flags.onlyMove)}`);
console.log(`  re-checked at greater depth: ${stat((p) => p.verified)}`);
const avg = (fn) => (chosen.reduce((s, p) => s + fn(p), 0) / Math.max(1, chosen.length)).toFixed(2);
console.log(`  average legal moves ${avg((p) => p.moves.length)}, strong moves ${avg((p) => p.flags.nStrong)}, ease ${avg((p) => p.summary.ease)}`);

if (reportOnly) {
  // Show a few positions per tier the way a chess player would want to check them.
  const san = (fen, uci) => {
    try {
      return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
    } catch {
      return uci;
    }
  };
  for (let tier = 1; tier <= 4; tier++) {
    console.log(`\n=== tier ${tier} ===`);
    for (const p of chosen.filter((c) => c.tier === tier).slice(0, 4)) {
      console.log(`#${p.id} ${p.cand.fen}  (best ${p.bestCp}cp, ease ${p.summary.ease.toFixed(2)}, interest ${p.interest})`);
      const lead = leadOf(p.moves);
      for (const m of p.moves.slice(0, 7)) {
        const g = gradeMove(m, lead, winPct(p.bestCp));
        console.log(`    ${san(p.cand.fen, m.uci).padEnd(8)} loss ${m.loss.toFixed(1).padStart(5)}  share ${(m.share * 100).toFixed(1).padStart(5)}%  ${g.grade.padEnd(10)} +${g.stone}${g.gold ? ` +${g.gold} gold` : ''}`);
      }
      const crowd = p.summary.crowd;
      console.log(`    crowd favourite: ${san(p.cand.fen, crowd.uci)} ${(crowd.share * 100).toFixed(0)}% → ${gradeMove(crowd).grade}`);
    }
  }
  process.exit(0);
}

const bank = {
  version: 2,
  generated: new Date().toISOString().slice(0, 10),
  source:
    'Positions from the Lichess open database (CC0). Move quality: Stockfish. Human-move odds: Maia-3. Built by pipeline/.',
  positions: chosen
    .sort((a, b) => a.id - b.id)
    .map((p) => ({ id: p.id, fen: p.cand.fen, prev: p.cand.prev, tier: p.tier, w: packTop(winPct(p.bestCp)), m: packMoves(p.moves) })),
};
mkdirSync(path.dirname(outPath), { recursive: true });
const json = JSON.stringify(bank);
writeFileSync(outPath, json);
console.log(`wrote ${outPath} (${(json.length / 1024).toFixed(0)} KB)`);
