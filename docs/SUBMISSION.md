# Brilliancy: Devpost submission

Each of the sections below is one Devpost field. Paste in the contents, not the section title.

---

## Field: Elevator pitch

A daily chess game where every good move builds your rook taller while a storm of pawns climbs up after your king, and the rarer your move the higher you go.

---

## Field: About the project (paste everything between the lines)

---

## Inspiration

TODO: in your own words.

## What it does

Every day a new climb is posted, which is a run of positions from real chess games, and everyone on Reddit gets the same positions in the same order. You play the best move you can find in each one, and every good move adds floors to your rook while a storm of pawns climbs up underneath it. The pawns keep climbing while you think, and the run ends when they reach your king.

Moves are scored on how good they are first and how rare they are second. The best move is worth 8 floors, an excellent one 5 and a good one 2, and a blunder takes 2 away and makes the pawns surge. On top of that a best move that not many people find gets 2 more floors every time it's twice as rare, with no limit, but a rarer move can never beat a better one. When you play a bad move the board shows you the move that punishes it, which I added because I kept doubting the game when it called my moves blunders.

Only your first run on a climb counts, but you can play it again as practice as many times as you want. Your place shows while you climb, and the player just above you is shown beside your tower as a ghost of their king, so you can watch yourself pass them. After the run you can go through every move and see the best one, what most people played and how much you gave up.

You can also start a climb with random positions and post it from your own account, and it gets its own scores. Your king can have a different body colour, cape and crown and does a flourish when you pass someone, and the players below you see him on their screen.

## How we built it

I built this as a Devvit web app in TypeScript with Vite, Hono and Redis. The scene is drawn in code on a canvas and the board is plain HTML and SVG. The game doesn't run a chess engine. Every position was judged ahead of time instead: I took 612 positions from real games on Lichess and had Stockfish score every legal move in them (22,543 moves), then ran a second, deeper pass to check every one again. How rare a move is starts as an estimate from Maia, a model that predicts what human players will play, and turns into real counts once players answer. Everyone gets the same counts for the whole day, so an early player and a late player are scored the same way.

## Challenges we ran into

The hardest part was the difficulty. The pawns climb on a real clock, so the game has to be easy for the first few moves and then get harder without one bad move ending the run straight away. I wrote a simulator that plays thousands of runs as players of different strengths and speeds, and tuned the pawns until the average player lasts about two and a half minutes (16 or 17 moves, to around floor 91) and the scores come out in a bell shape. Every time I changed how moves were scored I had to tune it again so runs stayed the same length.

The other problem was trust. Some of my own moves got called blunders when they didn't feel like blunders, so I recorded my runs and checked them against the engine. Some of them were moves that threw away a win but still left me level, so those are now called a missed win and scored like a mistake. That's also where showing the punishing move came from.

## Accomplishments that we're proud of

I'm proud that every call the game makes can be explained, since it shows the move, how much it gave up and the line that proves it. The scoring is also the same rule in every position, so a floor means the same thing on every climb.

## What we learned

I learned that a score being fair isn't enough if players can't see why it's fair. Showing the move that punishes a mistake did more for how much I trusted the judging than any of the numbers did.

## What's next for Brilliancy

More positions, checking scores on the server from the recorded moves, and streaks and flair.

---

## Field: Built with (tags)

devvit, reddit, typescript, vite, hono, redis, node.js, canvas, chess.js, stockfish, lichess

---

## Field: "Try it out" links

1. Today's climb on the community (TODO: paste the post link before submitting)
2. The community (TODO)
3. https://developers.reddit.com/apps/brilliancy (TODO: check after uploading)

---

## Field: Image gallery

1. marketing/card.png: the title over the scene
2. TODO: screenshots of a run, a bad move with the move that punishes it, and the review, taken from the real post
