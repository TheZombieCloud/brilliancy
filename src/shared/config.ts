// Every tunable number in the game lives here, so balance can change without touching logic.
// This file is shared by the client, the tests and the offline pipeline (Node imports it
// directly), so it must stay free of browser APIs.

export type BandId = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type RarityId = 'hidden' | 'rare' | 'common';
/**
 * What a move is called. The bands, plus a best move that few find ("great", "brilliant"),
 * plus a missed win ("miss"): see SCORING.missedWin.
 */
export type GradeId = 'brilliant' | 'great' | 'miss' | BandId;

export interface Band {
  id: BandId;
  /** Upper bound on win-probability points given up versus the best move. */
  maxLoss: number;
  /** Floors earned for quality alone (negative: floors that crumble). */
  floors: number;
  /** The most bonus floors rarity may add in this band. Infinity: no limit. */
  bonusCap: number;
}

export const SCORING = {
  /**
   * QUALITY COMES FIRST, and is measured the same way in every position: by how much
   * winning chance the move gives up against the best move there. These are the floors
   * each band starts from (a best move can earn more: see `lead` below).
   *
   * The best band has no limit on what rarity can add. The weaker bands do, and the limit
   * has to be less than the gap to the band above them: a rarer move can never outscore a
   * stronger one. (tests/scoring.test.ts enforces that for whatever numbers are put here.)
   * The top three are 3 floors apart so that a rare excellent or good move can earn 2.
   *
   * Changing these changes how fast every player builds, so the storm has to be set again
   * to match (see STORM.growth, and dev/balance.mjs to measure it).
   */
  bands: [
    { id: 'best', maxLoss: 1.0, floors: 8, bonusCap: Infinity },
    { id: 'excellent', maxLoss: 2.5, floors: 5, bonusCap: 2 },
    { id: 'good', maxLoss: 5.0, floors: 2, bonusCap: 2 },
    { id: 'inaccuracy', maxLoss: 10, floors: 1, bonusCap: 0 },
    { id: 'mistake', maxLoss: 20, floors: 0, bonusCap: 0 },
    { id: 'blunder', maxLoss: Infinity, floors: -2, bonusCap: 0 },
  ] as Band[],

  /**
   * A BEST MOVE IS WORTH MORE WHEN NOTHING ELSE COMES CLOSE. This is still quality, and
   * it is measured on the same scale as the bands: by the winning chance the next best
   * move gives up. More than `firstAt` points earns one extra floor, and one more each
   * time that gap doubles:
   *   over 5 → +1,  over 10 → +2,  over 20 → +3,  over 40 → +4,  over 80 → +5.
   * With the bands above, those first rungs read: the next best move is an inaccuracy,
   * a mistake, a blunder. No cap is set. The ladder ends by itself, because there are
   * only 100 points of winning chance to give up.
   */
  lead: {
    /** The next best move has to give up more than this for the first extra floor. */
    firstAt: 5.0,
  },

  /**
   * RARITY COMES SECOND, and has no ceiling. It is a ladder: the first rung is reached
   * when no more than 1 player in 4 finds the move, and another each time that share
   * halves. Every rung is worth `floorsPerRung` floors:
   *   1 in 4 → +2,  1 in 8 → +4,  1 in 16 → +6,  1 in 32 → +8,  … for as long as it goes.
   * So a best move that 1 player in 32 finds is worth twice a best move everyone finds.
   *
   * It is one rule for every position, and counting halvings is what keeps it fair with
   * no cap: twice as rare is always worth exactly one more rung, so a freak number adds
   * a rung or two, not a whole tower.
   *
   * A weaker move gets rarity only up to its band's `bonusCap`, however many rungs it
   * reaches, so it can never pass a stronger one. To give rare weaker moves more, the
   * bands themselves have to move further apart.
   */
  rarity: {
    /** The share of players at which the first rung is reached. */
    firstAt: 0.25,
    /** Bonus floors for every rung. */
    floorsPerRung: 2,
    /** Shares smaller than this are not told apart: the numbers are not that fine. */
    smallestShare: 0.0005,
    /** Rungs that make a best move a great find, and a brilliancy. */
    greatFrom: 1,
    brilliantFrom: 3,
  },

  /**
   * A MISSED WIN IS NOT A BLUNDER. A move in the last band gives up more than 20 points of
   * winning chance. But if it still leaves the player with `keeps` points or more (level
   * or better), nothing was thrown away: a win was there and they did not find it. About
   * one blunder in five as players choose them was of this kind, and the sound move that
   * misses a hidden win is what the hard positions are full of. It is called what it is,
   * and it costs what the band named in `costsAs` costs: its floors, and the storm's
   * reaction (STORM.reactions.miss has to say the same as that band's).
   *
   * In any one position this never puts a worse move ahead of a better one: the more a
   * move gives up, the less it keeps.
   */
  missedWin: {
    /** Winning chance (0–100) the player still has after the move. 50 is a level game. */
    keeps: 50,
    costsAs: 'mistake' as BandId,
  },

  /** A move this good or better counts as "strong" in the hint above the board. */
  strongMaxLoss: 5.0,

  /**
   * How many imaginary players the model's estimate is worth once real answers arrive:
   * share = (players who chose it + weight × estimate) / (all players + weight).
   */
  crowdPriorWeight: 30,
};

