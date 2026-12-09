// The demo has no server, so today's climb would have nobody else on it: no place to show,
// no king up ahead to catch, nothing on the list of scores. Here bots stand in for the
// other players. Every one of them is named as a bot, and the list of scores says that is
// what they are. A build with real players does not use this (see src/main.ts).
import { STORM } from '../shared/config.ts';
import { BODIES, CAPES, CROWNS, FLOURISHES } from '../shared/look.ts';
import { seededRandom } from '../shared/rng.ts';
import { routeFor } from '../shared/run.ts';
import type { Score } from '../shared/standing.ts';
import type { Services } from './services.ts';

const NAMES = [
  'Rookbot',
  'Pawnbot',
  'Knightbot',
  'Bishopbot',
  'Queenbot',
  'Castlebot',
  'Gambitbot',
  'Forkbot',
  'Pinbot',
  'Skewerbot',
  'Tempobot',
  'Checkbot',
  'Matebot',
  'Luftbot',
  'Blunderbot',
  'Zugzwangbot',
  'Endgamebot',
  'Openingbot',
  'Promobot',
  'Sacbot',
  'Tacticbot',
  'Fianchettobot',
  'Stalematebot',
  'Outpostbot',
  'Batterybot',
  'Zwischenbot',
  'Drawbot',
  'Clockbot',
  'Decoybot',
  'Blockadebot',
];

/**
 * Where a crowd finishes, going by `npm run balance`: a bell around this floor, with this
 * many floors to a standard deviation. Keep in step with "How hard it is" in DEVELOPMENT.md.
 */
const MIDDLE = 89;
const SPREAD = 34;

/** The bots' scores on a climb: the same ones every time for the same climb. */
export function botScores(seed: string, count = NAMES.length): Score[] {
  const rand = seededRandom(`bots:${seed}`);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(rand() * from.length)];
  const scores: Score[] = [];
  for (let i = 0; i < count; i++) {
    // Three dice make a fair bell.
    const bell = (rand() + rand() + rand() - 1.5) / 0.5;
    scores.push({
      name: NAMES[i % NAMES.length] + (i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ''),
      floor: Math.max(STORM.startHeight, Math.round(MIDDLE + SPREAD * bell)),
      look: { body: pick(BODIES), cape: pick(CAPES), crown: pick(CROWNS), flourish: pick(FLOURISHES) },
    });
  }
  return scores;
}

/**
 * The same services with bots on every daily climb. A climb of the player's own stays
 * empty: nobody else has played that one, here or anywhere.
 */
export function withBots(services: Services): Services {
  return {
    ...services,
    standIns: true,
    board: async (seed: string): Promise<Score[]> => (routeFor(seed)?.kind === 'daily' ? botScores(seed) : []),
  };
}
