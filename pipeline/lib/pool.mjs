// Runs tasks across several Node child processes. Each child keeps one engine alive.
import { fork } from 'node:child_process';

export function runPool({ workerFile, workerArgs = [], tasks, concurrency, onResult, label = 'pool', timeoutMs = 180000 }) {
  return new Promise((resolve) => {
    const queue = tasks.slice();
    const total = queue.length;
    let done = 0;
    let skipped = 0;
    let alive = 0;
    const started = Date.now();
    let lastLog = 0;

    function log(force) {
      const now = Date.now();
      if (!force && now - lastLog < 15000) return;
      lastLog = now;
      const rate = done / Math.max(1, (now - started) / 1000);
      const eta = rate > 0 ? Math.round((total - done - skipped) / rate) : 0;
      const note = skipped ? `  (${skipped} skipped)` : '';
      console.log(`[${label}] ${done}/${total}  ${rate.toFixed(2)}/s  eta ${Math.floor(eta / 60)}m${String(eta % 60).padStart(2, '0')}s${note}`);
    }

    function spawn() {
      const child = fork(workerFile, workerArgs, { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      alive++;
      let current = null;
      let watchdog = null;

      const next = () => {
        clearTimeout(watchdog);
        current = queue.shift() ?? null;
        if (!current) {
          child.send({ quit: true });
          return;
        }
        child.send({ task: current });
        // A search that never returns would stall the whole run: give up on that one
        // position, replace the worker, and carry on.
        watchdog = setTimeout(() => {
          console.log(`[${label}] position ${current?.id} took too long; skipping it`);
          skipped++;
          current = null;
          child.kill();
        }, timeoutMs);
      };

      child.on('message', (msg) => {
        if (msg.ready) return next();
        if (msg.result !== undefined) {
          done++;
          onResult(current, msg.result);
          log(false);
          next();
        }
      });
      child.on('exit', (code) => {
        clearTimeout(watchdog);
        alive--;
        if (current && code !== 0) {
          // The child died mid-task: put the task back.
          queue.unshift(current);
          current = null;
          console.log(`[${label}] worker exited with code ${code}; restarting`);
        }
        if (queue.length > 0) {
          spawn();
          return;
        }
        if (alive === 0) {
          log(true);
          resolve();
        }
      });
    }

    if (total === 0) return resolve();
    for (let i = 0; i < Math.min(concurrency, total); i++) spawn();
  });
}
