// A run goes by the real clock, and nothing stops it. There is no pause button, and
// putting the game away is not one either: if frames stop coming for a while (another tab,
// a locked phone, a slow device), the storm climbed all the same.

/**
 * Play `seconds` of real time through the game in pieces no longer than `step`, for as
 * long as the run is still going. Returns the last piece, which is left for the frame
 * that is about to be drawn.
 *
 * Whatever is left over once a run has ended is dropped: nothing else in the game needs
 * to catch up on time it was not seen for.
 */
export function playThrough(seconds: number, step: number, running: () => boolean, tick: (dt: number) => void): number {
  let behind = Math.max(0, seconds);
  while (behind > step && running()) {
    tick(step);
    behind -= step;
  }
  return Math.min(behind, step);
}
