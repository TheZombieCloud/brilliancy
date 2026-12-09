# Brilliancy

A chess game for Reddit. You get a position from a real game. Your rook is a tower, and
every move adds floors to it. A storm of pawns climbs after you and never stops. The run
ends when they reach the top.

Moves are scored on how good they are first, and on how few people find them second.
Everyone on the same climb gets the same positions, so scores can be compared.

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm test           # 134 tests
npm run build      # type-checks, then writes dist/
npm run build:artifact   # the same game for a Claude artifact, in artifact/
```

Needs Node 22.18 or newer, because the pipeline scripts import the `.ts` rule files
directly. Built and tested on Node 26.

`dist/` is self-contained: fonts, pieces and positions are bundled, paths are relative,
and the game makes no network requests.

`artifact/` is the same game for showing as a Claude artifact. It differs in four ways.
Its page carries the short description an artifact has to have (in
[vite.config.ts](vite.config.ts)). It has no climb links: inside an artifact the page
has no address of its own to hand out, so a result is only ever copied as text
(`localServices(false)` in [src/main.ts](src/main.ts)). It keeps the moves of every run
(next paragraph). And today's climb has thirty bots on it, so there are scores to stand
among and kings to pass. Each is named as a bot ("Rookbot"), the list of scores says so,
and a copied result leaves the place out (`withBots` in
[src/game/bots.ts](src/game/bots.ts)). Real players need a server. To update a published
one, publish everything in `artifact/` and replace the old files, because the file names
change with every build.

**The artifact keeps each run's moves**, so a run can be checked afterwards against the
engine ([src/game/runlog.ts](src/game/runlog.ts)). After every move the run so far is
written to the artifact's own database, one document per run, at
`data/users/<player id>/run-<when it began>-<4 letters>`. That part of the database
belongs to whoever is playing: nobody else who opens the page can read it. A document
holds the climb's seed and, for each move, the position's id, the move, what it was
called, the winning chance it gave up, how many players choose it, the floors it earned,
the seconds it took, and how tall the rook was and how far below the pawns were. Nothing
about the player. The newest 60 runs are kept. The result screen says whether the run was
saved, and "Copy moves" copies the same record as text, for when it was not. The artifact
has to declare the `db` and `user` capabilities for this (it does); without them, or
outside Claude, nothing is kept and the game is the same.

## Scoring

All the numbers are in [src/shared/config.ts](src/shared/config.ts). The rule is in
[src/shared/scoring.ts](src/shared/scoring.ts), and
[tests/scoring.test.ts](tests/scoring.test.ts) checks it still holds if you change them.

**Quality first.** A move is measured by how much winning chance it gives up against the
best move in that position (Stockfish).

| Move       | Gives up (points of win chance) | Floors |
| ---------- | ------------------------------- | ------ |
| Best       | up to 1                         | +8 and up |
| Excellent  | up to 2.5                       | +5     |
| Good       | up to 5                         | +2     |
| Inaccuracy | up to 10                        | +1     |
| Mistake    | up to 20                        | 0      |
| Blunder    | more                            | −2     |

Because it is measured against the best move there, a best move starts from +8 in every
position, whether it wins a queen or only holds a draw.

**A missed win is not a blunder.** A move that gives up more than 20 but still leaves you
level or better (50% or more to win) is a missed win. It costs what a mistake costs: no
floors, and the pawns gain 2 seconds. The hard positions are full of these: the natural
move is sound, and a win was hiding beside it. The bank keeps the best move's winning
chance for every position (`w`), which is what tells the two apart. In any one position
this never puts a worse move ahead of a better one, because the more a move gives up, the
less it keeps (`SCORING.missedWin`).

**A bad move shows what it runs into.** After a mistake or a blunder the board draws the
opponent's answer in the move's colour, from their piece, with the move written on it
("Qg2#"). The review adds how it goes on: "then Rxh3 Ra5 b4". A missed win gets none,
because nothing punishes it: the move to look at is the best one, which is pointed at
anyway. The lines are in the bank (`r`, pipeline stage 7) and
[src/game/reveal.ts](src/game/reveal.ts) decides what is shown.

**A best move is worth more when it is the only good one.** Still quality, on the same
scale: what the next best move gives up.

| The next best move gives up | Bonus |
| --------------------------- | ----- |
| more than 5 (an inaccuracy) | +1    |
| more than 10 (a mistake)    | +2    |
| more than 20 (a blunder)    | +3    |
| more than 40                | +4    |
| more than 80                | +5    |

**Rarity second.** Only for how few players find the move:

| Found by | Bonus | Called                                              |
| -------- | ----- | --------------------------------------------------- |
| 1 in 4   | +2    | Great find (pawns at half speed for 2 seconds)      |
| 1 in 8   | +4    |                                                     |
| 1 in 16  | +6    | Brilliant (pawns at quarter speed for 4 seconds)    |
| 1 in 32  | +8    |                                                     |
| …        | +2    | each time it is twice as rare                       |

So a best move that 1 player in 32 finds is worth twice a best move everyone finds
(`floorsPerRung` sets how much a rung is worth). There is no cap on a best move.

A better move always beats a rarer worse one. A rare excellent or good move gets one rung,
+2, and no more: best, excellent and good are 3 floors apart, and the bonus has to stay
under that gap. (They were 2 apart at first, which left room for +1 only.) The other
bands get nothing for rarity.

Both ladders end by themselves. There are only 100 points of winning chance to give up,
and shares under 1 in 2000 are not told apart (`smallestShare`) because the estimate is
not that fine. So the most a move can be worth today is 8 + 5 + 18 = 31 floors. The most
any position in the bank pays is +26. In 8 positions out of 10 the best move pays more
than +8, and in 1 out of 5 it pays +16 or more.

**What keeps it fair**

- One rule for every position and every player. Nothing is tuned per position.
- Counting halvings, not raw odds: twice as rare is always one more rung, so a freak
  number is worth a rung or two, not a tower.
- The storm runs on the real clock. There is no pause, and hiding the tab or locking the
  phone does not stop it either: the time you were away is played through when you come
  back ([src/game/clock.ts](src/game/clock.ts)). A slow device gets the same seconds as a
  fast one.
- A climb is the same positions for everyone who plays it. Your counted run is saved from
  its first second and after every move, so reloading does not buy a second go.

## The pawns

The numbers are `STORM` in [src/shared/config.ts](src/shared/config.ts). The rule is in
[src/shared/storm.ts](src/shared/storm.ts) and [src/shared/climb.ts](src/shared/climb.ts).

- The rook starts 10 floors tall with the pawns at the bottom. They wait 2.5 seconds,
  then climb, and never stop.
- Their pace goes by how high the rook stands, not by the clock: 0.1 floors a second at
  the start, and 2.2% quicker for every floor built, which doubles it every 31 floors.
  There is no top speed.
- While the first 5 moves are played they go at half speed.
- They stay close, but a lead is yours for a while. For every floor the rook is more than
  9 clear of them they climb 0.15 floors a second faster, so about half of the extra is
  gone every 5 seconds. A good move buys a calmer next think, and a run of good moves
  keeps the pawns a few floors further off. (A hard pull was tried first. It took a lead
  back within four seconds, which read as punishing good moves.)
- The camera pulls back when a lead opens, and shows the pawns up to 16 floors down: a
  plain best move played with the pawns at their usual distance keeps them in the picture.
  On a phone held upright that made everything too small to see, because the scene is only
  a strip above the board. So there it closes in (`Scene.closeUp`, set in `App.layout`): it
  shows 6 floors under the top at most and as few as 3 when the pawns are near, and it draws
  the king 1.5 times life size. With a lead of more than about 7 floors the pawns are out of
  the picture (the tops of their storm clouds show until about 9), and the readout is what
  says how far down they are. A run starts with them 10 floors down, so it starts that way.
- While the verdict on a move is showing they slow to 30%.
- A mistake or a missed win hands them 2 seconds and a blunder 4: they jump as far as
  they climb in that time, at the pace they have up there. A bad move costs little low
  down and a lot high up.
- A great find or a brilliancy slows them for the first seconds of the next think.
- The run ends when they reach the top. The number in the corner and the picture agree:
  at 0 the pawns are on the king.

### How hard it is

Two numbers place the difficulty: `baseSpeed` and `growth`. A run ends about where the
pawns' pace overtakes the player's own. Because the pace grows by a percentage per floor,
the floors players finish on come out as a bell curve, not a heap at the bottom with a
long tail.

`node dev/balance.mjs` plays 4,800 runs by a made-up crowd and prints the spread. As set:

- the middle player finishes on floor 91 after 2:25, 16 or 17 moves in
- two players in three finish between 57 and 125
- fewer than 1 in 100 are out before their sixth move (about 1 in 12 of the weakest)
- on one climb the scores spread 33 floors (standard deviation), a little over half of it
  skill. One more best move from the middle passes 10% of the field, and of two players a
  clear step of skill apart the better one finishes higher 78% of the time

Nobody real has played yet. The crowd is a guess (skill as a bell curve, about 8 seconds
a move), and the middle moves with the guess: floor 79 for a weaker crowd
(`--shift -0.5`), 84 for a slower one (`--slow 1.4`), 71 for both. The bell shape holds
in all of them. Once there are real runs, measure again and move `baseSpeed` and
`growth` to put the middle back.

`growth` goes with what a move pays. When a best move went from +6 to +8 (and excellent
from +4 to +5), every player built about a quarter faster, and `growth` went from 1.026
to 1.022 to match. Run length (2:27 before, 2:25 after), moves played, early exits, the
bell and how often the pawns are in the picture all stayed where they were. Only the
floor numbers grew: the middle went from 71 to 89. The starting pace, the 9-floor leash
and the 0.15 pull did not need to change. Scaling everything up in step was tried too
(0.13 at the start, leash 11 or 12): it matched as well, but left the pawns further down
the picture.

It moved once more, from 1.022 to 1.0224. A missed win had stopped costing what a blunder
costs, and the bank had taken its scores from the deeper pass (stages 5 and 6 below).
Together they made runs about a second longer (2:26) and early exits a little rarer (5 in
1,000, from 6). The new growth put both back: 2:25 and 6 in 1,000, over 19,200 simulated
runs. The middle floor went from 89 to 91. `--bank old.json` measures another bank with
the same crowd, which is how the two were compared.

## Climbs

A climb is a seed ([src/shared/run.ts](src/shared/run.ts)). Everyone who plays it gets
the same positions in the same order, easy ones first (`RUN.schedule`).

- Today's climb is seeded by the UTC date. "New climb" deals a random one. A link with
  `?seed=<code>` opens that climb.
- A player's first run on a climb is the one that counts. After that they can play it as
  often as they like for practice. A practice run does not set a best.
- During a counted run the corner shows the player's place and how many floors the next
  player up is ahead ([src/shared/standing.ts](src/shared/standing.ts)). That player's
  king hangs beside the tower at the floor they reached, as a ghost in their colours.
- Passing someone is a moment of its own: the new place pops up, a chime plays, their
  king tumbles away and yours does his flourish.
- "Scores" on the title screen lists everybody's counted score on the climb, best first,
  with the player's own row marked ([src/ui/scores.ts](src/ui/scores.ts)). Before a first
  run the link says how many have played and the top floor. The place on the result
  screen opens the same list.
- "Your king" on the title screen picks a body colour, a cape, a crown and a flourish:
  a toast, a twirl, a wave, a bow or a toss of the crown
  ([src/shared/look.ts](src/shared/look.ts)). He tries each one on as it is picked. The
  look goes out with a counted score, so the players below see it on the ghost.

Without a server there is nobody else on a climb. The artifact build puts thirty bots on
today's climb, so the place, the ghost, the passing moment and the list of scores can be
seen there (see "Run it"). `dist/` has nobody. While developing, `?rivals=` and `?bots`
add some (below).

## Where things are

```
src/shared/    the rules: config, scoring, storm, climb, seeds, standing, the king's
               look. No browser APIs, so the client, the tests and the pipeline all use
               the same code.
