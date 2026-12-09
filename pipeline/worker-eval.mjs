// Child process for the evaluation stages: keeps one Stockfish (WebAssembly) instance
// alive and scores every legal move of each position it is sent. A task with `lines: true`
// also gets, for each move, the line the engine expects after it. `after` (moves played
// from the position first) and `multipv` (how many of the best moves to score, in place of
// all of them) narrow a task down: with `multipv: 1` it is one ordinary search.
// argv: <flavor> <depth>
import { createEngine } from './lib/engine.mjs';

const flavor = process.argv[2] ?? 'lite-single';
const depth = Number(process.argv[3] ?? 10);

const engine = createEngine(flavor);
await engine.init({ hash: 64 });
process.send({ ready: true });

process.on('message', async (msg) => {
  if (msg.quit) {
    engine.quit();
    process.exit(0);
  }
  const { fen, searchmoves, after, multipv } = msg.task;
  try {
    const from = after ? `position fen ${fen} moves ${after}` : `position fen ${fen}`;
    const res = await engine.analyseAll(from, { depth: msg.task.depth ?? depth, searchmoves, ...(multipv ? { multipv } : {}) });
    const lines = msg.task.lines === true;
    process.send({ result: { depth: res.depth, moves: res.moves.map((m) => (lines ? [m.uci, m.cp, m.pv] : [m.uci, m.cp])) } });
  } catch (err) {
    process.send({ result: { error: String(err) } });
  }
});
