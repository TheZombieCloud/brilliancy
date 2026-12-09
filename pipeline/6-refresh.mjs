// Stage 6 — put the deeper scores into the bank, without changing which positions are in it.
//
// 4-build chooses the positions, and that choice is kept. This stage only reads every
// move's score again, from the deeper pass over the bank's own positions (5-recheck), and
// writes what the game reads: how much each move gives up, the winning chance the best
// move leaves, and the tier that follows from those. The shares (how many players choose
// each move) are not touched.
//
// A position that no longer has the shape of a puzzle on the deeper numbers (see assess in
// lib/select.mjs) is reported. It is kept, unless --drop is given.
//
// usage: node pipeline/6-refresh.mjs [--scores=recheck|saved] [--report] [--drop]
//   --scores=saved  uses the scores the bank was built from (2-evaluate) instead. On a
//                   bank straight out of 4-build this changes no number: a check that the
//                   bank is what the engine said.
//   --report        prints what would change and writes nothing.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';
import { ROOT, readJsonl, workFile, argv } from './lib/util.mjs';
import { assess, tierFor } from './lib/select.mjs';
import { SCORING } from '../src/shared/config.ts';
import { packMoves, packTop, unpackMoves } from '../src/shared/positions.ts';
import { bandFor, gradeMove, leadOf, summarise, winPct } from '../src/shared/scoring.ts';

const from = argv('scores', 'recheck');
const reportOnly = process.argv.includes('--report');
const drop = process.argv.includes('--drop');
const bankPath = path.join(ROOT, 'src', 'data', 'positions.json');
const bank = JSON.parse(readFileSync(bankPath, 'utf8'));

/** id -> Map(uci -> centipawns), from whichever pass was asked for. */
function loadScores() {
  const scores = new Map();
  const put = (id, moves) => {
    if (!scores.has(id)) scores.set(id, new Map());
    for (const [uci, cp] of moves) scores.get(id).set(uci, cp);
  };
  if (from === 'saved') {
    // The deep pass, with the re-check of the top moves laid over it (as 4-build does).
    for (const r of readJsonl(workFile('deep.jsonl'))) if (r.moves?.length) put(r.id, r.moves);
    const verify = new Map(readJsonl(workFile('verify.jsonl')).map((r) => [r.id, r]));
    for (const r of verify.values()) if (r.moves?.length && scores.has(r.id)) put(r.id, r.moves);
  } else if (from === 'recheck') {
    for (const r of readJsonl(workFile('recheck.jsonl'))) if (r.moves?.length && !r.error) put(r.id, r.moves);
  } else {
    throw new Error('--scores must be "recheck" or "saved"');
  }
  return scores;
}

const scores = loadScores();
const san = (fen, uci) => {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
};

const BANDS = SCORING.bands.map((b) => b.id);
const moved = BANDS.map(() => BANDS.map(() => 0));
const incomplete = [];
const unfit = [];
const tierMoves = [];
const farOff = [];
let moves = 0;
let sameBand = 0;
let bestChanged = 0;
let missedWins = 0;
const out = [];
for (const p of bank.positions) {
  const cp = scores.get(p.id);
  const old = unpackMoves(p.m);
  const missing = old.filter((m) => !cp?.has(m.uci));
  if (missing.length) {
    incomplete.push(`#${p.id}: ${missing.length} of ${old.length} moves have no score`);
    continue;
  }
  const bestCp = Math.max(...old.map((m) => cp.get(m.uci)));
  const top = winPct(bestCp);
  const fresh = old
    .map((m) => ({ uci: m.uci, loss: Math.max(0, top - winPct(cp.get(m.uci))), share: m.share }))
    .sort((a, b) => a.loss - b.loss || b.share - a.share);
  // Everything below is judged on the rounded numbers the game will read back.
  const packed = packMoves(fresh);
  const now = unpackMoves(packed);
  const w = packTop(top);
  const tier = tierFor(summarise(now).ease);

  const before = new Map(old.map((m) => [m.uci, m]));
  for (const m of now) {
    const a = bandFor(before.get(m.uci).loss).id;
    const b = bandFor(m.loss).id;
    moves++;
    moved[BANDS.indexOf(a)][BANDS.indexOf(b)]++;
    if (a === b) sameBand++;
    else if (Math.abs(BANDS.indexOf(a) - BANDS.indexOf(b)) >= 2) {
      farOff.push(`#${p.id} ${san(p.fen, m.uci).padEnd(7)} ${a} (${before.get(m.uci).loss}) -> ${b} (${m.loss}), ${(m.share * 100).toFixed(1)}% play it`);
    }
    if (gradeMove(m, leadOf(now), w / 10).grade === 'miss') missedWins++;
  }
  const oldBest = old.reduce((a, b) => (b.loss < a.loss ? b : a)).uci;
  if (now[0].uci !== oldBest && before.get(now[0].uci).loss > 0) bestChanged++;
  if (tier !== p.tier) tierMoves.push(`#${p.id}: tier ${p.tier} -> ${tier}`);
  const fit = assess(now, bestCp);
  if (!fit.ok) {
    unfit.push(`#${p.id}: ${fit.reason}`);
    if (drop) continue;
  }
  // (The replies to bad moves are left as they are: 7-replies goes over them after this.)
  out.push({ id: p.id, fen: p.fen, prev: p.prev, tier, w, m: packed, ...(p.r ? { r: p.r } : {}) });
}

const pc = (n, of) => `${((100 * n) / Math.max(1, of)).toFixed(2)}%`;
console.log(`scores: ${from}. ${bank.positions.length} positions, ${moves} moves compared`);
console.log(`same band as before: ${sameBand} (${pc(sameBand, moves)}); the best move is a different one in ${bestChanged} positions`);
console.log(`rows: the bank as it is. columns: with these scores.`);
console.log(`${''.padEnd(12)}${BANDS.map((b) => b.padStart(11)).join('')}`);
BANDS.forEach((b, i) => console.log(`${b.padEnd(12)}${moved[i].map((n) => String(n).padStart(11)).join('')}`));
console.log(`moves two or more bands apart: ${farOff.length}`);
for (const line of farOff.slice(0, 40)) console.log(`  ${line}`);
console.log(`tier changes: ${tierMoves.length}${tierMoves.length ? ` (${tierMoves.slice(0, 12).join('; ')}${tierMoves.length > 12 ? '; …' : ''})` : ''}`);
console.log(`tiers now: ${[1, 2, 3, 4].map((t) => out.filter((p) => p.tier === t).length).join(' / ')}`);
console.log(`missed wins among all moves: ${missedWins}`);
console.log(`no longer the shape of a puzzle: ${unfit.length}${drop ? ' (dropped)' : ' (kept)'}`);
for (const line of unfit) console.log(`  ${line}`);

if (incomplete.length) {
  console.log(`\n${incomplete.length} positions are not fully scored yet. Nothing written.`);
  for (const line of incomplete.slice(0, 10)) console.log(`  ${line}`);
  process.exit(reportOnly ? 0 : 1);
}
if (reportOnly) process.exit(0);

// The bank this replaces is kept, in case the new one has to be taken back.
const kept = workFile(`positions.before-${from}.json`);
if (!existsSync(kept)) {
  copyFileSync(bankPath, kept);
  console.log(`\nkept the old bank as ${kept}`);
}
const json = JSON.stringify({ ...bank, version: 2, generated: new Date().toISOString().slice(0, 10), positions: out });
writeFileSync(bankPath, json);
console.log(`wrote ${bankPath}: ${out.length} positions (${(json.length / 1024).toFixed(0)} KB)`);