export const STORM = {
  /** Floors the rook starts with, and where the storm starts. */
  startHeight: 10,
  startStorm: 0,
  /** Seconds at the very start before the storm begins to climb. */
  grace: 2.5,
  /**
   * THE STORM'S OWN PACE, in floors per second. It goes by how high the rook stands, not
   * by the clock: `baseSpeed` at the start, and every floor the rook has gained since
   * multiplies it by `growth`. So the same floor means the same storm for every player,
   * however long they took to get there: gentle low down, merciless high up. There is no
   * top speed, because there is no top floor.
   *
   * The growth is compound on purpose. Players differ in how fast they build by ratios
   * (one is twice as quick as another), and a run ends about where the storm's pace
   * overtakes the player's. A pace that doubles every so many floors turns those ratios
   * into even steps of floors, so the floors players finish on come out as a bell curve
   * instead of a heap at the bottom with a long tail.
   *
   * These two numbers place that bell: a smaller `growth` moves the middle up and spreads
   * the scores out; a smaller `baseSpeed` moves the middle up and makes the first minute
   * gentler. They are set for a middle player to finish near floor 90 after about two and
   * a half minutes, with two players in three between 57 and 125. That was measured on a
   * made-up crowd (dev/balance.mjs), so measure again once real players have been through.
   *
   * The growth goes with the size of the moves. When a best move went from 6 floors to 8,
   * 1.026 became 1.022: per move the storm gains about what it did, and a run lasts as
   * long and takes as many moves as before. Only the floor numbers are bigger. When a
   * missed win stopped costing what a blunder costs and the bank took its scores from a
   * deeper search, runs came out about a second longer, and 1.022 became 1.0224.
   */
  baseSpeed: 0.1,
  growth: 1.0224,
  /**
   * THE OPENING. While the first `easeMoves` moves of a run are played the storm goes at
   * `easePace` of its own pace (and a bad move hands it seconds at that reduced pace). It
   * is what lets someone new get a few positions in before the storm means it: without it
   * about one beginner in five was out before their sixth move.
   */
  easeMoves: 5,
  easePace: 0.5,
  /**
   * THE LEASH. The storm is never left far behind for long: for every floor the rook is
   * more than `leash` floors clear, it climbs `sprint` floors a second faster. So a lead
   * drains by half about every ln 2 / sprint seconds (4.6 s as set), on top of the storm's
   * own climbing.
   *
   * It is gentle on purpose. A good move has to buy something: the lead it builds lasts
   * through the next think and a little of it is still there for the move after, so a run
   * of good moves keeps the pawns a few floors further off. A hard pull (0.5 was tried)
   * took the whole lead back within four seconds, which read as punishing good moves.
   * With no pull at all, leads of 20 to 45 floors build up while the storm is still slow,
   * the pawns are out of the picture for most of the run, and nothing is at stake until
   * late. (The scene shows up to 16 floors below the top.)
   */
  leash: 9,
  sprint: 0.15,
  /** The storm never stops; while a move is being judged it only slows to this fraction. */
  feedbackFactor: 0.3,
  /**
   * Reactions to the move just played, good and bad, and both counted in seconds: with a
   * leash on the storm, time is what a move can give or take.
   *
   * `slowFor` / `slowTo`: a rare best move dazes the storm. For that many seconds of the
   * player's next think (the clock does not run while the verdict is up) it climbs at
   * that fraction of its speed, sprint included. `knockback` is the shove that goes with
   * it, in floors: the leash takes those back soon enough.
   *
   * `lunge`: a bad move hands the storm that many seconds. It jumps as far as it climbs
   * in that long at its own pace of the moment, so the same mistake costs little low
   * down, where the storm is slow, and a lot high up.
   */
  reactions: {
    brilliant: { knockback: 4, slowFor: 4.0, slowTo: 0.25, lunge: 0 },
    great: { knockback: 1, slowFor: 2.0, slowTo: 0.5, lunge: 0 },
    best: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 0 },
    excellent: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 0 },
    good: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 0 },
    inaccuracy: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 0 },
    mistake: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 2 },
    // A missed win costs what a mistake costs (SCORING.missedWin).
    miss: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 2 },
    blunder: { knockback: 0, slowFor: 0, slowTo: 1, lunge: 4 },
  } as Record<GradeId, { knockback: number; slowFor: number; slowTo: number; lunge: number }>,
  /** A shove never puts the storm further below the rook's top than this. */
  maxGapAfterKnockback: 30,
};

export const RUN = {
  /**
   * Which tiers the Nth position is drawn from (weights for tiers 1–4; tier 1 is the
   * easiest). The last row applies to every later position. The first positions are all
   * from the easiest tier, and the hardest tier does not turn up before the 17th.
   */
  schedule: [
    { until: 5, weights: [1, 0, 0, 0] },
    { until: 10, weights: [0.6, 0.4, 0, 0] },
    { until: 16, weights: [0.3, 0.5, 0.2, 0] },
    { until: 24, weights: [0.1, 0.4, 0.4, 0.1] },
    { until: Infinity, weights: [0.05, 0.25, 0.4, 0.3] },
  ],
  /** Day 1 of the daily climb (UTC). */
  dailyEpoch: '2026-12-08',
};

/** How long the judgement is shown before the next position, in seconds. */
export const FEEDBACK_SECONDS: Record<GradeId, number> = {
  brilliant: 2.7,
  great: 2.0,
  best: 1.45,
  excellent: 1.3,
  good: 1.2,
  inaccuracy: 1.35,
  mistake: 1.7,
  miss: 1.7,
  blunder: 2.0,
};
