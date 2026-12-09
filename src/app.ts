// The game itself: one run from the first position to the storm taking the rook, and the
// wiring between the board, the scene, the sound and the screens.
import { Sound } from './audio/sound.ts';
import { Board } from './board/board.ts';
import { playThrough } from './game/clock.ts';
import { Pace } from './game/pace.ts';
import { reveal } from './game/reveal.ts';
import { moveLog } from './game/runlog.ts';
import type { MoveLog, RunLog } from './game/runlog.ts';
import type { Profile, Services } from './game/services.ts';
import { Scene } from './scene/scene.ts';
import type { FloorKind, Rect } from './scene/scene.ts';
import { Climb } from './shared/climb.ts';
import { FEEDBACK_SECONDS, STORM } from './shared/config.ts';
import type { GradeId } from './shared/config.ts';
import type { Look } from './shared/look.ts';
import type { Position } from './shared/positions.ts';
import { createSequence, dailyRoute, newRoute, routeFor } from './shared/run.ts';
import type { Route, RunSequence } from './shared/run.ts';
import { gradeMove, leadOf, withCrowd } from './shared/scoring.ts';
import type { MoveEval, Verdict } from './shared/scoring.ts';
import { standing } from './shared/standing.ts';
import type { Score } from './shared/standing.ts';
import { BATTLEMENTS, BATTLEMENT_SVG, clamp, el, letterOutline } from './ui/dom.ts';
import { Callout, HintBar, Hud } from './ui/hud.ts';
import { KingSheet } from './ui/kingsheet.ts';
import { Menu, scoringSheet, titleElement } from './ui/menu.ts';
import { Results, Review, shareText } from './ui/results.ts';
import type { Played, RunSummary } from './ui/results.ts';
import { ScoresSheet } from './ui/scores.ts';
import { installTextures } from './ui/textures.ts';

/** menu → thinking ⇄ judging → caught → over */
type Phase = 'menu' | 'thinking' | 'judging' | 'caught' | 'over';

/** Height of the hint line under the battlements along the top of the panel. */
const HINT_BAR = 38;
const PANEL_TOP = BATTLEMENTS + HINT_BAR;

/** The longest stretch of time the game advances in one go, in seconds. */
const MAX_STEP = 0.05;
/** Behind the title screen, how far under the king the storm follows. */
const DEMO_GAP = 5.6;
/**
 * When a move itself hands the pawns the rook (floors crumble, they lunge), this long
 * goes by before they have the king: time to see the mistake and watch them arrive.
 */
const FATAL_BEAT = 0.65;

export class App {
  private root: HTMLElement;
  private services: Services;
  private scene: Scene;
  private board = new Board();
  private sound = new Sound();
  private hud = new Hud();
  private callout = new Callout();
  private hints = new HintBar();
  private menu = new Menu();
  private results = new Results();
  private review = new Review();
  private title = titleElement();
  private panel: HTMLElement;
  private scoringBackdrop: HTMLElement;
  private kingSheet: KingSheet;
  private kingBackdrop: HTMLElement;
  private scoresSheet = new ScoresSheet();
  private scoresBackdrop: HTMLElement;
  private toastEl: HTMLElement;
  private safeProbe: HTMLElement;

  private profile: Profile;
  private positions: Position[];

  private phase: Phase = 'menu';
  /** The climb this page is for: today's, or the one a link or a post led to. */
  private home: Route;
  /** The climb being played, or the last one that was. */
  private route: Route;
  /** This run is the player's first on its climb: the one that counts. Any later one is practice. */
  private counted = false;
  /** The other players' counted scores on the climb with seed `rivalsSeed`. */
  private rivals: Score[] = [];
  private rivalsSeed = '';
  /** The other players on the climb being played, lowest first, and how many of them this run has passed. */
  private field: Score[] = [];
  private passedTo = 0;
  /** Who the move now being shown has passed, and how many times it has rung for it. */
  private passedNow: string[] = [];
  private passStep = 0;
  private climb = new Climb();
  private sequence: RunSequence | null = null;
  private step = 0;
  private position: Position | null = null;
  private moves: MoveEval[] = [];
  private history: Played[] = [];
  /** The run as it is written down for looking at afterwards, where that is kept (see game/runlog.ts). */
  private log: MoveLog[] = [];
  private began = '';
  /** Seconds the position on the board has been there. */
  private thought = 0;
  private summary: RunSummary | null = null;
  private judgingLeft = 0;
  /** Seconds until the pawns take the king, after a move that let them reach him. */
  private fatalIn = 0;
  private overIn = 0;
  private shownFloor: number = STORM.startHeight;
  /** The highest floor the counter has shown this run: the place on the readout goes by it. */
  private shownPeak: number = STORM.startHeight;
  private bestBefore = 0;
  private beaten = false;
  private timers: { in: number; fn: () => void }[] = [];
  private toastTimer = 0;
  private last = 0;
  /** Lowers the scene's resolution on a device that cannot keep up. */
  private pace: Pace;

