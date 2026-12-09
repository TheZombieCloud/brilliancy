# Brilliancy

A daily chess game where every good move builds the player's rook taller while a storm of pawns climbs up after their king.

## How it works

Each day there is a new climb made of positions from real chess games, and everyone gets the same positions in the same order, starting with easy ones. The player's king stands on top of a rook and every move the player finds adds floors to it, while the pawns keep climbing underneath the whole time. There is no pause, and the run ends when the pawns reach the king.

Every move is judged on how good it is first and on how rare it is second:

- The best move builds 8 floors, and more if every other move in that position is much worse
- An excellent move builds 5, a good move builds 2 and an inaccuracy builds 1
- A mistake builds nothing and hands the pawns 2 seconds
- A blunder costs 2 floors and hands the pawns 4 seconds

A best move that not many players find gets more floors on top of that: +2 if only 1 player in 4 finds it, +4 at 1 in 8, +6 at 1 in 16 and so on with no limit, and the rare ones slow the pawns down for a few seconds as well. The pawns also get faster the higher the player climbs.

Only the player's first run on a climb counts, and after that they can play it as many times as they want for practice. During the counted run the corner shows the player's place and how many floors ahead the next player up is, and that player's king waits beside the tower at the floor they reached, so the player can see who they are about to pass. The scores list has everyone's first run on the climb, best first, and the result screen shows the players just above and below the player's score. A practice run never goes in the list, but the result says what place it would have had.

Playing the daily climb on days in a row builds a streak, and the player's flair in the community shows the chess piece their best floor has earned (a pawn to begin with, then a knight at floor 50, a bishop at 90, a rook at 130, a queen at 180 and a king at 250), along with that floor and their streak. The game only ever changes a flair it set itself, so a flair a player chose or a moderator gave them stays as it is.

The player can dress their king with a body colour, a cape, a crown and a flourish he does when he passes someone, and the players below them will see that king up ahead. Any player can also start a new climb of their own and post it from their own account as its own post with its own scores (up to 5 a day).

## For moderators

When the app is installed it posts today's climb, and after that it posts a new one every day at midnight UTC, so no setup is needed.

These are the menu items (in the subreddit menu):

- **Brilliancy: post today's climb** posts the daily climb by hand if it is ever missing (moderators only)
- **Brilliancy: delete my data** deletes everything the app keeps about the player who picks it, and takes off the flair the game gave them

Each daily post gets the community's "Daily" post flair, which the app makes the first time.

## What the app does as the player

- It posts a climb the player started as a new post from the player's account, only when they press "Post it" after the run (up to 5 a day)
- It posts the player's result as a comment on the post from their account, only when they press "Comment" after a run
- It joins the community for the player, only when they press the "Join" line after a run
- It sets the player's user flair in the community (see above)

## Data

The app stores each player's progress, their first score on each climb, their best floor, their daily streak and which positions they have answered, under their username. Any player can remove all of it with **Brilliancy: delete my data** in the subreddit menu. The counts of which moves were played have no names in them, so those stay.

## Credits

The positions come from games in the Lichess open database (CC0). Stockfish judged how good each move is, and Maia (from the Maia project at the University of Toronto) estimated how many people would play it. The chess pieces are Colin M.L. Burnett's standard set under the BSD licence, and the full notices ship with the game in licences.txt. The thunder is a recording by Joseph Sardin from BigSoundBank (CC0).
