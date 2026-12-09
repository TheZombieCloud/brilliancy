// The user flair the game gives a player in the community. A Reddit flair is one line, so
// it carries one title: the rarest thing the player has done, in its own colours, then
// their best floor. Pure, so it can be tested.

export interface PlayerFlair {
  text: string;
  backgroundColor: string;
  textColor: 'dark' | 'light';
}

/** A place in the top three of a daily climb: worn for the day after it. */
export interface Podium {
  rank: number;
  number: number;
}

/** What is kept about a player, for their flair. */
export interface FlairStats {
  /** Best counted floor on any climb. */
  best: number;
  /** Days in a row on the daily climb. */
  streak: number;
  /** Their place in yesterday's daily climb, if they were in the top three. */
  podium?: Podium | null;
  /** Daily climbs they finished first on. */
  wins?: number;
  /** Brilliant moves, on counted runs. */
  gems?: number;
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

interface Title {
  text: string;
  backgroundColor: string;
  textColor: 'dark' | 'light';
  /** A title about the streak already says it: no "· 7-day streak" after it. */
  streak?: boolean;
}

/**
 * The titles, rarest first: the first one a player has is the one they wear. Yesterday's
 * top three come before everything, as that is only worn for a day.
 */
const TITLES: ((s: Required<FlairStats>) => Title | null)[] = [
  (s) => (s.podium?.rank === 1 ? { text: `♔ Champion of No. ${s.podium.number}`, backgroundColor: '#e8a317', textColor: 'dark' } : null),
  (s) =>
    s.podium && s.podium.rank <= 3
      ? {
          text: `#${s.podium.rank} on No. ${s.podium.number}`,
          backgroundColor: s.podium.rank === 2 ? '#c4c9d8' : '#b8733a',
          textColor: s.podium.rank === 2 ? 'dark' : 'light',
        }
      : null,
  (s) => (s.wins >= 3 ? { text: `♔ Grandmaster, ${s.wins} wins`, backgroundColor: '#7a1f3d', textColor: 'light' } : null),
  (s) => (s.best >= 300 ? { text: '⚡ Stormbreaker', backgroundColor: '#0e2a4a', textColor: 'light' } : null),
  (s) => (s.streak >= 30 ? { text: `${s.streak} days, never missed`, backgroundColor: '#14532d', textColor: 'light', streak: true } : null),
  (s) => (s.gems >= 25 ? { text: '!! Brilliant mind', backgroundColor: '#0f766e', textColor: 'light' } : null),
  (s) => (s.wins >= 1 ? { text: `♔ Daily winner${s.wins > 1 ? ` ×${s.wins}` : ''}`, backgroundColor: '#f5d77a', textColor: 'dark' } : null),
  (s) => (s.streak >= 7 ? { text: `${s.streak}-day streak`, backgroundColor: '#2f6f4e', textColor: 'light', streak: true } : null),
  (s) => (s.gems >= 5 ? { text: '!! Brilliancy hunter', backgroundColor: '#5eead4', textColor: 'dark' } : null),
];

/** The flair for what a player has done, or null before their first floor. */
export function playerFlair(stats: FlairStats): PlayerFlair | null {
  const s: Required<FlairStats> = { podium: null, wins: 0, gems: 0, ...stats };
  const tier = FLAIR_PIECES.find((t) => s.best >= t.min);
  if (!tier) return null;
  let title: Title | null = null;
  for (const rule of TITLES) if ((title = rule(s))) break;
  const parts = title ? [title.text, `floor ${s.best}`] : [`${tier.piece} ${tier.name}`, `floor ${s.best}`];
  if (s.streak > 1 && !title?.streak) parts.push(`${s.streak}-day streak`);
  const look = title ?? tier;
  return { text: parts.join(' · '), backgroundColor: look.backgroundColor, textColor: look.textColor };
}
