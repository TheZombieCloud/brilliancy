// The Reddit build's game page (reddit/game.html): the same game as src/main.ts, with the
// server behind it (see services.ts). Opened full size from the post in the feed.
import '../styles.css';
import { telemetry } from '@devvit/analytics/client/reddit';
import { App } from '../app.ts';
import { redditServices } from './services.ts';

const root = document.getElementById('app');
if (root) {
  redditServices().then((services) => {
    new App(root, services);
    void telemetry.appReady().catch(() => undefined);
  });
}
