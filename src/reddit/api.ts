// What the Reddit build's page and its server say to each other (server/ answers, the page
// in src/reddit/ asks). Shared, so both sides agree on the shapes.
import type { GradeId } from '../shared/config.ts';
import type { Look } from '../shared/look.ts';
import type { CrowdCounts } from '../shared/scoring.ts';
import type { Score } from '../shared/standing.ts';

/** GET /api/init */
export interface InitResponse {
  /** The player's Reddit name, or null when they are not logged in. */
  user: string | null;
  /** What the server keeps for them (see Profile in game/services.ts), or null if nothing yet. */
  profile: unknown;
  /** The climb the post is for, or null if the post is not one of the game's. */
  climb: ClimbPostData | null;
  /** Days in a row the player has played the daily climb (0 if the run of days is broken). */
  streak: number;
  /** They joined the community from the game. */
  joined: boolean;
  /** Their Reddit avatar's picture, or null if they have none. */
  avatar: string | null;
}

/** POST /api/run answers with the streak and, after the run that counts, the best floor. */
export interface RunResponse {
  streak: number;
  best: number | null;
}

/** POST /api/comment { text } : the result as a comment on the post, from the player. */
export interface CommentResponse {
  url: string | null;
}

/** POST /api/join : the player joins the community. False if Reddit would not let the app. */
export interface JoinResponse {
  joined: boolean;
}

/** GET /api/board?seed= : everybody's counted score on a climb but the player's own. */
export interface BoardResponse {
  scores: Score[];
}

/** POST /api/crowd { ids } : how players have answered these positions, as of the start of today (UTC). */
export interface CrowdRequest {
  ids: number[];
}
export interface CrowdResponse {
  counts: Record<string, CrowdCounts>;
}

/** POST /api/move */
export interface MoveRequest {
  seed: string;
  position: number;
  uci: string;
  /** How many moves into the run this is (for the run's journey). */
  n: number;
}

/** POST /api/run */
export interface RunRequest {
  seed: string;
  floor: number;
  grades: GradeId[];
  counted: boolean;
  look: Look;
}

/** POST /api/publish : a climb of the player's own, as a post from them. */
export interface PublishRequest {
  seed: string;
}
export interface PublishResponse {
  url: string;
}

/** GET /api/card : what the post in the feed shows. */
export interface CardResponse {
  seed: string;
  kind: 'daily' | 'made';
  number: number;
  by: string | null;
  players: number;
  top: number;
  /** The player's counted floor on this climb, or null if they have not played it. */
  mine: number | null;
  /** The first position of the climb, which everyone who opens it meets first. */
  first: FirstPosition;
  /** The top three on the climb so far, best first. */
  leaders: Leader[];
}

export interface Leader {
  name: string;
  floor: number;
  avatar?: string;
}

/** A position for the post in the feed to draw. */
export interface FirstPosition {
  /** Where the pieces stand: the first field of a FEN. The player is White. */
  pieces: string;
  /** The opponent's move that led there, e.g. "c8f5". */
  prev: string;
  /**
   * Moves the card plays on it to show what a move does to the rook: at most one that
   * costs floors and one that builds some, in that order. Never one of the best moves.
   */
  tries: Try[];
}

/** A move for the card to play, and what the game makes of it. */
export interface Try {
  uci: string;
  grade: GradeId;
  /** Floors for how good the move is (negative when floors crumble), and on top for how rare. */
  stone: number;
  gold: number;
  /** The opponent's answer to a blunder, which shows why it is one. */
  reply: string | null;
}

/** What a post keeps about its climb (Reddit's postData). */
export interface ClimbPostData {
  seed: string;
  by: string | null;
  [key: string]: string | null;
}
