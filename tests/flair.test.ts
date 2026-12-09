import { describe, expect, it } from 'vitest';
import { FLAIR_PIECES, playerFlair } from '../src/shared/flair.ts';

describe('the player flair', () => {
  it('is none before a first floor', () => {
    expect(playerFlair(0, 0)).toBeNull();
  });

  it('names the piece the best floor has earned, and the floor', () => {
    expect(playerFlair(12, 1)?.text).toBe('♟ Pawn · floor 12');
    expect(playerFlair(95, 0)?.text).toBe('♝ Bishop · floor 95');
    expect(playerFlair(300, 0)?.text).toBe('♚ King · floor 300');
  });

  it('adds a streak of two days or more', () => {
    expect(playerFlair(140, 3)?.text).toBe('♜ Rook · floor 140 · 3-day streak');
  });

  it('has its pieces highest first, and fits in a Reddit flair', () => {
    for (let i = 1; i < FLAIR_PIECES.length; i++) expect(FLAIR_PIECES[i].min).toBeLessThan(FLAIR_PIECES[i - 1].min);
    expect(playerFlair(99_999, 999)!.text.length).toBeLessThanOrEqual(64);
  });
});
