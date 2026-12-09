// Colour-flip helpers: mirror the board top-to-bottom and swap the two sides, so a
// Black-to-move position becomes the equivalent White-to-move one.
const mirrorSquare = (sq) => sq[0] + String(9 - Number(sq[1]));

export const mirrorUci = (uci) => mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4)) + uci.slice(4);

function swapCase(s) {
  let out = '';
  for (const ch of s) out += ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
  return out;
}

export function mirrorFen(fen) {
  const [board, turn, castling, ep, half, full] = fen.split(' ');
  const flipped = board.split('/').reverse().map(swapCase).join('/');
  let rights = '';
  for (const c of 'KQkq') if (castling.includes(swapCase(c))) rights += c;
  return [
    flipped,
    turn === 'w' ? 'b' : 'w',
    rights || '-',
    ep === '-' ? '-' : mirrorSquare(ep),
    half ?? '0',
    full ?? '1',
  ].join(' ');
}
