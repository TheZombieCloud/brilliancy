// Development only: made-up players to stand among, so the place readout, the tag on the
// tower and the results have something to show. `?rivals=30` on the address turns it on
// (see src/main.ts). None of this is in a build.
import type { Services } from '../src/game/services.ts';
import { STORM } from '../src/shared/config.ts';
import { BODIES, CAPES, CROWNS, FLOURISHES } from '../src/shared/look.ts';
import { seededRandom } from '../src/shared/rng.ts';
import type { Score } from '../src/shared/standing.ts';

const NAMES = [
  'ana',
  'bo',
  'tomek',
  'rookie_mistake',
  'e4_enjoyer',
  'Knightmare_on_f3',
  'pawnstar',
  'zugzwang99',
  'mira',
  'old_benoni',
  'luft',
  'hanging_piece_haver',
];

export function withRivals(services: Services, count: number): Services {
  return {
    ...services,
    // The same made-up field every time for the same climb.
    board: async (seed: string): Promise<Score[]> => {
      const rand = seededRandom(`rivals:${seed}`);
      const scores: Score[] = [];
      for (let i = 0; i < count; i++) {
        const name = NAMES[i % NAMES.length] + (i >= NAMES.length ? String(i) : '');
        const pick = <T>(from: readonly T[]): T => from[Math.floor(rand() * from.length)];
        // Spread the way dev/balance.mjs says a crowd finishes: a bell around floor 90,
        // 34 floors to a standard deviation (three dice make a fair bell).
        const bell = (rand() + rand() + rand() - 1.5) / 0.5;
        scores.push({
          name,
          floor: Math.max(STORM.startHeight, Math.round(90 + 34 * bell)),
          look: { body: pick(BODIES), cape: pick(CAPES), crown: pick(CROWNS), flourish: pick(FLOURISHES) },
        });
      }
      return scores;
    },
  };
}