src/game/      services (the server seam), the clock, frame pacing, what to reveal,
               the record of a run's moves, the demo's bots
src/scene/     the canvas: sky, tower, king, ghosts, storm, effects
src/board/     the chess board (DOM + SVG, chess.js for the rules)
src/ui/        menu, HUD, results, review, grades, the king sheet, the list of scores
src/audio/     sound, synthesised at runtime, except the thunder, which is a recording
               (src/assets/sounds/thunder.mp3). The output goes through a soft limiter and
               not a compressor: the browser's compressor took about 13 dB off the start
               of every short sound, which made the board sounds too quiet to hear. Nothing
               in it is a steady bed of noise: the wind that swelled as the pawns came
               near, and thunder rolling every few seconds, were heard as rain. The pawns
               are wooden steps now, and the storm's own lightning is heard at most once
               in 9 seconds. The recording is far-off thunder with next to nothing above
               300 Hz, which a phone's speaker cannot play, so a close clap is it played
               at three speeds at once (4.2x for the crack, 2.1x for the boom, 1.15x for
               the roll).
src/data/      positions.json: the position bank
pipeline/      offline scripts that make positions.json
tests/         vitest
dev/           frame.html: the game at several sizes side by side
               balance.mjs: plays whole runs for a made-up crowd, to tune the pawns
               rivals.ts: made-up players to stand among
               fake-claude.ts: stands in for a Claude artifact's database
               check-run.mjs: a recorded run against the engine, move by move
               king.html: every flourish and try-on of the king, frame by frame
