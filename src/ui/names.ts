// What a climb and the people on it are called, in the few places they are named.
import type { Route } from '../shared/run.ts';
import type { Standing } from '../shared/standing.ts';

/** As much of a player's name as a small label has room for. */
export function shortName(name: string, max = 14): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/** "Daily climb #12", "ana's climb", "Climb k7m2qx". */
export function routeName(route: Route): string {
  if (route.kind === 'daily') return `Daily climb #${route.number}`;
  return route.by ? `${shortName(route.by, 16)}'s climb` : `Climb ${route.seed}`;
}

/** "#5 of 38" */
export function placeText(standing: Standing): string {
  return `#${standing.rank} of ${standing.players}`;
}
