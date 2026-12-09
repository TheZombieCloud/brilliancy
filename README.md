# Brilliancy

A daily chess game where every good move builds the player's rook taller while a storm of pawns climbs up after their king.

## How it works

A new climb every day: positions from real games, the same for everyone, easy ones first. Your king stands on a rook. Good moves build it up. Pawns climb after you the whole time, with no pause. When they reach the king, the run is over.

| Move | Floors | Pawns |
| --- | --- | --- |
| Best | +8 and up | |
| Excellent | +5 | |
| Good | +2 | |
| Inaccuracy | +1 | |
| Mistake | 0 | +2 sec |
| Blunder | −2 | +4 sec |

A best move few people find gets extra: +2 at 1 in 4, +4 at 1 in 8, +6 at 1 in 16, and so on. The rare ones slow the pawns for a few seconds too. The pawns speed up as you climb.

**One try counts.** Your first run on a climb goes on the scores. After that it's practice, as often as you like. While you climb you see your place, and the king of the next player up waits beside the tower where they stopped.

**Flair.** Your user flair shows your best floor and the piece it's earned (knight at 50, bishop 90, rook 130, queen 180, king 250), or a title if you've earned one:

| Title | How |
| --- | --- |
| ♔ Champion of No. 12 | #1 on yesterday's daily climb (worn for a day) |
| #2 / #3 on No. 12 | 2nd or 3rd yesterday (worn for a day) |
| ♔ Grandmaster | won 3 daily climbs |
| ⚡ Stormbreaker | reached floor 300 |
| 30 days, never missed | a 30-day streak |
| !! Brilliant mind | 25 brilliant moves |
| ♔ Daily winner | won a daily climb |
| 7-day streak | 7 days in a row |
| !! Brilliancy hunter | 5 brilliant moves |

The game only changes a flair it set itself. A flair you picked, or a moderator gave you, stays.

Each post has one pinned comment from the app, and results posted from the game go under it as replies. On the daily post it also names yesterday's top three.

You can dress your king (colour, cape, crown, and a flourish when you pass someone), and players below you see him up ahead. You can also start a climb of your own and post it from your account (up to 5 a day).

## For moderators

When the app is installed it posts today's climb, and after that it posts a new one every day at midnight UTC, so no setup is needed.

These are the menu items (in the subreddit menu):

- **Brilliancy: post today's climb** posts the daily climb by hand if it is ever missing (moderators only)
- **Brilliancy: catch up** brings older posts, avatars, flairs and yesterday's top three up to date after an update (moderators only)
- **Brilliancy: delete my data** deletes everything the app keeps about the player who picks it, and takes off the flair the game gave them

Each daily post gets the community's "Daily" post flair, which the app makes the first time.

## What the app does as the player

- It posts a climb the player started as a new post from the player's account, only when they press "Post it" after the run (up to 5 a day)
- It posts the player's result from their account as a reply to the post's pinned comment, only when they press "Comment" after a run (that button then becomes "Share")
- It joins the community for the player, only when they press the "Join" line after a run
- It sets the player's user flair in the community (see above)

## Data

The app stores each player's progress, their first score on each climb (with the link to their Reddit avatar picture, shown beside it), their best floor, their daily streak and which positions they have answered, under their username. Any player can remove all of it with **Brilliancy: delete my data** in the subreddit menu. When a post or comment is deleted, what the app kept about it is deleted too. The counts of which moves were played have no names in them, so those stay.

## Credits

The positions come from games in the Lichess open database (CC0). Stockfish judged how good each move is, and Maia (from the Maia project at the University of Toronto) estimated how many people would play it. The chess pieces are Colin M.L. Burnett's standard set under the BSD licence, and the full notices ship with the game in licences.txt. The thunder is a recording by Joseph Sardin from BigSoundBank (CC0).
