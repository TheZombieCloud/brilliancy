// Collects the notices that have to travel with the built game (the pieces, chess.js, the
// fonts) into public/licences.txt, which Vite copies into dist/ as it is.
//
// usage: node scripts/make-licences.mjs      (npm run build runs it first)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n').trim();

// The notice for the pieces is kept in one place: the quoted block in CREDITS.md.
const pieces = read('CREDITS.md')
  .split('\n')
  .filter((line) => line.startsWith('>'))
  .map((line) => line.replace(/^> ?/, ''))
  .join('\n')
  .trim();
if (!pieces.startsWith('Copyright (c) Colin M.L. Burnett')) throw new Error('the notice for the pieces is missing from CREDITS.md');

const notices = [
  ['Chess pieces by Colin M.L. Burnett (BSD 3-clause)', pieces],
  ['chess.js by Jeff Hlywa (BSD 2-clause)', read('node_modules/chess.js/LICENSE')],
  ['Fraunces (SIL Open Font Licence 1.1)', read('src/assets/fonts/Fraunces-LICENSE.txt')],
  ['Outfit (SIL Open Font Licence 1.1)', read('src/assets/fonts/Outfit-LICENSE.txt')],
];

const rule = '='.repeat(72);
const text = [
  'Brilliancy includes work by other people, under these terms.',
  ...notices.map(([title, body]) => `${rule}\n${title}\n${rule}\n\n${body}`),
  `${rule}\n\nThe positions come from games in the Lichess open database (CC0).\nThe thunder is "Thunder #1" by Joseph Sardin, from bigsoundbank.com (CC0).`,
].join('\n\n');

mkdirSync(path.join(root, 'public'), { recursive: true });
writeFileSync(path.join(root, 'public', 'licences.txt'), `${text}\n`);
console.log(`public/licences.txt: ${notices.length} notices, ${text.length} characters`);
