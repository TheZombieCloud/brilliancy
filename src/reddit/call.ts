// One request to the server (server/index.ts). Its own file so the post in the feed can use
// it without loading the game.
/** The run's journey (Devvit Journeys), sent along so the server can add to it. Set by services.ts. */
export const journey = { id: (): string | undefined => undefined };

export async function call<T>(path: string, body?: unknown): Promise<T> {
  const id = journey.id();
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(id ? { 'x-devvit-journey-id': id } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
