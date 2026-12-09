// Child process for the rarity stage: keeps one Maia-3 session alive.
// argv: comma-separated ratings, e.g. 1100,1500,1900
import { createMaia } from './lib/maia.mjs';

const ratings = (process.argv[2] ?? '1100,1500,1900').split(',').map(Number);
const maia = await createMaia();
process.send({ ready: true });

process.on('message', async (msg) => {
  if (msg.quit) process.exit(0);
  try {
    const perRating = await maia.predict(msg.task.fen, ratings);
    // Store per-rating probabilities in parts per ten thousand to keep the file small.
    const moves = Object.keys(perRating[0]).map((uci) => [uci, ...perRating.map((p) => Math.round(p[uci] * 10000))]);
    process.send({ result: { ratings, moves } });
  } catch (err) {
    process.send({ result: { error: String(err) } });
  }
});
