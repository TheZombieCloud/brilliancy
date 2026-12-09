// The Reddit (Devvit) build: `npm run build:reddit` makes dist-reddit/client (the post in
// the feed and the game page) and dist-reddit/server (one file Reddit runs). devvit.json
// points at both.
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) =>
  mode === 'server'
    ? {
        build: {
          ssr: here('server/index.ts'),
          copyPublicDir: false,
          outDir: here('dist-reddit/server'),
          emptyOutDir: true,
          target: 'node22',
          minify: true,
          commonjsOptions: { ignoreDynamicRequires: true },
          rollupOptions: {
            external: [...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
            // One file, as Devvit's own build makes it (@devvit/start).
            output: { format: 'cjs', entryFileNames: 'index.cjs', codeSplitting: false },
          },
        },
        ssr: { noExternal: true, target: 'node' },
      }
    : {
        root: here('reddit'),
        publicDir: here('public'),
        base: './',
        build: {
          outDir: here('dist-reddit/client'),
          emptyOutDir: true,
          target: 'es2020',
          chunkSizeWarningLimit: 1500,
          rollupOptions: { input: { splash: here('reddit/splash.html'), game: here('reddit/game.html') } },
        },
      },
);