  // The title screen plays a little climb of its own behind the menu.
  private demoIn = 1.6;
  private demoHeight: number = STORM.startHeight;
  private demoStorm = STORM.startHeight - DEMO_GAP;
  /** How far down the scene the title reaches, in px. */
  private titleReach = 0;

  constructor(root: HTMLElement, services: Services) {
    this.root = root;
    this.services = services;
    installTextures(root);
    this.profile = services.loadProfile();
    this.positions = services.positions();
    this.home = this.homeRoute();
    this.route = this.home;

    const canvas = el('canvas', { id: 'scene' });
    this.scene = new Scene(canvas);
    this.scene.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scene.look = this.profile.look;
    this.pace = new Pace(this.scene, Scene.qualitySteps);

    this.panel = el('div', { class: 'panel', html: BATTLEMENT_SVG }, [
      el('div', { class: 'wall' }, [
        this.menu.el,
        el('div', { class: 'view view-play' }, [this.hints.el, el('div', { class: 'board-wrap' }, [this.board.el])]),
        this.results.el,
      ]),
    ]);

    this.scoringBackdrop = el('div', { class: 'sheet-backdrop' }, [scoringSheet(() => this.showScoring(false))]);
    this.scoringBackdrop.addEventListener('click', (e) => {
      if (e.target === this.scoringBackdrop) this.showScoring(false);
    });

    // (Other players only get to see the king where there is a board for him to turn up on.)
    this.kingSheet = new KingSheet(this.profile.look, services.posting === 'post');
    this.kingBackdrop = el('div', { class: 'sheet-backdrop' }, [this.kingSheet.el]);
    this.kingBackdrop.addEventListener('click', (e) => {
      if (e.target === this.kingBackdrop) this.showKing(false);
    });

    this.scoresBackdrop = el('div', { class: 'sheet-backdrop' }, [this.scoresSheet.el]);
    this.scoresBackdrop.addEventListener('click', (e) => {
      if (e.target === this.scoresBackdrop) this.showScores(false);
    });

    this.toastEl = el('div', { class: 'toast', role: 'status' });
    this.safeProbe = el('div', { class: 'safe-probe' });
    root.append(
      canvas,
      this.title,
      this.hud.el,
      this.panel,
      this.callout.el,
      this.review.el,
      this.scoringBackdrop,
      this.kingBackdrop,
      this.scoresBackdrop,
      this.toastEl,
      this.safeProbe,
    );
    this.setView('menu');

    // Lettering over the scene gets one even ink outline, like cut-out letters. (No drop
    // under it: the sky behind is busy enough.)
    const outline = '#1b1335';
    root.style.setProperty('--ol-s', letterOutline(1.5, outline));
    root.style.setProperty('--ol-m', letterOutline(2.1, outline));
    root.style.setProperty('--ol-l', letterOutline(2.7, outline));

    this.wire();
    this.sound.muted = this.profile.muted;
    this.hud.setMuted(this.profile.muted);
    this.showMenu();
    this.loadBoard(this.home.seed);
    this.scene.reset(this.demoHeight, this.demoStorm);
    this.layout();

    // The canvas draws text in these faces: make sure they are in before the first popup.
    void document.fonts?.load('italic 900 32px Fraunces');
    void document.fonts?.load('700 16px Outfit');

    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private wire(): void {
    this.board.onMove = (uci, san) => this.onMove(uci, san);
    this.board.onTouch = (kind) => {
      this.sound.unlock();
      if (kind === 'select') this.sound.select();
      else if (kind === 'capture') this.sound.capture();
      else this.sound.move();
    };

    this.scene.onFloor = (kind, step) => {
      if (this.phase === 'menu') return;
      this.sound.floor(kind, step);
      // The counter climbs floor by floor, in time with the tower.
      this.shownFloor = Math.min(this.climb.height, this.shownFloor + 1);
      this.hud.setFloor(this.shownFloor, 'bump');
      this.reach(this.shownFloor);
    };
    this.scene.storm.onThunder = (strength) => this.sound.thunder(this.phase === 'menu' ? strength * 0.35 : strength);

    this.menu.onPlay = () => {
      // (If the page has been open since yesterday, today's climb is a different one.)
      this.refreshHome();
      this.start(this.home);
    };
    this.menu.onNew = () => this.start(newRoute());
    this.menu.onScoring = () => this.showScoring(true);
    this.menu.onKing = () => this.showKing(true);
    this.kingSheet.onChange = (look) => this.setLook(look);
    this.kingSheet.onClose = () => this.showKing(false);
    this.menu.onScores = () => this.showScores(true, this.home);
    this.results.onScores = () => {
      this.services.social?.interact('scores');
      this.showScores(true, this.route);
    };
    this.scoresSheet.onClose = () => this.showScores(false);
    this.hud.onMute = () => this.toggleMute();
    // The same climb again: the same positions, as practice.
    this.results.onAgain = () => {
      this.services.social?.interact('practice');
      this.start(this.route);
    };
    this.results.onNew = () => {
      this.services.social?.interact('new_climb');
      this.start(newRoute());
    };
    this.results.onComment = () => void this.comment();
    this.results.onJoin = () => void this.join();
    this.results.onHome = () => this.toMenu();
    this.results.onShare = () => void this.share();
    this.results.onCopyMoves = () => void this.copyMoves();
    const log = this.services.log;
    if (log) log.onChange = (state) => this.results.setKept(state);
    this.results.onReview = (index) => {
      this.services.social?.interact('review', `move_${index + 1}`);
      this.sound.click();
      this.review.open(this.history, index);
    };

    window.addEventListener('resize', () => this.layout());
    window.visualViewport?.addEventListener('resize', () => this.layout());
    // Putting the game away quiets it. It does not stop the storm: see frame().
    document.addEventListener('visibilitychange', () => this.sound.suspend(document.hidden));
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.scoringBackdrop.classList.contains('open')) this.showScoring(false);
      else if (this.kingBackdrop.classList.contains('open')) this.showKing(false);
      else if (this.scoresBackdrop.classList.contains('open')) this.showScores(false);
      else if (this.review.isOpen) this.review.close();
    });
  }

  // ───────────────────────────── layout ─────────────────────────────

  /** Fit the board and the scene to the window: stacked on a phone, side by side when wide. */
  private layout(): void {
    const W = Math.max(240, this.root.clientWidth);
    const H = Math.max(240, this.root.clientHeight);
    const safeBottom = parseFloat(getComputedStyle(this.safeProbe).paddingBottom) || 0;
    const landscape = W >= 560 && W > H * 1.08;

    let board: number;
    let panelW: number;
    let panelH: number;
    let canvasH: number;
    let focus: Rect;
    // The parts of the canvas that show. Stacked, the canvas stops at the wall, so all of it.
    let visible: Rect[] | null = null;
    if (landscape) {
      const margin = 16;
      const pad = 14;
      board = Math.max(160, Math.floor(Math.min(H - margin * 2 - PANEL_TOP - pad, W * 0.54 - margin - pad * 2, 760)));
      panelW = board + pad * 2;
      panelH = PANEL_TOP + board + pad;
      canvasH = H;
      focus = { x: 0, y: 0, w: W - panelW - margin, h: H };
      // Side by side, the wall stands in front of a good part of the scene. Everything but
      // the wall's own rectangle shows (kept a little small: its bottom corners are round).
      const left = W - margin - panelW + 2;
      const right = W - margin - 2;
      const top = Math.ceil((H - panelH) / 2) + BATTLEMENTS + 2;
      const bottom = Math.floor((H + panelH) / 2) - 14;
      visible = [
        { x: 0, y: 0, w: left, h: H },
        { x: right, y: 0, w: W - right, h: H },
        { x: left, y: 0, w: right - left, h: top },
        { x: left, y: bottom, w: right - left, h: H - bottom },
      ];
    } else {
      const bottom = 10 + safeBottom;
      // The scene always keeps a fair share of the screen, even on short windows.
      const minScene = clamp(H * 0.3, 150, 330);
      board = Math.floor(Math.min(W - 16, H - PANEL_TOP - bottom - minScene, 600));
      panelW = W;
      panelH = PANEL_TOP + board + bottom;
      // The canvas only needs to reach just under the panel's rounded corners.
      canvasH = H - panelH + 26;
      focus = { x: 0, y: 0, w: W, h: H - panelH };
    }
    board = Math.max(160, board);

    const style = this.root.style;
    style.setProperty('--board', `${board}px`);
    style.setProperty('--panel-w', `${panelW}px`);
    style.setProperty('--panel-h', `${panelH}px`);
    // On the result screen the wall rises over the foot of the tower, for a longer list of
    // moves, but leaves the king and the sky above him.
    style.setProperty('--over-rise', `${landscape ? 0 : Math.max(0, Math.min(140, Math.floor(H - panelH - Math.max(150, H * 0.27))))}px`);
    style.setProperty('--scene-w', `${focus.w}px`);
    style.setProperty('--scene-h', `${focus.h}px`);
    // The title fills the sky above the tower without crowding it.
    style.setProperty('--title-size', `${Math.round(clamp(Math.min(focus.w / 6.6, focus.h * 0.2), 26, 88))}px`);
    // Looking back at a move: the board, with room left for the note and the buttons.
    const reviewBoard = landscape ? Math.min(H - 92, W - 300, 640) : Math.min(W - 24, H - 292 - safeBottom, 600);
    style.setProperty('--rv-board', `${Math.max(150, Math.floor(reviewBoard))}px`);

    const classes = this.root.classList;
    classes.toggle('landscape', landscape);
    // A narrow scene has no room for the pawn readout in the middle: it moves next to the
    // sound button, and on a very narrow one, under it.
    classes.toggle('narrow', focus.w < 372);
    classes.toggle('slim', focus.w < 330);
    // How much wall there is for the title screen's notice: it sheds padding, then detail.
    const wall = panelH - BATTLEMENTS;
    classes.toggle('tight', wall < 410);
    classes.toggle('tiny', wall < 352);
    classes.toggle('micro', wall < 318);
    this.scene.resize(W, canvasH, focus, visible);
    // Stacked, the scene is a strip over the board, and on a phone a short one: it closes
    // in on the top of the rook there, so that the king and the pawns are big enough to see.
    this.scene.closeUp = landscape ? 0 : clamp((560 - focus.h) / 230, 0, 1);
    // (On the title screen the title has the top of that strip.)
    this.titleReach = this.title.offsetTop + this.title.offsetHeight + 3;
    // Tags beside the tower keep below the readouts in the top left corner (a tag is 22 tall).
    this.scene.tower.marksFrom = this.hud.leftReach + 16;
  }

  // ───────────────────────────── climbs ─────────────────────────────

  /** The climb this page is for: the one it was opened on, or else today's. */
  private homeRoute(): Route {
    const entry = this.services.entry();
    return (entry && routeFor(entry.seed, entry.by)) ?? dailyRoute();
  }

  /** Today's climb is a new one after midnight (UTC), even if the page stayed open. */
  private refreshHome(): void {
    const home = this.homeRoute();
    if (home.seed === this.home.seed) return;
    this.home = home;
    this.loadBoard(home.seed);
  }

  /** Ask for the other players' scores on a climb. What is shown is updated when they arrive. */
  private loadBoard(seed: string): void {
    if (this.rivalsSeed !== seed) {
      this.rivalsSeed = seed;
      this.rivals = [];
    }
    this.services
      .board(seed)
      .then((scores) => {
        if (this.rivalsSeed !== seed) return;
        this.rivals = scores;
        if (this.phase === 'menu') this.showMenu();
        else if (this.playing) {
          // (Anyone already below is simply below: nobody is passed by a list turning up.)
          this.setField();
          this.showStanding();
        }
      })
      .catch(() => {
        // No board, then: the game is the same without one.
      });
  }

  /** The other players' counted scores on a climb, as far as they are known. */
  private othersOn(seed: string): Score[] {
    return this.rivalsSeed === seed ? this.rivals : [];
  }

  /** Bring the title screen up to date: the player's progress, and who else is on its climb. */
  private showMenu(): void {
    this.menu.update(this.profile, this.home, this.othersOn(this.home.seed), this.services.standIns);
  }

  /**
   * Where this run stands on its climb right now: on the readout, and on the tower, where
   * the next player's king hangs at the floor they reached. It goes by the floors that
   * have landed, not the ones still on their way up.
   */
  private showStanding(): void {
    const place = this.field.length ? standing(this.field, this.shownPeak) : null;
    this.hud.setStanding(place, !this.counted);
    // (In practice there is nobody to catch: the place was settled by the first run.)
    this.scene.tower.rival = this.counted ? (place?.next ?? null) : null;
  }

  /** Line up the other players on the climb being played, lowest first. */
  private setField(): void {
    this.field = this.othersOn(this.route.seed)
      .slice()
      .sort((a, b) => a.floor - b.floor);
    this.passedTo = 0;
    while (this.passedTo < this.field.length && this.field[this.passedTo].floor < this.shownPeak) this.passedTo++;
  }

  /**
   * The counter has got to `floor`. On a run that counts, whoever that puts behind is
   * passed there and then: floor by floor, in time with the tower.
   */
  private reach(floor: number): void {
    if (floor <= this.shownPeak) return;
    this.shownPeak = floor;
    const passed: Score[] = [];
    while (this.passedTo < this.field.length && this.field[this.passedTo].floor < floor) passed.push(this.field[this.passedTo++]);
    if (passed.length && this.counted && this.playing) {
      for (const who of passed) this.passedNow.push(who.name);
      this.hud.passed(standing(this.field, floor).rank, this.passedNow);
      this.sound.pass(this.passStep++);
      // On the tower it is the highest of them whose king was hanging there.
      this.scene.passed(passed[passed.length - 1]);
    }
    this.showStanding();
  }

  // ───────────────────────────── a run ─────────────────────────────

  /**
   * Read the saved progress again. The game may be open twice, and a climb played in the
   * other one has had its first run. (The sound setting stays as it is here.)
   */
  private refreshProfile(): void {
    this.profile = { ...this.services.loadProfile(), muted: this.profile.muted };
  }

  private start(route: Route): void {
    this.sound.unlock();
    this.sound.start();
    this.refreshProfile();
    this.route = route;
    // A player's first run on a climb is the one that counts. After that it is practice.
    this.counted = !this.profile.firsts[route.seed];
    this.sequence = createSequence(this.positions, route.seed);
    this.climb = new Climb();
    this.history = [];
    this.log = [];
    this.began = new Date().toISOString();
    this.services.log?.begin();
    this.services.social?.runStarted();
    this.summary = null;
    this.timers = [];
    this.step = 0;
    this.bestBefore = this.profile.best;
    this.beaten = false;
    this.fatalIn = 0;
    if (this.counted) this.keepFirst();
    if (this.rivalsSeed !== route.seed) this.loadBoard(route.seed);

    this.scene.reset(this.climb.height, this.climb.storm);
    this.scene.look = this.profile.look;
    this.scene.tower.best = this.bestBefore;
    // One try on a climb counts, and it should be plain which run this is.
    this.scene.announce(this.counted ? 'This run counts' : 'Practice', this.counted);
    this.shownFloor = this.climb.height;
    this.shownPeak = this.climb.height;
    this.passedNow = [];
    this.setField();
    this.hud.clearPass();
    this.hud.setFloor(this.shownFloor);
    this.hud.setBest(this.bestBefore, false);
    this.hud.setGap(this.climb.gap);
    this.showStanding();
    this.hud.setVisible(true);
    this.setView('play');
    this.showPosition();
  }

  private showPosition(): void {
    if (!this.sequence) return;
    const position = this.sequence.at(this.step);
    this.position = position;
    // Rarity starts from the model's estimate and shifts toward real answers where there are any.
    this.moves = withCrowd(position.moves, this.services.crowd(position.id));
    this.board.setPosition(position.fen, position.prev);
    this.board.setLocked(false);
    if (this.step > 0) {
      this.board.el.classList.remove('swap');
      void this.board.el.offsetWidth;
      this.board.el.classList.add('swap');
    }
    this.hints.set(this.moves, this.step + 1);
    this.hints.setJudging(false);
    this.callout.hide();
    this.thought = 0;
    this.shownFloor = this.climb.height;
    this.hud.setFloor(this.shownFloor);
    this.reach(this.climb.peak);
    this.phase = 'thinking';
  }

  private onMove(uci: string, san: string): void {
    if (this.phase !== 'thinking' || !this.position) return;
    // Every legal move is in the bank; if one ever were not, it is judged as the worst there.
    const move = this.moves.find((m) => m.uci === uci) ?? {
      uci,
      loss: Math.max(...this.moves.map((m) => m.loss)),
      share: 0.001,
    };
    this.services.recordMove(this.position.id, uci);
    this.judge(gradeMove(move, leadOf(this.moves), this.position.top), san);
  }

  /** A move has been judged: build (or crumble), let the storm react, and show why. */
  private judge(verdict: Verdict, san: string): void {
    if (!this.position) return;
    const at = { thought: this.thought, height: this.climb.height, gap: this.climb.gap };
    const reaction = this.climb.apply(verdict);
    this.history.push({ position: this.position, moves: this.moves, verdict, san });
    this.log.push(moveLog(this.position.id, verdict, san, at));
    this.services.log?.save(this.runLog(false));
    if (this.counted) this.keepFirst();
    this.phase = 'judging';
    this.passedNow = [];
    this.passStep = 0;
    this.judgingLeft = FEEDBACK_SECONDS[verdict.grade];
    // If this move let them reach the king, it is over: but not before it has been seen.
    this.fatalIn = this.climb.caught ? FATAL_BEAT : 0;

    // On the board: your move's mark, then the moves worth knowing about. After a bad
    // move that includes what the opponent does next.
    this.board.showVerdict(verdict.uci, verdict.grade);
    this.board.showArrows(reveal(this.moves, verdict, this.position, true).arrows);
    this.hints.setJudging(true);
    this.callout.show(verdict);

    // On the tower: quality floors first, rarity floors on top of them.
    const bonus: FloorKind = verdict.grade === 'brilliant' ? 'diamond' : 'gold';
    const floors: FloorKind[] = [
      ...Array<FloorKind>(Math.max(0, verdict.stone)).fill('stone'),
      ...Array<FloorKind>(verdict.gold).fill(bonus),
    ];
    this.scene.celebrate(verdict.grade, verdict.stone, verdict.gold);
    this.sound.grade(verdict.grade);
    if (floors.length) this.scene.addFloors(floors);
    if (reaction.lost > 0) {
      this.scene.loseFloors(reaction.lost);
      this.shownFloor = this.climb.height;
      this.hud.setFloor(this.shownFloor, 'drop');
    }
    if (reaction.stun > 0) {
      // (They stay dazed through the verdict, and then for that long into the next think.)
      this.scene.knockback(reaction.stun + this.judgingLeft);
      this.sound.knockback();
    }
    if (reaction.surge > 0) {
      this.scene.surge();
      this.sound.surge();
    }
    this.hud.setGap(this.climb.gap);

    // A best is set on a first run only. Positions seen before do not make a record.
    if (this.counted && !this.beaten && this.bestBefore > 0 && this.climb.peak > this.bestBefore) {
      this.beaten = true;
      this.after(0.75, () => {
        this.scene.record();
        this.sound.record();
        this.hud.setBest(this.bestBefore, true);
      });
    }
  }

  /**
   * The run that counts on a climb is written down from its first second and after every
   * move. Closing the game half-way does not buy a second go at the same positions.
   */
  private keepFirst(): void {
    this.profile = {
      ...this.profile,
      firsts: {
        ...this.profile.firsts,
        [this.route.seed]: {
          floor: this.climb.peak,
          grades: this.history.map((h) => h.verdict.grade),
          at: new Date().toISOString().slice(0, 10),
        },
      },
    };
    this.services.saveProfile(this.profile);
  }

  /** The run as it stands, written down (see game/runlog.ts). */
  private runLog(over: boolean): RunLog {
    return {
      v: 1,
      seed: this.route.seed,
      counted: this.counted,
      at: this.began,
      moves: this.log.slice(),
      floor: this.climb.peak,
      seconds: Math.round(this.climb.seconds),
      over,
    };
  }

  /** The storm has reached the top of the rook. */
  private caught(): void {
    if (!this.playing) return;
    this.phase = 'caught';
    this.timers = [];
    this.board.setLocked(true);
    this.callout.hide();
    this.hud.setGap(0);
    this.scene.caught();
    this.sound.caught();
    this.overIn = 2.1;

    const floor = this.climb.peak;
    const grades: GradeId[] = this.history.map((h) => h.verdict.grade);
    const seed = this.route.seed;
    if (this.counted) this.keepFirst();
    const countedFloor = this.profile.firsts[seed]?.floor ?? floor;
    const others = this.othersOn(seed);
    const posting = this.services.posting;
    this.summary = {
      route: this.route,
      floor,
      isRecord: this.counted && this.bestBefore > 0 && floor > this.bestBefore,
      counted: this.counted,
      countedFloor,
      standing: others.length ? standing(others, countedFloor) : null,
      others,
      standIns: this.services.standIns,
      // A climb of the player's own that nobody else has yet can be put up for them,
      // where there is somewhere to put it.
      share: this.route.kind === 'made' && !this.route.by && posting !== 'none' ? posting : 'result',
      history: this.history,
    };
    this.profile = {
      ...this.profile,
      best: this.counted ? Math.max(this.profile.best, floor) : this.profile.best,
      runs: this.profile.runs + 1,
      brilliancies: this.profile.brilliancies + grades.filter((g) => g === 'brilliant').length,
    };
    this.services.saveProfile(this.profile);
    this.services.recordRun({ seed, floor, grades, counted: this.counted, look: this.profile.look });
    // The daily streak, once the server has counted this run.
    const summary = this.summary;
    if (this.route.kind === 'daily')
      void this.services.social?.lastRun().then((after) => {
        if (after && this.summary === summary) this.results.setStreak(after.streak);
      });
    if (this.log.length) this.services.log?.save(this.runLog(true));
  }

  private showResults(): void {
    if (!this.summary) return;
    this.phase = 'over';
    this.results.show(this.summary);
    const social = this.services.social;
    this.results.setSocial(!!social && this.services.posting === 'post', social && !social.joined ? social.community : null);
    // (Only where runs are kept, and only if there is a move to keep.)
    this.results.setKept(this.services.log && this.log.length ? this.services.log.state : null);
    this.setView('over');
    this.hud.setVisible(false);
  }

  private toMenu(): void {
    this.sound.click();
    this.phase = 'menu';
    this.timers = [];
    this.refreshProfile();
    this.home = this.homeRoute();
    this.showMenu();
    // (Asked again each time: other people have been playing meanwhile.)
    this.loadBoard(this.home.seed);
    this.setView('menu');
    this.hud.setVisible(false);
    this.demoHeight = STORM.startHeight;
    this.demoStorm = STORM.startHeight - DEMO_GAP;
    this.demoIn = 1.6;
    this.scene.reset(this.demoHeight, this.demoStorm);
    this.scene.look = this.profile.look;
    this.scene.tower.best = 0;
  }

  // ───────────────────────────── controls ─────────────────────────────

  /** Which screen is showing: the title, a run, or the result. */
  private setView(view: 'menu' | 'play' | 'over'): void {
    this.root.dataset.view = view;
  }

  private showScoring(open: boolean): void {
    if (open) this.sound.unlock();
    this.sound.click();
    this.scoringBackdrop.classList.toggle('open', open);
  }

  private showKing(open: boolean): void {
    if (open) {
      this.sound.unlock();
      // (Read again first: he may have been dressed in another tab.)
      this.refreshProfile();
      this.kingSheet.open(this.profile.look);
    } else {
      this.kingSheet.close();
    }
    this.sound.click();
    this.kingBackdrop.classList.toggle('open', open);
  }

  /** Everybody's scores on a climb, the player's own among them. */
  private showScores(open: boolean, route: Route = this.home): void {
    if (open) {
      this.sound.unlock();
      // (Read again first: the climb may have been played in another tab.)
      this.refreshProfile();
      const mine = this.profile.firsts[route.seed];
      this.scoresSheet.show(route, this.othersOn(route.seed), mine ? { floor: mine.floor, look: this.profile.look } : null, this.services.standIns);
    }
    this.sound.click();
    this.scoresBackdrop.classList.toggle('open', open);
  }

  /** The player has changed how their king is turned out. */
  private setLook(look: Look): void {
    this.profile = { ...this.profile, look };
    this.scene.look = look;
    this.services.saveProfile(this.profile);
  }

  private toggleMute(): void {
    this.sound.unlock();
    this.profile = { ...this.profile, muted: !this.profile.muted };
    this.sound.muted = this.profile.muted;
    this.hud.setMuted(this.profile.muted);
    this.services.saveProfile(this.profile);
    if (!this.profile.muted) this.sound.click();
  }

  /** The middle button under the result: copy it as text, or put the climb up for others. */
  private async share(): Promise<void> {
    const summary = this.summary;
    if (!summary) return;
    if (summary.share === 'result') {
      this.services.social?.interact('share');
      const text = shareText(summary);
      const social = this.services.social;
      if (social) {
        if (!(await social.share(text))) this.toast("Couldn't share it, sorry.");
      } else if (navigator.share) {
        await navigator.share({ text }).catch(() => {});
      } else {
        // (No way to share here, as on most desktop browsers: it goes on the clipboard.)
        const copied = await this.copy(text);
        this.toast(copied ? 'Copied.' : "Couldn't share it, sorry.");
      }
      return;
    }
    this.services.social?.interact('post');

    const where = await this.services.publish(summary.route.seed).catch(() => null);
    if (this.summary !== summary) return;
    if (!where) {
      this.toast("Couldn't put it up, sorry.");
    } else if (summary.share === 'link') {
      const copied = await this.copy(where);
      this.toast(copied ? 'Link copied. Same positions for anyone who opens it.' : "Couldn't copy the link, sorry.");
    } else {
      // It is a post now: there is nothing more to put up, only a result to copy.
      summary.share = 'result';
      this.results.setShare('result');
      this.toast('Posted. Anyone who plays it gets your positions.');
    }
  }

  /** The result as a comment on the post, from the player's account. */
  private async comment(): Promise<void> {
    const summary = this.summary;
    const social = this.services.social;
    if (!summary || !social) return;
    social.interact('comment');
    // (Reddit's comments want two spaces at the end of a line to keep it.)
    const ok = await social.comment(shareText(summary).split('\n').join('  \n'));
    if (this.summary !== summary) return;
    if (ok) this.results.commented();
    this.toast(ok ? 'Commented.' : "Couldn't post the comment, sorry.");
  }

  /** Join the community the game is in. */
  private async join(): Promise<void> {
    const social = this.services.social;
    if (!social) return;
    social.interact('join');
    const ok = await social.join();
    if (ok) {
      social.joined = true;
      this.results.joined();
    } else {
      this.toast("Couldn't join from here, sorry.");
    }
  }

  /** Under the scoresheet, where runs are kept: the moves of this one as text, to paste somewhere. */
  private async copyMoves(): Promise<void> {
    if (!this.log.length) return;
    const copied = await this.copy(JSON.stringify(this.runLog(this.phase === 'over')));
    this.toast(copied ? 'Moves copied.' : "Couldn't copy them, sorry.");
  }

  private async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Clipboard access can be refused inside an embedded page: fall back to the old way.
      const box = el('textarea', { readonly: true, style: 'position:fixed;opacity:0;left:-999px' });
      box.value = text;
      document.body.append(box);
      box.select();
      let copied = false;
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      box.remove();
      return copied;
    }
  }

  private toast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }

  /** Run something after `seconds` of game time. */
  private after(seconds: number, fn: () => void): void {
    this.timers.push({ in: seconds, fn });
  }

  private get playing(): boolean {
    return this.phase === 'thinking' || this.phase === 'judging';
  }

  // ───────────────────────────── every frame ─────────────────────────────

  private frame = (now: number): void => {
    const elapsed = now - this.last;
    this.last = now;
    this.pace.frame(elapsed, document.hidden);

    // A run goes by the real clock, and nothing stops it. If frames stopped coming for a
    // while (another tab, a locked phone, a slow device), the storm climbed all the same:
    // that time is played through here, a step at a time, before anything is drawn. So a
    // run cannot be paused, and it is the same length of time on every device.
    const dt = playThrough(
      elapsed / 1000,
      MAX_STEP,
      () => this.playing,
      (step) => this.update(step),
    );
    this.update(dt);

    // (The scene sits out a few frames when the pacing wants to see how fast frames come without it.)
    if (!this.pace.holding) {
      this.scene.frame(dt, {
        storm: this.phase === 'menu' ? this.demoStorm : this.climb.storm,
        playing: this.playing,
        ...(this.phase === 'menu' ? { top: this.titleReach } : {}),
      });
    }
    requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    if (this.timers.length) {
      const due: (() => void)[] = [];
      this.timers = this.timers.filter((timer) => {
        timer.in -= dt;
        if (timer.in > 0) return true;
        due.push(timer.fn);
        return false;
      });
      for (const fn of due) fn();
    }

    switch (this.phase) {
      case 'menu':
        this.attract(dt);
        this.sound.update(dt, 0, false);
        break;

      case 'thinking':
      case 'judging': {
        if (this.phase === 'thinking') this.thought += dt;
        // The storm climbs the whole time — only slower while a verdict is on screen.
        this.climb.tick(dt, this.phase === 'judging');
        this.hud.setGap(this.climb.gap);
        this.sound.update(dt, clamp(1 - (this.climb.gap - 1.2) / 4.3, 0, 1), true);
        if (this.climb.caught) {
          // (After a move that brought them up, the verdict and the lunge are shown first.)
          this.fatalIn -= dt;
          if (this.fatalIn <= 0) this.caught();
          break;
        }
        if (this.phase === 'judging') {
          this.judgingLeft -= dt;
          if (this.judgingLeft <= 0) {
            this.step++;
            this.showPosition();
          }
        }
        break;
      }

      case 'caught':
        this.sound.update(dt, 0, false);
        this.overIn -= dt;
        if (this.overIn <= 0) this.showResults();
        break;

      case 'over':
        break;
    }
  }

  /** Behind the title screen: a rook that keeps building, with the storm on its heels. */
  private attract(dt: number): void {
    this.demoIn -= dt;
    if (this.demoIn <= 0 && this.demoHeight < 160) {
      this.demoIn = 2.4 + Math.random() * 1.8;
      const roll = Math.random();
      const floors: FloorKind[] = Array<FloorKind>(2 + Math.floor(Math.random() * 4)).fill('stone');
      if (roll < 0.12) floors.push('diamond', 'diamond', 'diamond', 'diamond');
      else if (roll < 0.4) floors.push('gold', 'gold');
      this.scene.addFloors(floors);
      this.demoHeight += floors.length;
    }
    // The storm follows a few floors behind, closing in between each burst of building.
    const target = this.demoHeight - DEMO_GAP;
    this.demoStorm += (target - this.demoStorm) * (1 - Math.exp(-0.42 * dt));
  }

  // ───────────────────────────── for development ─────────────────────────────

  /**
   * Play a move of the given grade (invented if the position has none). Used when tuning
   * the effects. `lead` pretends the next best move gives up that many points.
   */
  debugPlay(grade: GradeId, lead?: number): void {
    if (this.phase !== 'thinking' || !this.position) return;
    // Of several moves of that grade, one the bank has the opponent's answer to.
    const graded = this.moves.filter((m) => gradeMove(m, 0, this.position?.top).grade === grade);
    const real = graded.find((m) => this.position?.replies[m.uci]) ?? graded[0];
    const sample: Record<GradeId, [number, number]> = {
      brilliant: [0, 0.02],
      great: [0, 0.1],
      best: [0, 0.5],
      excellent: [2, 0.3],
      good: [4, 0.3],
      inaccuracy: [8, 0.3],
      mistake: [15, 0.3],
      miss: [30, 0.3],
      blunder: [40, 0.3],
    };
    const move = real ?? { uci: this.moves[0].uci, loss: sample[grade][0], share: sample[grade][1] };
    const san = this.board.san(move.uci);
    this.board.play(move.uci);
    // An invented move is judged as if the best one were winning (a missed win) or the
    // game level (a blunder), so that it comes out as the grade asked for.
    const top = real ? this.position.top : grade === 'miss' ? 90 : 50;
    this.judge(gradeMove(move, lead ?? (real ? leadOf(this.moves) : 0), top), san);
  }

  /**
   * Put a given position of the bank on the board in place of the one that is there, and
   * play `uci` in it if one is given. Used to look at one move and what follows it.
   */
  debugPosition(id: number, uci?: string): void {
    const position = this.positions.find((p) => p.id === id);
    if (this.phase !== 'thinking' || !position) return;
    this.position = position;
    this.moves = position.moves;
    this.board.setPosition(position.fen, position.prev);
    this.hints.set(this.moves, this.step + 1);
    const move = uci ? this.moves.find((m) => m.uci === uci) : undefined;
    if (!move) return;
    const san = this.board.san(move.uci);
    this.board.play(move.uci);
    this.judge(gradeMove(move, leadOf(this.moves), position.top), san);
  }

  /** Jump the run to a given state. Used when tuning the look of a close chase. */
  debugSet(height: number, gap: number): void {
    const add = Math.max(0, Math.round(height) - this.climb.height);
    this.climb.height += add;
    this.climb.peak = Math.max(this.climb.peak, this.climb.height);
    this.climb.storm = this.climb.height - gap;
    if (add) this.scene.addFloors(Array<FloorKind>(add).fill('stone'));
  }
}