```

## Positions

[src/data/positions.json](src/data/positions.json) holds 612 positions from Lichess games
(January 2013). Every legal move in each is already judged, so the game needs no engine.
Each climb draws from this bank in a seeded order, so with 612 positions the same ones
come round again across climbs. To get more, raise the numbers below and re-run.

What the pipeline needs in `tools/` (not in the repo, about 300 MB):

- `tools/games/lichess_2013-01.pgn.zst` from the
  [Lichess open database](https://database.lichess.org/) (the January 2013 standard file,
  renamed).
- `tools/maia3/maia3_simplified.onnx`, `all_moves_maia3.json` and
  `all_moves_maia3_reversed.json` from
  [CSSLab/maia-platform-frontend](https://github.com/CSSLab/maia-platform-frontend).

Stockfish comes from the `stockfish` npm package (WebAssembly), so there is nothing else
to install.

```
node pipeline/1-extract.mjs                       # 6000 candidate positions
node pipeline/2-evaluate.mjs screen               # every move, depth 10 (about 10 min)
node pipeline/3-rarity.mjs                        # Maia-3 at 1100 / 1500 / 1900 (about 3 min)
node pipeline/2-evaluate.mjs deep                 # the promising ones, depth 14 (about 45 min)
node pipeline/2-evaluate.mjs verify --limit=720   # top moves again, depth 18 (about 15 min). Repeat until it says "0 to do"
node pipeline/4-build.mjs --evals=deep --size=720 # writes src/data/positions.json
node pipeline/5-recheck.mjs                       # the bank's own positions again, deeper (about 1 h 30 min)
node pipeline/6-refresh.mjs --drop                # puts those scores into positions.json
node pipeline/7-replies.mjs                       # the opponent's answer to each bad move (about 5 min)
```

Times are with 9 workers on the desktop this was made on. Every stage can be stopped and
resumed.
`4-build.mjs --report` prints examples without writing. The build asks for 720 and keeps
629: the rest fail the tier quotas or the cap on only-move positions.

Stages 5 and 6 do not choose positions. They take the ones stage 4 chose and score every
legal move of each again from nothing: the moves near the top, and any move 5% of players
or more choose, at depth 20, the rest at depth 16. The calls players actually run into
sit close to the lines between grades, and that is where more depth changes an answer.
`6-refresh.mjs --report` prints what would change (how many moves change grade, which
positions change tier, which no longer have the shape of a puzzle) and writes nothing.
`6-refresh.mjs --scores=saved --report` checks the bank against the scores it was built
from instead. `--drop` leaves out the positions that no longer have the shape of a puzzle
on the deeper scores: 17 of the 629, which is why the bank holds 612. The bank that is
replaced is kept in `pipeline/work/`.

What the deeper pass found, over all 23,100 moves: 93.8% keep their grade, 5.9% move one
grade, and 63 moves (0.3%) move two or more. Of the blunders 99% stay blunders and none
comes out better than a mistake. Counted by how often each move is played, 82% keep their
grade: the moves people actually play sit near the lines. The best move is the same one
in 545 positions, and in 584 the old best move is still within a point of the top.

Stage 7 is for showing why a move was bad. It searches the position after every mistake
or blunder that at least 1 player in 500 makes (5,697 moves, 99% of the times such a move
is played) and keeps the opponent's best reply and the two moves after it (`r` in the
bank, 114 KB of its 431). A missed win gets none. A reply is only kept if the engine,
looking from there, sees the loss the bank states: within 10 points, or enough for the
same grade. Where depth 14 does not see it the search is repeated at depth 22, and 1 move
of the 5,697 was left without. Run it after stage 6, and again whenever the scores change.

To check a run somebody played, `node dev/check-run.mjs <runs.json>` searches each of its
positions again and prints, for every move, the game's call, the fresh call, and the line
the engine expects after the move played and after the best one. `runs.json` is what
"Copy moves" gives in the artifact build, or documents from its database.

If you change the scoring numbers, run `4-build.mjs` again (and then stages 5, 6 and 7),
because which positions have a brilliancy depends on them.
[tests/bank.test.ts](tests/bank.test.ts) checks the bank.

## Putting it on Reddit (Devvit)

The Reddit app is built. `npm run build:reddit` makes `dist-reddit/`, which
[devvit.json](devvit.json) points at:

- `reddit/splash.html` is the post in the feed ([src/reddit/splash.ts](src/reddit/splash.ts)).
  It shows the first position of the post's climb on a small board
  ([src/reddit/board.ts](src/reddit/board.ts)) pinned up on paper with "Your move" under
  it, so every post looks like its own climb, and beside it the game's own scene with the
  pawns climbing up under the king. It then plays up to two moves on that position to show
  what a move does: a blunder with the opponent's answer, which takes 2 floors off the rook
  and makes the pawns jump, and a move that builds some floors. The pieces go back after
  each, it goes through them twice and then holds still on "Your move". The server picks
  those moves and says what they are worth ([server/first.ts](server/first.ts)): never one
  of the best moves, a good move before an excellent one, and only moves that can be drawn
  by sliding one piece. So the card does not load the bank or chess.js and the answer stays
  the player's to find, but everyone can look at the first position, and see two moves that
  are not the answer, before their clock starts. The button is the game's own with a second
  line ("12 played · top floor 143", "be the first to play", or the player's own floor), and
  a tap anywhere opens the game. The look is in [src/reddit/card.css](src/reddit/card.css).
  The card sets the size of a floor itself (`Scene.unit`). On a card under 520 px wide the
  diagram takes 64% of the width, the rook fills the column beside it with the ends of its
  battlements tucked under the paper, the king is drawn 1.5 times life size as he is
  in the game on a phone, and what a move earns is written over his head, since there is no
  room left beside the rook (`Scene.overhead`). On a wider card the numbers fly off either
  side of the rook as they do in the game.
  It moves only while it is on screen and shows one still picture if the device asks for
  reduced motion. `http://localhost:5173/dev/card.html` shows it at phone and desktop width
  while `npm run dev` runs, with vite.config.ts answering in the server's place
  (`?day=2026-12-09` gives that day's climb, `?players=0` one nobody has played, `?mine=87`
  one the player has played, `?fail` no answer, `?at=8.5` jumps 8.5 seconds in).
