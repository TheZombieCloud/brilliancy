import './styles.css';
import { installFakeClaude } from '../dev/fake-claude.ts';
import { withRivals } from '../dev/rivals.ts';
import { App } from './app.ts';
import { withBots } from './game/bots.ts';
import { claudeStore, RunKeeper } from './game/runlog.ts';
import { localServices } from './game/services.ts';

const root = document.getElementById('app');
if (root) {
  const asked = new URLSearchParams(location.search);
  // The artifact build (`npm run build:artifact`) is shown inside Claude. It has no address
  // of its own to hand out, so no climb links there. It does have a store of its own: the
  // moves of each run are kept in it, for the player to have looked at (see game/runlog.ts).
  const artifact = import.meta.env.MODE === 'artifact';
  let keeps = artifact;
  if (import.meta.env.DEV && asked.has('keep')) {
    // While developing: `?keep=fake` stands in for that store (see dev/fake-claude.ts).
    installFakeClaude(asked);
    keeps = true;
  }
  let services = localServices(!artifact, keeps ? new RunKeeper(claudeStore) : null);
  // The demo has nobody else playing it, so bots stand in on the daily climb (see game/bots.ts).
  if (artifact) services = withBots(services);
  if (import.meta.env.DEV) {
    // While developing: `?rivals=30` puts thirty made-up players on every climb, and
    // `?bots` the demo's bots on the daily one.
    const rivals = Number(asked.get('rivals'));
    if (rivals > 0) services = withRivals(services, Math.min(rivals, 5000));
    else if (asked.has('bots')) services = withBots(services);
  }
  const app = new App(root, services);
  // While developing: `game.debugPlay('brilliant')` in the console plays a move of that grade.
  if (import.meta.env.DEV) (window as unknown as { game: App }).game = app;
}
