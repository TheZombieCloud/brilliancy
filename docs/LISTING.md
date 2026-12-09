# Brilliancy: app listing and community

Pictures (in marketing/). The icon is drawn by hand in icon.svg and the others are drawn by the game. To make them again, `npm run dev` and then `node dev/brand.mjs` (the banner needs ffmpeg installed).

| File | Size | For |
| --- | --- | --- |
| icon.png | 1024 x 1024 | app icon (also assets/icon.png, which devvit.json uses) |
| avatar.png | 300 x 300 | community avatar |
| banner.png | 2680 x 320 | community banner (64 colours and no paper grain, so it is 90 KB: Reddit would not save the 1 MB one) |
| card.png | 1500 x 1000 | Devpost cover, sharing |
| backdrop.png | 1500 x 1000 | the same scene with no words |

## Taglines (pick one)

- Find the chess move that hardly anyone else finds and your tower climbs higher than theirs.
- A daily chess puzzle where the pawns are coming up after you.
- Every good move adds floors to your rook, but the pawns underneath keep climbing while you think.

## App listing (developers.reddit.com)

**Name:** Brilliancy

**Short description:** A daily chess game where good moves build your rook taller while a storm of pawns climbs up after your king.

**Description:**

Every day there is a new climb made of positions from real chess games, and everyone gets the same ones in the same order. Every good move you find adds floors to your rook while a storm of pawns climbs up after your king, and a best move that not many players find is worth even more. Only your first run counts, and you can see where you place against everyone else who played it.

## For moderators

When the app is installed it posts today's climb, and after that it posts a new one every day at midnight UTC, so no setup is needed. If the daily post is ever missing, **Brilliancy: post today's climb** in the community menu posts it by hand.

## What the app does as the player

- It posts a climb the player started as a new post from the player's account, only when they press "Post it" after the run (up to 5 a day).

## Data

The app stores each player's progress, their first score on each climb and which positions they have answered, under their username. Any player can remove all of it with **Brilliancy: delete my data** in the community menu. The counts of which moves were played have no names in them, so those stay.

## Community

**Name ideas:** r/BrilliancyGame, r/BrilliancyChess, r/PlayBrilliancy

**Description (sidebar, 500 characters max):**
A daily chess game where every good move builds your rook taller while the pawns climb up after your king. The positions come from real games, everyone gets the same ones each day, and only your first run counts.

**Rules:**
1. Be decent to other players.
2. Don't put today's moves in post titles. Talk about them in the comments.
3. Climbs you post have to come from the game.

**Post flair:** Daily, Player climb, Discussion, Bug

**First post (text, pinned):**
Title: How Brilliancy works
> Every day there's a new climb made of positions from real chess games, and everyone plays the same ones. Each good move you play adds floors to your rook, and the pawns keep climbing underneath whether you're thinking or not. The best move is worth 8 floors and more if not many people find it. Only your first run counts, but you can practise as much as you want, and you can start a climb of your own and post it here. If you find a bug or have an idea, leave it in the comments.
