import { describe, expect, it } from 'vitest';
import { FLAIR_PIECES, playerFlair } from '../src/shared/flair.ts';

describe('the player flair', () => {
  it('is none before a first floor', () => {
    expect(playerFlair({ best: 0, streak: 0 })).toBeNull();
  });

  it('names the piece the best floor has earned, and the floor', () => {
    expect(playerFlair({ best: 12, streak: 1 })?.text).toBe('♟ Pawn · floor 12');
    expect(playerFlair({ best: 95, streak: 0 })?.text).toBe('♝ Bishop · floor 95');
    expect(playerFlair({ best: 260, streak: 0 })?.text).toBe('♚ King · floor 260');
  });

  it('adds a streak of two days or more', () => {
    expect(playerFlair({ best: 140, streak: 3 })?.text).toBe('♜ Rook · floor 140 · 3-day streak');
  });

  it("puts yesterday's top three first, each in its own colour", () => {
    const first = playerFlair({ best: 140, streak: 3, podium: { rank: 1, number: 12 }, wins: 4 })!;
    expect(first.text).toBe('♔ Champion of No. 12 · floor 140 · 3-day streak');
    const second = playerFlair({ best: 140, streak: 0, podium: { rank: 2, number: 12 } })!;
    const third = playerFlair({ best: 140, streak: 0, podium: { rank: 3, number: 12 } })!;
    expect(second.text).toBe('#2 on No. 12 · floor 140');
    expect(new Set([first.backgroundColor, second.backgroundColor, third.backgroundColor]).size).toBe(3);
  });

  it('wears the rarest title the player has', () => {
    expect(playerFlair({ best: 140, streak: 0, wins: 3, gems: 40 })?.text).toBe('♔ Grandmaster, 3 wins · floor 140');
    expect(playerFlair({ best: 320, streak: 0, wins: 1 })?.text).toBe('⚡ Stormbreaker · floor 320');
    expect(playerFlair({ best: 140, streak: 0, wins: 2 })?.text).toBe('♔ Daily winner ×2 · floor 140');
    expect(playerFlair({ best: 140, streak: 0, gems: 6 })?.text).toBe('!! Brilliancy hunter · floor 140');
  });

  it('does not say the streak twice', () => {
    expect(playerFlair({ best: 140, streak: 9 })?.text).toBe('9-day streak · floor 140');
  });

  it('has its pieces highest first, and fits in a Reddit flair', () => {
    for (let i = 1; i < FLAIR_PIECES.length; i++) expect(FLAIR_PIECES[i].min).toBeLessThan(FLAIR_PIECES[i - 1].min);
    expect(playerFlair({ best: 99_999, streak: 999 })!.text.length).toBeLessThanOrEqual(64);
    expect(playerFlair({ best: 99_999, streak: 999, podium: { rank: 1, number: 9999 } })!.text.length).toBeLessThanOrEqual(64);
    expect(playerFlair({ best: 299, streak: 999, wins: 999 })!.text.length).toBeLessThanOrEqual(64);
  });
});
