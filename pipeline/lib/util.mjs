import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const WORK = path.join(ROOT, 'pipeline', 'work');
mkdirSync(WORK, { recursive: true });

export const workFile = (name) => path.join(WORK, name);

export function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

export function appendJsonl(file, obj) {
  appendFileSync(file, JSON.stringify(obj) + '\n');
}

/** Small deterministic PRNG so every stage is reproducible. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Win probability (0–100) for the side to move from a centipawn score.
 * This is the curve Lichess fitted to real game results; it is far gentler than an
 * engine-vs-engine model, which is what we want for judging human moves.
 */
export function winPct(cp) {
  const c = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

export function argv(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  const v = hit.slice(name.length + 3);
  return typeof fallback === 'number' ? Number(v) : v;
}

/**
 * Does a shallow screen result have a usable shape? Thresholds are looser than the
 * final ones because shallow scores still move around at greater depth.
 */
export function passesScreen(result) {
  if (!result || result.error || !result.moves?.length) return false;
  const best = result.moves[0][1];
  if (best < -250 || best > 900) return false;
  const top = winPct(best);
  const good = result.moves.filter(([, cp]) => top - winPct(cp) <= 6.5).length;
  const fine = result.moves.filter(([, cp]) => top - winPct(cp) <= 12).length;
  return good >= 1 && good <= 7 && fine <= 12;
}
