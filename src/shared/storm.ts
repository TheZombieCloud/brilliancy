// The pawn storm's pace. Pure functions, shared by the game and the balance simulator.
import { STORM } from './config.ts';

/**
 * The storm's own pace with the rook at a height, in floors per second: what it climbs
 * at while the rook is no further ahead than the leash. Every floor the rook has gained
 * multiplies it, with no top speed.
 * @param moves moves played so far in the run: while the first few are played the storm
 *              goes easy. Left out, the opening is taken to be over.
 */
export function stormPace(height: number, moves = Infinity): number {
  const pace = STORM.baseSpeed * STORM.growth ** Math.max(0, height - STORM.startHeight);
  return moves < STORM.easeMoves ? pace * STORM.easePace : pace;
}

/**
 * Floors per second the storm climbs right now.
 * @param activeSeconds seconds of play so far (only the wait at the very start goes by the clock)
 * @param height        floors in the rook: the higher it stands, the faster the storm
 * @param gap           floors between the storm's crest and the top of the rook
 * @param moves         moves played so far (see stormPace)
 */
export function stormSpeed(activeSeconds: number, height: number, gap: number, moves = Infinity): number {
  if (activeSeconds < STORM.grace) return 0;
  // Its own pace, and a sprint on top for as long as the rook is further clear than the
  // leash: it is never out of the picture for more than a few seconds.
  return stormPace(height, moves) + STORM.sprint * Math.max(0, gap - STORM.leash);
}

/**
 * Storm height after a knockback. The blow does not throw the pawns further below the top
 * of the rook than the configured limit, but it never moves them up either: a lead the
 * player has built with floors is theirs to keep.
 */
export function knockedBack(storm: number, towerHeight: number, floors: number): number {
  const limit = towerHeight - STORM.maxGapAfterKnockback;
  return Math.max(0, Math.min(storm, Math.max(storm - floors, limit)));
}