- `reddit/game.html` is the game, opened full size, with
  [src/reddit/services.ts](src/reddit/services.ts) in place of `localServices()`.
- What ties the game into the community is `Services.social` (only the Reddit build has
  it) and [server/social.ts](server/social.ts): the daily streak, the player's flair (the
  piece their best floor has earned, see [src/shared/flair.ts](src/shared/flair.ts), only
  ever written over a flair the game set), the result shared through Reddit's share sheet
  or posted as a comment from the player, joining the community, and the "Daily" post
  flair. Devvit Journeys are in [server/journey.ts](server/journey.ts): the page starts a
  journey with each run and sends its id with every request, the server adds a step for
  each move and ends it when the run is recorded, and the page reports practice, new
  climb, share, comment, join, scores, review and post as interactions.
- [server/](server/) answers it (Hono, Redis). The keys are listed at the top of
  [server/store.ts](server/store.ts). It posts today's climb at midnight UTC (and checks
  every 15 minutes), posts a player's climb as them (5 a day), keeps each player's first
  run per climb, and gives everyone the counts of what players chose as they stood at the
  start of the day. A player's first answer to a position is the only one counted.
- Menu items: "post today's climb" (moderators) and "delete my data" (everyone).

To put it up: `npm run reddit:login` once, set `"dev": { "subreddit": "<yours>" }` in
devvit.json, then `npm run reddit:upload` and `npm run reddit:playtest`. The listing text,
taglines and the hackathon fields are in [docs/](docs/). The icon is drawn by hand in
[marketing/icon.svg](marketing/icon.svg); `node dev/brand.mjs` turns it into the PNG and
makes the other pictures from the game's scene while `npm run dev` runs.

