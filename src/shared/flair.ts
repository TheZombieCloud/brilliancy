// The user flair the game gives a player in the community: the chess piece their best
// floor has earned, the floor itself, and their daily streak. Pure, so it can be tested.

export interface PlayerFlair {
  text: string;
  backgroundColor: string;
  textColor: 'dark' | 'light';
}

/** Highest first. Most players finish a counted run somewhere around floor 90. */
export const FLAIR_PIECES = [
  { min: 250, piece: '♚', name: 'King', backgroundColor: '#1b1335', textColor: 'light' },
  { min: 180, piece: '♛', name: 'Queen', backgroundColor: '#6b3fa0', textColor: 'light' },
  { min: 130, piece: '♜', name: 'Rook', backgroundColor: '#cf8a1c', textColor: 'light' },
  { min: 90, piece: '♝', name: 'Bishop', backgroundColor: '#ffc94a', textColor: 'dark' },
  { min: 50, piece: '♞', name: 'Knight', backgroundColor: '#f3e5c5', textColor: 'dark' },
  { min: 1, piece: '♟', name: 'Pawn', backgroundColor: '#ece7f6', textColor: 'dark' },
] as const;

/** The flair for a best floor and a streak of days, or null before the first floor. */
export function playerFlair(best: number, streak: number): PlayerFlair | null {
  const tier = FLAIR_PIECES.find((t) => best >= t.min);
  if (!tier) return null;
  const parts = [`${tier.piece} ${tier.name}`, `floor ${best}`];
  if (streak > 1) parts.push(`${streak}-day streak`);
  return { text: parts.join(' · '), backgroundColor: tier.backgroundColor, textColor: tier.textColor };
}
