// Prepares the board piece artwork from the originals in tools/pieces.
//
// Artwork: the standard chess set by Colin M.L. Burnett ("Cburnett") from Wikimedia
// Commons, used under its BSD 3-clause licence option (see CREDITS.md).
// This script only adds a viewBox (so the art scales cleanly) and re-tints the two
// colours to match the game's palette.
//
// usage: node scripts/make-pieces.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'tools', 'pieces');
const out = path.join(root, 'src', 'assets', 'pieces');
mkdirSync(out, { recursive: true });

const INK = '#2a2344'; // outlines and the dark side's body
const IVORY = '#fffaf0'; // the light side's body
const DARK_DETAIL = '#e7e0f6'; // inner lines on the dark side

for (const piece of 'kqrbnp') {
  for (const [code, side] of [['l', 'w'], ['d', 'b']]) {
    let svg = readFileSync(path.join(src, `Chess_${piece}${code}t45.svg`), 'utf8');
    svg = svg
      .replace(/<\?xml[^>]*\?>\s*/i, '')
      .replace(/<!DOCTYPE[^>]*>\s*/i, '')
      .replace(/<svg([^>]*?)width="45"\s*height="45"/, '<svg$1viewBox="0 0 45 45"')
      .replace(/#000000|#000\b/gi, INK)
      .replace(/#ffffff|#fff\b/gi, side === 'w' ? IVORY : DARK_DETAIL)
      .replace(/\s*\n\s*/g, ' ')
      .trim();
    if (!svg.includes('viewBox')) throw new Error(`viewBox not applied for ${piece}${code}`);
    writeFileSync(path.join(out, `${side}${piece}.svg`), svg + '\n');
  }
}
console.log('wrote 12 pieces to', out);
