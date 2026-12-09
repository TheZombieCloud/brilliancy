// Stage 1 — pull candidate positions out of real human games.
//
// Source: the Lichess open database (CC0), one early month is plenty.
// Every position is stored with White to move: Black-to-move positions are colour-flipped,
// so in the game you always play the ivory pieces "up" the board.
//
// usage: node pipeline/1-extract.mjs [--target=6000] [--seed=7]
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { createZstdDecompress } from 'node:zlib';
import readline from 'node:readline';
import path from 'node:path';
import { Chess } from 'chess.js';
import { ROOT, workFile, mulberry32, argv } from './lib/util.mjs';
import { mirrorFen, mirrorUci } from './lib/mirror.mjs';

const TARGET = argv('target', 6000);
const rand = mulberry32(argv('seed', 7));
const SRC = path.join(ROOT, 'tools', 'games', 'lichess_2013-01.pgn.zst');
const OUT = workFile('candidates.jsonl');

const MIN_ELO = 1500;
const MIN_PLIES = 40;
const PLY_FROM = 16; // move 9
const PLY_TO = 64; // move 32
const MIN_LEGAL = 20;
const MIN_PIECES = 5; // knights/bishops/rooks/queens on the board, both sides
const GAME_KEEP = 0.16; // fraction of eligible games sampled

if (!existsSync(SRC)) throw new Error(`missing ${SRC}`);

function tokens(movetext) {
  return movetext
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
    .map((t) => t.replace(/^\d+\.+/, '').replace(/[?!]+$/, ''))
    .filter(Boolean);
}

function pieceCount(fen) {
  let n = 0;
  for (const ch of fen.split(' ')[0]) if ('nbrqNBRQ'.includes(ch)) n++;
  return n;
}

const seen = new Set();
const out = [];
let games = 0;
let eligible = 0;

function handleGame(headers, movetext) {
  games++;
  const we = Number(headers.WhiteElo);
  const be = Number(headers.BlackElo);
  if (!(we >= MIN_ELO && be >= MIN_ELO)) return;
  if (headers.Termination && headers.Termination !== 'Normal' && headers.Termination !== 'Time forfeit') return;
  const sans = tokens(movetext);
  if (sans.length < MIN_PLIES) return;
  eligible++;
  if (rand() > GAME_KEEP) return;

  // Two plies per game, well apart, so one game cannot dominate the bank.
  const hi = Math.min(PLY_TO, sans.length - 2);
  const picks = new Set();
  const first = PLY_FROM + Math.floor(rand() * (hi - PLY_FROM + 1));
  picks.add(first);
  const second = PLY_FROM + Math.floor(rand() * (hi - PLY_FROM + 1));
  if (Math.abs(second - first) >= 12) picks.add(second);

  const chess = new Chess();
  const maxPly = Math.max(...picks);
  for (let ply = 1; ply <= maxPly; ply++) {
    let mv;
    try {
      mv = chess.move(sans[ply - 1]);
    } catch {
      return; // unparseable game, skip it
    }
    if (!picks.has(ply)) continue;
    if (chess.isCheck() || chess.isGameOver()) continue;
    const legal = chess.moves().length;
    if (legal < MIN_LEGAL) continue;
    const fen = chess.fen();
    if (pieceCount(fen) < MIN_PIECES) continue;

    const blackToMove = chess.turn() === 'b';
    let prev = mv.from + mv.to + (mv.promotion ?? '');
    let frameFen = fen;
    if (blackToMove) {
      frameFen = mirrorFen(fen);
      prev = mirrorUci(prev);
    }
    const key = frameFen.split(' ').slice(0, 4).join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: out.length + 1,
      fen: frameFen,
      prev,
      legal,
      src: `${(headers.Site ?? '').split('/').pop()}#${ply}`,
      elo: Math.round((we + be) / 2),
    });
  }
}

const rl = readline.createInterface({
  input: createReadStream(SRC).pipe(createZstdDecompress()),
  crlfDelay: Infinity,
});

let headers = {};
let movetext = '';
for await (const line of rl) {
  if (line.startsWith('[')) {
    if (movetext) {
      handleGame(headers, movetext);
      headers = {};
      movetext = '';
      if (out.length >= TARGET) break;
    }
    const m = /^\[(\w+) "(.*)"\]$/.exec(line);
    if (m) headers[m[1]] = m[2];
  } else if (line.trim()) {
    movetext += ' ' + line;
  }
}
if (movetext && out.length < TARGET) handleGame(headers, movetext);
rl.close();

// Sanity: every stored position must be a legal White-to-move position.
for (const c of out) {
  const chess = new Chess(c.fen);
  if (chess.turn() !== 'w' || chess.moves().length !== c.legal) throw new Error(`bad flip for ${c.src}`);
}

writeFileSync(OUT, out.map((c) => JSON.stringify(c)).join('\n') + '\n');
console.log(`games read ${games}, eligible ${eligible}, candidates ${out.length} -> ${OUT}`);
