// Thin promise wrapper around the `stockfish` npm package (Stockfish compiled to
// WebAssembly, running inside Node). Offline pipeline use only — the game client
// never imports this, so the GPL engine is not part of the shipped bundle.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** Mate scores are folded into the centipawn scale so everything sorts on one axis. */
export const MATE_CP = 30000;

export function createEngine(flavor = 'single') {
  let listener = null;
  const engine = require('stockfish')(flavor, (line) => {
    if (listener) listener(String(line));
  });

  const send = (cmd) => engine.processCommand(cmd);

  function until(test, cmd) {
    return new Promise((resolve) => {
      const lines = [];
      listener = (line) => {
        lines.push(line);
        if (test(line)) {
          listener = null;
          resolve(lines);
        }
      };
      if (cmd) send(cmd);
    });
  }

  return {
    async init({ hash = 64 } = {}) {
      const lines = await until((l) => l === 'uciok', 'uci');
      const id = lines.find((l) => l.startsWith('id name')) ?? '';
      send(`setoption name Hash value ${hash}`);
      await until((l) => l === 'readyok', 'isready');
      return id.replace('id name ', '');
    },

    /**
     * Score every legal move of a position.
     * Returns { depth, moves: [{ uci, cp, mate, pv }] } best-first, cp from the mover's
     * side. `pv` is the line the engine expects after the move, the move itself first.
     */
    async analyseAll(positionCmd, { depth, multipv = 256, searchmoves }) {
      const only = searchmoves?.length ? ` searchmoves ${searchmoves.join(' ')}` : '';
      send('ucinewgame');
      send(`setoption name MultiPV value ${searchmoves?.length || multipv}`);
      await until((l) => l === 'readyok', 'isready');
      send(positionCmd);
      const lines = await until((l) => l.startsWith('bestmove'), `go depth ${depth}${only}`);

      const byIndex = new Map();
      let maxDepth = 0;
      for (const line of lines) {
        if (!line.startsWith('info ') || !line.includes(' multipv ')) continue;
        if (line.includes('upperbound') || line.includes('lowerbound')) continue;
        const d = Number(/ depth (\d+)/.exec(line)?.[1] ?? 0);
        const idx = Number(/ multipv (\d+)/.exec(line)?.[1] ?? 0);
        const score = / score (cp|mate) (-?\d+)/.exec(line);
        const pv = / pv (\S+)((?: \S+)*)/.exec(line);
        if (!idx || !score || !pv) continue;
        maxDepth = Math.max(maxDepth, d);
        const value = Number(score[2]);
        const isMate = score[1] === 'mate';
        byIndex.set(idx, {
          uci: pv[1],
          depth: d,
          mate: isMate ? value : null,
          cp: isMate ? Math.sign(value) * (MATE_CP - Math.abs(value)) : value,
          pv: [pv[1], ...pv[2].trim().split(' ').filter(Boolean)],
        });
      }
      const moves = [...byIndex.values()].sort((a, b) => b.cp - a.cp);
      return { depth: maxDepth, moves };
    },

    quit() {
      try {
        engine.terminate();
      } catch {
        /* already gone */
      }
    },
  };
}