Not in it yet: the server does not work the floor out again from the moves, so a
reported floor is trusted; no streaks, flair or Journeys.

The game talks to the outside through one interface, `Services`, in
[src/game/services.ts](src/game/services.ts). `localServices()` keeps everything on the
device. A Devvit build swaps in one that calls its server:

- `loadProfile` / `saveProfile`: the player's best, their king's look, and their counted
  run on every climb they have tried (`firsts`, by seed). The client saves a counted run
  when it starts, so the server should refuse a second one on the same seed.
- `recordMove` / `recordRun`: what was played, the final floor, whether the run counted,
  and the look to show with it.
- `entry()`: the climb the page was opened for. On Reddit, the one the post is for.
- `board(seed)`: the other players' counted scores on a climb, each with its look. Keep
  only a player's first run on a seed. The place, the ghost and the list of scores all
  read it.
- `standIns`: true when those players are made up, as the demo's bots are. The game then
  says so and leaves the place out of a shared result. A server with real players says
  false.
- `publish(seed)` and `posting`: put a climb up for others. With `posting: 'post'` it
  makes a post as the player. The local version is `'link'`: it only makes an address
  with `?seed=`, which the game copies.
- `crowd(positionId)`: how many players chose each move. The shared rules blend these
  into the Maia estimate, so rarity becomes real as answers come in. **Give every player
  the same counts for the whole day** (for example, everything up to the end of
  yesterday). If the counts move during the day, the same move is worth more to an early
  player than a late one.

