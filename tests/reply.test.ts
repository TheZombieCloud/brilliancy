import { describe, expect, it } from 'vitest';
import { reveal, written } from '../src/game/reveal.ts';
import { packMoves, packReplies, packTop, unpackBank, unpackReplies } from '../src/shared/positions.ts';
import type { PackedBank } from '../src/shared/positions.ts';
import { gradeMove, leadOf } from '../src/shared/scoring.ts';
import type { MoveEval } from '../src/shared/scoring.ts';

// White to move and winning (21.Nd5). 21.Qxc5 takes a pawn and is mated on the spot.
const FEN = 'q4r1k/4Nppp/3Q4/2p5/1PP5/r7/P2B1P1P/R3R1Kb w - - 1 21';
const TOP = 91;
const moves: MoveEval[] = [
  { uci: 'e7d5', loss: 0, share: 0.56 },
  { uci: 'd6d3', loss: 12, share: 0.2 },
  { uci: 'd6c5', loss: 91, share: 0.036 },
];
const replies = { d6c5: ['a8g2'], d6d3: ['h1e4', 'd3e4', 'a3a2'] };
const position = { fen: FEN, top: TOP, replies };
const judged = (uci: string) => gradeMove(moves.find((m) => m.uci === uci)!, leadOf(moves), TOP);

describe('the replies to bad moves, as the bank keeps them', () => {
  it('pack to one string and come back the same', () => {
    const packed = packReplies(replies);
    expect(packed).toBe('d6c5 a8g2;d6d3 h1e4 d3e4 a3a2');
    expect(unpackReplies(packed)).toEqual(replies);
  });

  it('leave out a move with no line, and read nothing from nothing', () => {
    expect(packReplies({ d6c5: [], d6d3: ['h1e4'] })).toBe('d6d3 h1e4');
    expect(unpackReplies(undefined)).toEqual({});
    expect(unpackReplies('')).toEqual({});
  });

  it('come out of the bank with the position, or as none where it has none', () => {
    const bank: PackedBank = {
      version: 2,
      generated: '2026-12-08',
      source: 'test',
      positions: [
        { id: 1, fen: FEN, prev: 'a2a3', tier: 1, w: packTop(TOP), m: packMoves(moves), r: packReplies(replies) },
        { id: 2, fen: FEN, prev: 'a2a3', tier: 1, w: packTop(TOP), m: packMoves(moves) },
      ],
    };
    const [withThem, without] = unpackBank(bank);
    expect(withThem.replies).toEqual(replies);
    expect(without.replies).toEqual({});
  });
});

describe('a line written the way players write it', () => {
  it('names each move from the position it is played in', () => {
    expect(written(FEN, ['d6c5', 'a8g2'])).toEqual(['Qxc5', 'Qg2#']);
  });

  it('stops at a move that cannot be played', () => {
    expect(written(FEN, ['d6c5', 'a8a1', 'h7h6'])).toEqual(['Qxc5']);
    expect(written('not a position', ['e2e4'])).toEqual([]);
  });
});

describe('what is pointed out after a move', () => {
  it('shows what the opponent does about a blunder', () => {
    const mine = judged('d6c5');
    expect(mine.grade).toBe('blunder');
    const shown = reveal(moves, mine, position);
    expect(shown.reply?.uci).toBe('a8g2');
    expect(shown.reply?.san).toEqual(['Qg2#']);
    // The reply's arrow is the last one: from their piece, named where it lands.
    const last = shown.arrows[shown.arrows.length - 1];
    expect(last).toMatchObject({ from: 'a8', to: 'g2', label: 'Qg2#', color: shown.reply?.color });
    // The best move and the crowd's are still pointed at.
    expect(shown.others.map((o) => o.role)).toEqual(['best']);
    expect(shown.arrows).toHaveLength(2);
  });

  it('writes the whole line for looking back, the reply first', () => {
    const shown = reveal(moves, judged('d6d3'), position);
    expect(shown.reply?.uci).toBe('h1e4');
    expect(shown.reply?.san).toEqual(['Be4', 'Qxe4', 'Rxa2']);
  });

  it('leaves the crowd out while the run is going, to make room for the reply', () => {
    const crowded: MoveEval[] = [
      { uci: 'e7d5', loss: 0, share: 0.2 },
      { uci: 'd6d3', loss: 12, share: 0.6 },
      { uci: 'd6c5', loss: 91, share: 0.036 },
    ];
    const mine = gradeMove(crowded[2], leadOf(crowded), TOP);
    const looking = reveal(crowded, mine, position);
    const playing = reveal(crowded, mine, position, true);
    expect(looking.others.map((o) => o.role)).toEqual(['best', 'crowd']);
    expect(playing.others.map((o) => o.role)).toEqual(['best']);
    expect(playing.reply?.san).toEqual(['Qg2#']);
    // With no reply to show, the crowd stays where it was.
    const none = reveal(crowded, mine, { ...position, replies: {} }, true);
    expect(none.reply).toBeNull();
    expect(none.others.map((o) => o.role)).toEqual(['best', 'crowd']);
  });

  it('never answers a best move, whatever the bank holds', () => {
    const shown = reveal(moves, judged('e7d5'), { ...position, replies: { e7d5: ['a8g2'] } });
    expect(shown.reply).toBeNull();
  });

  it('has no reply to a missed win: nothing punishes it', () => {
    // The best move wins (91%). This one gives up 35 and still leaves 56%: level.
    const missing: MoveEval[] = [moves[0], { uci: 'd6d3', loss: 35, share: 0.2 }, moves[2]];
    const mine = gradeMove(missing[1], leadOf(missing), TOP);
    expect(mine.grade).toBe('miss');
    expect(reveal(missing, mine, position).reply).toBeNull();
  });
});
