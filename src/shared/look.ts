// How a player's king is turned out: what he is made of, his cape, his crown, and what he
// does when he passes somebody. It is saved with the player's progress and goes out with
// their score, so the players below them see it on the king they are chasing.
//
// Shared with a server, so no drawing here: only the names of the choices.

export const BODIES = ['ivory', 'boxwood', 'jade', 'frost', 'rosewood', 'ebony'] as const;
export const CAPES = ['rose', 'ember', 'saffron', 'moss', 'sea', 'sky'] as const;
export const CROWNS = ['cross', 'pearls', 'paper'] as const;
export const FLOURISHES = ['toast', 'twirl', 'wave', 'bow', 'toss'] as const;

export type BodyId = (typeof BODIES)[number];
export type CapeId = (typeof CAPES)[number];
export type CrownId = (typeof CROWNS)[number];
export type FlourishId = (typeof FLOURISHES)[number];

export interface Look {
  /** What the piece itself is turned from. */
  body: BodyId;
  cape: CapeId;
  crown: CrownId;
  /** What the king does when the run passes another player. */
  flourish: FlourishId;
}

export const DEFAULT_LOOK: Look = { body: 'ivory', cape: 'rose', crown: 'cross', flourish: 'toast' };

const oneOf = <T extends string>(choices: readonly T[], value: unknown, fallback: T): T =>
  choices.includes(value as T) ? (value as T) : fallback;

/**
 * A look as it comes out of storage or off a server. Anything missing or not known (a
 * choice from a newer version, say, or a look saved before there were bodies to choose)
 * falls back to the plain king.
 */
export function readLook(value: unknown): Look {
  const given = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof Look, unknown>>;
  return {
    body: oneOf(BODIES, given.body, DEFAULT_LOOK.body),
    cape: oneOf(CAPES, given.cape, DEFAULT_LOOK.cape),
    crown: oneOf(CROWNS, given.crown, DEFAULT_LOOK.crown),
    flourish: oneOf(FLOURISHES, given.flourish, DEFAULT_LOOK.flourish),
  };
}