The daily number counts from `RUN.dailyEpoch` in the config (day 1 is 2026-12-08, UTC, the day the community opened).

The floor a client reports can be faked. A server that keeps a leaderboard should work
the score out again from the moves it recorded and when they arrived, using the same code
in `src/shared/`.

## While developing

- `http://localhost:5173/dev/frame.html?sizes=390x844,360x640,400x512,718x512` shows the
  game at several sizes at once. Add `&rivals=30` to put thirty made-up players on every
  climb, `&bots=1` for the demo's thirty bots on today's climb, and `&seed=<code>` to
  open a given climb.
- `http://localhost:5173/dev/king.html` draws every flourish and try-on of the king frame
  by frame, and every body colour (`?rows=twirl,bow&frames=8&body=jade`).
- `node dev/balance.mjs` measures the difficulty (see "How hard it is"). `--try
  rules.json` compares other settings; the top of the file lists what a rule can change.
- In the console (dev builds only): `game.debugPlay('brilliant')` plays a move of that
  grade, `game.debugSet(36, 0.25)` puts the rook at floor 36 with the pawns a quarter of a
  floor behind, and `game.debugPosition(2649, 'd6c5')` puts position 2649 on the board
  and plays that move in it.
- `?keep=fake` on the address keeps each run's moves the way the artifact build does, in
  a made-up database in memory (`fakeDb` in the console). `?keep=none` is a page with no
  database, and `&keepfail=unavailable` one that refuses every write: see
  [dev/fake-claude.ts](dev/fake-claude.ts).
- `game.pace.settled = true` stops the scene lowering its resolution while you look at
  it. (It does that on devices that cannot keep up: see
  [src/game/pace.ts](src/game/pace.ts).)

## Not done

- The Reddit app has not been run on Reddit yet. Outside it there is no server: "New
  climb" gives a link to copy instead of making a post, and the other players in the demo
  are bots.
- Rarity is Maia's estimate until real answers exist.
- The difficulty was set on simulated players, not real ones.
- Sound has only been checked by reading the code, not by ear.
- Frame rate has only been measured on a software renderer.

Licences and sources: [CREDITS.md](CREDITS.md).
