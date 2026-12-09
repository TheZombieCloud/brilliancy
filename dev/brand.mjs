// Saves the pictures for the listing and the community, with headless Chrome, while
// `npm run dev` runs:
//   node dev/brand.mjs                  all of them
//   node dev/brand.mjs avatar banner    only the ones named (banner, card, backdrop, icon, avatar)
// The icon is drawn by hand in marketing/icon.svg and is only turned into pictures here:
// icon.png (1024 x 1024 in 256 colours, copied to assets/icon.png, which devvit.json names)
// and the community's avatar.png (300 x 300, the size Reddit's help page asks for).
// The rest are drawn by the game's scene (dev/brand.html): banner.png (2680 x 320),
// card.png (1500 x 1000) and backdrop.png.
//
// Reddit refuses heavy pictures: `devvit upload` stops if the app's icon is over 500 KB, and
// the community settings would not save the icon at 616 KB or the banner at 1 MB (they did
// save Knockout's banner, a PNG of this size at 12 KB). So the icon is cut down to 256
// colours (175 KB), and the banner is drawn without the paper grain and cut down to 64
// colours (90 KB). Both need ffmpeg.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
if (!chrome) throw new Error('No Chrome found: set CHROME_PATH');

const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.includes(name);

/** A picture of a page, w x h css pixels. The file's ending picks the format (png, jpg, webp). */
function shot(file, url, w, h, scale = 1, wait = 0) {
  const args = ['--headless=new', '--hide-scrollbars', `--force-device-scale-factor=${scale}`, `--window-size=${w},${h}`];
  if (wait) args.push(`--virtual-time-budget=${wait}`);
  execFileSync(chrome, [...args, `--screenshot=${file}`, url]);
}

const scene = (name) => `http://localhost:5173/dev/brand.html?shot=${name}`;
const icon = pathToFileURL(`${root}marketing/icon.svg`).href;
const wrote = (file) => console.log(`wrote ${file}`);

mkdirSync(`${root}marketing`, { recursive: true });
mkdirSync(`${root}assets`, { recursive: true });

/** Saves a PNG in at most `colours` colours, which makes it far lighter. */
function fewerColours(from, to, colours, dither) {
  const filter = `split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=single:reserve_transparent=0[p];[b][p]paletteuse=dither=${dither}`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', from, '-vf', filter, '-compression_level', '9', '-pred', 'none', to]);
}

if (wanted('banner')) {
  const full = join(tmpdir(), 'brilliancy-banner.png');
  shot(full, scene('banner'), 1340, 160, 2, 6000);
  fewerColours(full, `${root}marketing/banner.png`, 64, 'none');
  wrote('marketing/banner.png');
}
if (wanted('card')) {
  shot(`${root}marketing/card.png`, scene('card'), 750, 500, 2, 6000);
  wrote('marketing/card.png');
}
if (wanted('backdrop')) {
  shot(`${root}marketing/backdrop.png`, scene('backdrop'), 750, 500, 2, 6000);
  wrote('marketing/backdrop.png');
}
if (wanted('icon')) {
  const full = join(tmpdir(), 'brilliancy-icon.png');
  shot(full, icon, 1024, 1024);
  fewerColours(full, `${root}marketing/icon.png`, 256, 'sierra2_4a');
  copyFileSync(`${root}marketing/icon.png`, `${root}assets/icon.png`);
  wrote('marketing/icon.png and assets/icon.png');
}
if (wanted('avatar')) {
  // Chrome's window cannot be as narrow as 300, so a page holds the icon at that size.
  const page = join(tmpdir(), 'brilliancy-avatar.html');
  writeFileSync(page, `<!doctype html><body style="margin:0"><img src="${icon}" style="display:block;width:300px;height:300px"></body>`);
  shot(`${root}marketing/avatar.png`, pathToFileURL(page).href, 300, 300);
  wrote('marketing/avatar.png');
}
