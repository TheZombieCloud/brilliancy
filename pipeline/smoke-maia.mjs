// Sanity check for the Maia wrapper: known positions should give human-looking move odds.
import { createMaia } from './lib/maia.mjs';

const t0 = Date.now();
const maia = await createMaia();
console.log(`model loaded in ${Date.now() - t0} ms`, maia.inputNames, maia.outputNames);

const cases = [
  ['start position', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
  ['after 1.e4 (Black to move)', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'],
  // Scholar's-mate threat: White Qh5 + Bc4, Black to move must defend f7/e5.
  ['1.e4 e5 2.Qh5 Nc6 3.Bc4 (Black to move)', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'],
  // Legal's-mate style: can White take on f7 with mate? Qxf7#
  ['Qxf7# available', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'],
];
const ratings = [1100, 1500, 1900];
for (const [name, fen] of cases) {
  const t = Date.now();
  const res = await maia.predict(fen, ratings);
  console.log(`\n${name}  (${Date.now() - t} ms)`);
  res.forEach((probs, i) => {
    const top = Object.entries(probs).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const total = Object.values(probs).reduce((a, b) => a + b, 0);
    console.log(`  ${ratings[i]}: ` + top.map(([m, p]) => `${m} ${(p * 100).toFixed(1)}%`).join('  ') + `   (sum ${total.toFixed(3)})`);
  });
}
