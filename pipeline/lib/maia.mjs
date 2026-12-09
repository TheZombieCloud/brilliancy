// Human-move prediction with Maia-3 (CSSLab, https://github.com/CSSLab/maia-platform-frontend),
// run offline through onnxruntime-web's WebAssembly backend in Node.
//
// Model interface (as published with the Maia web app):
//   inputs   tokens   float32 [batch, 64, 12]  one-hot piece per square, a1 = square 0,
//                                               piece order P N B R Q K p n b r q k,
//                                               always from the side to move (mirror if Black)
//            elo_self float32 [batch]           rating of the player to move
//            elo_oppo float32 [batch]           rating of the opponent
//   outputs  logits_move  [batch, 4352]         one logit per move in the vocabulary file
//            logits_value [batch, 3]            loss / draw / win
// A probability for each legal move is the softmax of that move's logit over the legal moves.
//
// The model file and its move vocabulary are downloaded into tools/maia3 (not committed)
// and are used only to precompute data; nothing here ships with the game.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as ort from 'onnxruntime-web';
import { Chess } from 'chess.js';
import { mirrorFen, mirrorUci } from './mirror.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAIA_DIR = path.resolve(here, '../../tools/maia3');
const PIECES = 'PNBRQKpnbrqk';

function tokensFor(whiteToMoveFen) {
  const tokens = new Float32Array(64 * 12);
  const rows = whiteToMoveFen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    const rank = 7 - r;
    let file = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
      } else {
        tokens[(rank * 8 + file) * 12 + PIECES.indexOf(ch)] = 1;
        file += 1;
      }
    }
  }
  return tokens;
}

export async function createMaia() {
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  const vocab = JSON.parse(readFileSync(path.join(MAIA_DIR, 'all_moves_maia3.json'), 'utf8'));
  const model = readFileSync(path.join(MAIA_DIR, 'maia3_simplified.onnx'));
  // 'basic' optimisation: the reference app reports it reproduces the unoptimised outputs exactly.
  const session = await ort.InferenceSession.create(model, { graphOptimizationLevel: 'basic' });

  /**
   * Move probabilities for one position at each of the given ratings.
   * Returns an array (one per rating) of { uci: probability } in the position's own frame.
   */
  async function predict(fen, ratings) {
    const blackToMove = fen.split(' ')[1] === 'b';
    const frameFen = blackToMove ? mirrorFen(fen) : fen;
    const legal = new Chess(frameFen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));
    const n = ratings.length;
    const one = tokensFor(frameFen);
    const tokens = new Float32Array(n * 64 * 12);
    for (let i = 0; i < n; i++) tokens.set(one, i * 64 * 12);
    const elo = Float32Array.from(ratings);
    const out = await session.run({
      tokens: new ort.Tensor('float32', tokens, [n, 64, 12]),
      elo_self: new ort.Tensor('float32', elo, [n]),
      elo_oppo: new ort.Tensor('float32', Float32Array.from(elo), [n]),
    });
    const logits = out.logits_move.data;
    const width = logits.length / n;
    const results = [];
    for (let i = 0; i < n; i++) {
      const ls = legal.map((uci) => {
        const idx = vocab[uci];
        if (idx === undefined) throw new Error(`move ${uci} missing from Maia vocabulary`);
        return logits[i * width + idx];
      });
      const max = Math.max(...ls);
      const exps = ls.map((l) => Math.exp(l - max));
      const sum = exps.reduce((a, b) => a + b, 0);
      const probs = {};
      legal.forEach((uci, k) => {
        probs[blackToMove ? mirrorUci(uci) : uci] = exps[k] / sum;
      });
      results.push(probs);
    }
    return results;
  }

  return { predict, inputNames: session.inputNames, outputNames: session.outputNames };
}
