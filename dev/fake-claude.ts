// Development only. Stands in for the page runtime a Claude artifact has, so the part of
// the game that keeps each run's moves there (src/game/runlog.ts) can be tried on this
// machine. Not part of any build.
//
//   ?keep=fake                 a store that works. What it holds is in memory only: read
//                              it in the console as `fakeDb` (a Map of path -> record).
//   ?keep=fake&keepslow=800    every call takes that many milliseconds
//   ?keep=fake&keepfail=unavailable   every write is refused with that code
//                              (invalid_argument is one that is never tried again)
//   ?keep=none                 a runtime with no store in it (as for someone signed out)

interface Refusal {
  code: string;
  message: string;
}

export function installFakeClaude(asked: URLSearchParams): void {
  const none = asked.get('keep') === 'none';
  const slow = Number(asked.get('keepslow')) || 30;
  const fail = asked.get('keepfail');
  const docs = new Map<string, unknown>();
  const later = (): Promise<void> => new Promise((done) => setTimeout(done, slow));

  const db = {
    collection(path: string) {
      const depth = path.split('/').length;
      if (depth % 2 === 0) throw new TypeError(`"${path}" names a document, not a collection`);
      return {
        doc: (id: string) => ({
          async set(data: Record<string, unknown>): Promise<void> {
            await later();
            if (fail) throw { code: fail, message: 'refused (fake)' } satisfies Refusal;
            docs.set(`${path}/${id}`, JSON.parse(JSON.stringify(data)));
          },
          async delete(): Promise<void> {
            await later();
            docs.delete(`${path}/${id}`);
          },
        }),
        limit: (n: number) => ({
          async get(): Promise<{ docs: { id: string }[] }> {
            await later();
            const ids = [...docs.keys()]
              .filter((key) => key.startsWith(`${path}/`) && key.split('/').length === depth + 1)
              .map((key) => key.slice(path.length + 1))
              .sort()
              .slice(0, n);
            return { docs: ids.map((id) => ({ id })) };
          },
        }),
      };
    },
  };
  const user = { id: async (): Promise<string | null> => 'u_fake' };

  const page = window as unknown as { claude: unknown; fakeDb: Map<string, unknown> };
  page.claude = {
    async use(name: string): Promise<unknown> {
      await later();
      if (name === 'db') return none ? null : db;
      if (name === 'user') return user;
      return null;
    },
  };
  page.fakeDb = docs;
}
