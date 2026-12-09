import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * `vite build --mode artifact` (npm run build:artifact) makes the copy that is published
 * as a Claude artifact. It goes to artifact/, leaves out climb links (see src/main.ts),
 * and its page carries the short description an artifact has to have, straight after the
 * title. Anyone who can open the artifact can read it: keep it to what the page shows.
 */
const ABOUT =
  'Brilliancy is a chess game. Each position comes from a real game, and every move you play adds floors to a rook tower ' +
  'while a storm of pawns climbs after it; the run ends when they reach the king on top. Tap a piece, then a square: ' +
  'the better the move and the fewer players who find it, the more floors it builds. A hand-drawn night scene above a ' +
  'purple board, made for phones. Also a chess puzzle game, a tower climber, an endless arcade climb.';

const artifactPage = (): Plugin => ({
  name: 'artifact-page',
  transformIndexHtml: (html) => html.replace('</title>', `</title>\n    <meta name="claude:search" content="${ABOUT}" />`),
});

/**
 * `npm run dev` has no Reddit behind it, so this answers the post in the feed
 * (dev/card.html) in the server's place: today's climb and its first position, worked out
 * as server/index.ts does it. The counts are made up. On dev/card.html, `?day=2026-12-09`
 * gives that day's climb, `?players=0` a climb nobody has played, `?mine=87` one the player
 * has played, and `?fail` no answer at all, to see the card without one.
 */
const cardStub = (): Plugin => ({
  name: 'card-stub',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/api/card', (req, res, next) => {
      const asked = req.headers.referer ?? '';
      if (/[?&]fail\b/.test(asked)) {
        res.statusCode = 503;
        res.end();
        return;
      }
      const day = /[?&]day=(\d{4}-\d{2}-\d{2})\b/.exec(asked)?.[1];
      const players = Number(/[?&]players=(\d+)/.exec(asked)?.[1] ?? 12);
      const mine = /[?&]mine=(\d+)/.exec(asked)?.[1];
      Promise.all([server.ssrLoadModule('/server/first.ts'), server.ssrLoadModule('/src/shared/run.ts')])
        .then(([first, run]) => {
          const route = run.dailyRoute(day ? new Date(day) : new Date());
          const counts = { players, top: players ? 143 : 0, mine: mine ? Number(mine) : null };
          const names = ['knightowl', 'Pawnstorm_Petra', 'quietrook'];
          // (A stand-in picture for an avatar: on Reddit these are the players' own snoos.)
          const face = (bg: string) =>
            'data:image/svg+xml,' +
            encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 60"><rect width="40" height="60" fill="${bg}"/><ellipse cx="20" cy="16" rx="12" ry="10" fill="#fff"/><circle cx="15" cy="16" r="2.2" fill="#ff4500"/><circle cx="25" cy="16" r="2.2" fill="#ff4500"/><ellipse cx="20" cy="40" rx="11" ry="14" fill="#fff"/></svg>`);
          const pictures = [face('#7dd3fc'), undefined, face('#fca5a5')];
          const leaders = names.slice(0, players).map((name, i) => ({ name, floor: [143, 121, 97][i], avatar: pictures[i] }));
          const answer = { seed: route.seed, kind: route.kind, number: route.number, by: null, ...counts, first: first.firstPosition(route.seed), leaders };
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(answer));
        })
        .catch(next);
    });
  },
});

// Relative base so the built files work from any path — including inside a Reddit
// (Devvit) web view, where the app is not served from the site root.
export default defineConfig(({ mode }) => ({
  base: './',
  server: { host: true, port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500, outDir: mode === 'artifact' ? 'artifact' : 'dist' },
  plugins: mode === 'artifact' ? [artifactPage()] : [cardStub()],
  test: { include: ['tests/**/*.test.ts'] },
}));
