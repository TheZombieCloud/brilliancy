// Quick check that the WebAssembly engine loads and how fast full-MultiPV search is.
// usage: node pipeline/smoke-engine.mjs [flavor] [depth]
import { createEngine } from './lib/engine.mjs';

const flavor = process.argv[2] ?? 'single';
const depth = Number(process.argv[3] ?? 12);
const fens = [
  'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP2BPPP/R1BQ1RK1 w - - 0 9',
  'r2q1rk1/1b2bppp/p1n1pn2/1p6/3P4/1BN2N2/PP2QPPP/R1B2RK1 w - - 0 13',
];

const t0 = Date.now();
const engine = createEngine(flavor);
const name = await engine.init();
console.log(`engine: ${name} (${flavor}) loaded in ${Date.now() - t0} ms`);

for (const fen of fens) {
  const t = Date.now();
  const res = await engine.analyseAll(`position fen ${fen}`, { depth });
  console.log(`\n${fen}\n  depth ${res.depth}, ${res.moves.length} moves, ${Date.now() - t} ms`);
  console.log('  ' + res.moves.map((m) => `${m.uci}:${m.cp}@${m.depth}`).join(' '));
}
engine.quit();
