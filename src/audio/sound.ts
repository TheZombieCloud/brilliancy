// Sound, synthesised on the fly with Web Audio: everything but the thunder is built from a
// few oscillators and short bursts of filtered noise. The thunder is a recording ("Thunder
// #1" by Joseph Sardin, bigsoundbank.com, CC0), because made-up thunder never sounded like it.
// Nothing here goes on and on: a steady bed of noise, or thunder rolling the whole time,
// is heard as rain, and there is no rain in this game.
import clapUrl from '../assets/sounds/thunder.mp3';
import type { GradeId } from '../shared/config.ts';

type FloorKind = 'stone' | 'gold' | 'diamond';

interface ToneOptions {
  type?: OscillatorType;
  /** Seconds from now. */
  at?: number;
  dur?: number;
  gain?: number;
  attack?: number;
  /** Glide to this frequency over the note. */
  to?: number;
  /** Low-pass the note at this frequency. */
  lowpass?: number;
}

interface NoiseOptions {
  at?: number;
  dur?: number;
  gain?: number;
  filter?: BiquadFilterType;
  freq?: number;
  to?: number;
  q?: number;
  attack?: number;
}

const PENTATONIC = [0, 2, 4, 7, 9];
/** How loud everything is together. */
const VOLUME = 0.9;
/**
 * How many times louder than full scale a moment may get before it is flat against the
 * top: several loud things at once (a brilliancy, its floors, thunder) add up to more than
 * a speaker takes, and the top of that is rounded off, not cut.
 */
const HEADROOM = 3;
/** A bolt this strong is part of what just happened in the game: it is heard as a clap close by. Anything less is the storm flickering. */
const NEAR = 0.85;
/** Seconds a close clap has to itself: a volley of bolts is one clap. */
const VOLLEY = 0.7;
/**
 * Seconds the sky is quiet after any thunder before a far-off bolt is heard. Lightning
 * flickers in the storm every few seconds, and thunder for each one runs together.
 */
const FAR_GAP = 9;
/** Seconds into the recording that its thunder starts, and that it is at its loudest. */
const CLAP_START = 0.24;
const CLAP_FULL = 0.46;
/** How loud the three layers of a clap are (see playClap). */
const CRACK = 1.5;
const BOOM = 1.1;
const ROLL = 0.5;
const note = (semitones: number, base = 261.63) => base * Math.pow(2, semitones / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  /** The recorded clap of thunder, once it has been fetched and decoded. */
  private clap: AudioBuffer | null = null;
  private isMuted = false;
  private beatIn = 0;
  /** Which foot the pawns are on. */
  private left = false;
  private lastThunder = -60;
  private lastNear = -60;

  get muted(): boolean {
    return this.isMuted;
  }

  set muted(value: boolean) {
    this.isMuted = value;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(value ? 0 : VOLUME, this.ctx.currentTime, 0.03);
  }

  /** Browsers keep audio locked until the player touches something: call this from that touch. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.isMuted ? 0 : VOLUME;
      // The top is rounded off by a curve, and anything quieter goes through as it is. (Not
      // by a compressor, as it was: the browser's takes a good 13 dB off the first instant of
      // any sound that starts from silence, and that instant is most of a knock or a click.)
      const soften = ctx.createWaveShaper();
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * HEADROOM);
      soften.curve = curve;
      soften.oversample = '2x';
      const room = ctx.createGain();
      room.gain.value = 1 / HEADROOM;
      master.connect(room).connect(soften).connect(ctx.destination);

      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      this.ctx = ctx;
      this.master = master;
      this.noise = buffer;
      this.loadClap(ctx);
    } catch {
      this.ctx = null;
    }
  }

  /** Fetch the recording of thunder. Until it is there, and if it never comes, thunder is made up from noise. */
  private loadClap(ctx: AudioContext): void {
    fetch(clapUrl)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(String(answer.status)))))
      // (The form with callbacks: older Safari has no other.)
      .then((data) => new Promise<AudioBuffer>((done, failed) => ctx.decodeAudioData(data, done, failed)))
      .then((buffer) => {
        this.clap = buffer;
      })
      .catch(() => {});
  }

  /** Silence or bring back all sound (while the game is out of sight). */
  suspend(on: boolean): void {
    if (!this.ctx) return;
    if (on && this.ctx.state === 'running') void this.ctx.suspend();
    if (!on && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  // ───────────────────────────── building blocks ─────────────────────────────

  private tone(freq: number, o: ToneOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.isMuted) return;
    const t = ctx.currentTime + (o.at ?? 0);
    const dur = o.dur ?? 0.2;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + dur);
    const g = ctx.createGain();
    const peak = o.gain ?? 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + (o.attack ?? 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out: AudioNode = osc;
    if (o.lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lowpass;
      out = osc.connect(f);
    }
    out.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private hiss(o: NoiseOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || this.isMuted) return;
    const t = ctx.currentTime + (o.at ?? 0);
    const dur = o.dur ?? 0.2;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // (A sound starts anywhere in the two seconds of noise: a long one runs round to the start.)
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.filter ?? 'lowpass';
    f.frequency.setValueAtTime(o.freq ?? 800, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain ?? 0.2, t + (o.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /**
   * One knock of wood on stone, at a pitch: a pawn's foot. The pawns are chess pieces, and
   * what is heard of them is wood, never a hiss.
   */
  private tok(freq: number, gain: number, at = 0): void {
    this.tone(freq, { to: freq * 0.82, type: 'triangle', dur: 0.075, gain, at, attack: 0.001 });
    this.tone(freq * 2.4, { dur: 0.03, gain: gain * 0.4, at, attack: 0.001 });
  }

  // ───────────────────────────── the board ─────────────────────────────

  // (A phone's speaker gives next to nothing below 200 Hz, so these are pitched above it.
  // Filtered noise is weak for its gain: a band of it needs a gain near 1 to be heard.)

  /** A piece picked up. */
  select(): void {
    this.tone(1320, { type: 'triangle', dur: 0.06, gain: 0.17, attack: 0.002 });
    this.tone(1980, { dur: 0.045, gain: 0.07, attack: 0.002 });
  }

  /** A piece put down on wood: the knock, and the board sounding under it. */
  move(): void {
    this.hiss({ filter: 'bandpass', freq: 1500, q: 0.9, dur: 0.055, gain: 0.8, attack: 0.001 });
    this.tone(520, { to: 250, type: 'triangle', dur: 0.1, gain: 0.26, attack: 0.002 });
    this.tone(210, { to: 130, dur: 0.12, gain: 0.18, attack: 0.002 });
  }

  /** The same, and the taken piece knocked off the board after it. */
  capture(): void {
    this.move();
    this.hiss({ filter: 'bandpass', freq: 2600, q: 1.2, dur: 0.075, gain: 0.7, at: 0.05, attack: 0.001 });
    this.tone(340, { to: 160, type: 'triangle', dur: 0.15, gain: 0.24, at: 0.04, attack: 0.002 });
  }

  click(): void {
    this.tone(700, { dur: 0.06, gain: 0.17, type: 'triangle' });
    this.tone(1050, { dur: 0.07, gain: 0.12, type: 'triangle', at: 0.04 });
  }

  // ───────────────────────────── the climb ─────────────────────────────

  /** One floor landing. `step` rises through a batch, so a big move plays a run of notes. */
  floor(kind: FloorKind, step: number): void {
    const degree = PENTATONIC[step % 5] + 12 * Math.floor(step / 5);
    if (kind === 'stone') {
      const f = note(degree);
      this.tone(f, { type: 'triangle', dur: 0.2, gain: 0.2 });
      this.tone(f / 2, { dur: 0.12, gain: 0.14 });
      this.hiss({ filter: 'bandpass', freq: 700, q: 1.5, dur: 0.05, gain: 0.16 });
    } else if (kind === 'gold') {
      const f = note(degree);
      this.tone(f, { type: 'triangle', dur: 0.5, gain: 0.2 });
      this.tone(f * 2, { dur: 0.7, gain: 0.12 });
      this.tone(f * 3, { dur: 0.35, gain: 0.05 });
    } else {
      const f = note(degree);
      this.tone(f * 2, { dur: 0.9, gain: 0.15 });
      this.tone(f * 2.005, { dur: 0.9, gain: 0.1 });
      this.tone(f * 4, { dur: 0.55, gain: 0.07 });
      this.tone(f * 6, { dur: 0.3, gain: 0.03 });
      this.hiss({ filter: 'highpass', freq: 7000, dur: 0.16, gain: 0.05 });
    }
  }

  /** The sting for a judgement — bigger the better the move. */
  grade(grade: GradeId): void {
    switch (grade) {
      case 'brilliant': {
        this.tone(90, { to: 38, dur: 0.7, gain: 0.5, at: 0.08 });
        this.hiss({ filter: 'lowpass', freq: 2400, to: 200, dur: 0.5, gain: 0.2, at: 0.08 });
        // A rising shimmer: C major ninth, climbing two octaves.
        [0, 4, 7, 11, 14, 19, 24, 31].forEach((s, i) => {
          this.tone(note(s, 523.25), { dur: 1.3, gain: 0.11, at: 0.1 + i * 0.055 });
          this.tone(note(s, 523.25) * 2.003, { dur: 0.9, gain: 0.04, at: 0.1 + i * 0.055 });
        });
        this.hiss({ filter: 'highpass', freq: 6500, dur: 1.1, gain: 0.06, at: 0.2, attack: 0.25 });
        break;
      }
      case 'great': {
        this.tone(70, { to: 45, dur: 0.35, gain: 0.3 });
        [7, 12, 16, 24].forEach((s, i) => this.tone(note(s, 392), { type: 'triangle', dur: 0.8, gain: 0.13, at: i * 0.07 }));
        this.hiss({ filter: 'highpass', freq: 6000, dur: 0.5, gain: 0.04, at: 0.1, attack: 0.1 });
        break;
      }
      case 'best':
        this.tone(659.25, { type: 'triangle', dur: 0.45, gain: 0.3 });
        this.tone(987.77, { type: 'triangle', dur: 0.55, gain: 0.22, at: 0.07 });
        break;
      case 'excellent':
        this.tone(523.25, { type: 'triangle', dur: 0.35, gain: 0.24 });
        this.tone(783.99, { type: 'triangle', dur: 0.4, gain: 0.17, at: 0.06 });
        break;
      case 'good':
        this.tone(587.33, { type: 'triangle', dur: 0.28, gain: 0.26 });
        break;
      case 'inaccuracy':
        this.tone(233, { to: 196, type: 'triangle', dur: 0.24, gain: 0.3 });
        break;
      case 'mistake':
      case 'miss':
        this.tone(311, { type: 'sawtooth', dur: 0.2, gain: 0.22, lowpass: 900 });
        this.tone(233, { type: 'sawtooth', dur: 0.34, gain: 0.24, lowpass: 800, at: 0.15 });
        break;
      case 'blunder':
        this.tone(120, { to: 40, dur: 0.6, gain: 0.5 });
        this.tone(98, { type: 'sawtooth', dur: 0.5, gain: 0.1, lowpass: 600 });
        this.tone(104, { type: 'sawtooth', dur: 0.5, gain: 0.1, lowpass: 600 });
        this.hiss({ filter: 'lowpass', freq: 1400, to: 160, dur: 0.75, gain: 0.4 });
        break;
    }
  }

  /** The storm is thrown back down the tower: a gust, and the pawns clattering down after it. */
  knockback(): void {
    this.hiss({ filter: 'bandpass', freq: 260, to: 2600, q: 1.2, dur: 0.3, gain: 0.4, attack: 0.1 });
    for (let i = 0; i < 8; i++) this.tok(1150 - i * 85 + Math.random() * 60, 0.13 - i * 0.008, 0.16 + i * 0.055 + Math.random() * 0.02);
  }

  /** The storm lunges upward: a growl, and a scramble of feet up the wall. */
  surge(): void {
    this.tone(52, { to: 118, type: 'sawtooth', dur: 0.5, gain: 0.22, lowpass: 420, attack: 0.08 });
    this.tone(150, { to: 330, type: 'triangle', dur: 0.42, gain: 0.14, attack: 0.1 });
    for (let i = 0; i < 7; i++) this.tok(520 + i * 70 + Math.random() * 40, 0.07 + i * 0.012, i * 0.05 + Math.random() * 0.015);
  }

  /**
   * Thunder for a bolt of lightning. `strength` is 0 to 1. A bolt that is part of what
   * just happened (a blunder, the pawns lunging, the rook taken) is a clap close by. The
   * storm's own flickering is far off: faint, dull, short, and heard only now and then,
   * with quiet in between.
   */
  thunder(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.isMuted) return;
    const s = Math.max(0.2, Math.min(1, strength));
    const now = ctx.currentTime;
    const near = s >= NEAR;
    if (near ? now - this.lastNear < VOLLEY : now - this.lastThunder < FAR_GAP) return;
    this.lastThunder = now;
    if (near) this.lastNear = now;
    if (this.clap) this.playClap(ctx, this.master, this.clap, s, near);
    else if (near) this.madeUpClap(s);
  }

  /**
   * The recording is of thunder a long way off: one low roll, seven seconds of it, with
   * next to nothing above 300 Hz. A phone's speaker starts about there, so on a phone it
   * was seven seconds of faint hiss. Played faster it is the same thunder from nearer by:
   * higher, shorter, and with a start that cracks. So a clap is the recording three times
   * over at three speeds, the crack, the boom under it and the roll dying away, and it is
   * over in three seconds. A far-off one has no crack and is over sooner.
   */
  private playClap(ctx: AudioContext, master: GainNode, clap: AudioBuffer, s: number, near: boolean): void {
    // (Half as near is a quarter as loud.)
    const loud = s * s;
    // No two come out quite alike.
    const vary = 0.9 + Math.random() * 0.2;
    const layer = (o: { rate: number; gain: number; from: number; attack: number; hold: number; fall: number; highpass?: number; lowpass?: number }) => {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = clap;
      src.playbackRate.value = o.rate * vary;
      let out: AudioNode = src;
      for (const [type, freq] of [['highpass', o.highpass], ['lowpass', o.lowpass]] as const) {
        if (!freq) continue;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        out = out.connect(f);
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.gain * loud, t + o.attack);
      g.gain.setTargetAtTime(0.0001, t + o.attack + o.hold, o.fall);
      out.connect(g).connect(master);
      src.start(t, o.from);
      src.stop(t + o.attack + o.hold + o.fall * 6);
    };
    if (near) {
      layer({ rate: 4.2, gain: CRACK, from: CLAP_FULL, attack: 0.003, hold: 0.06, fall: 0.2, highpass: 450 });
      layer({ rate: 2.1, gain: BOOM, from: CLAP_START, attack: 0.008, hold: 0.22, fall: 0.42, highpass: 150 });
      layer({ rate: 1.15, gain: ROLL, from: CLAP_START, attack: 0.1, hold: 0.3, fall: 0.5 });
    } else {
      layer({ rate: 2.1, gain: BOOM, from: CLAP_START, attack: 0.08, hold: 0.15, fall: 0.3, lowpass: 500 + 5000 * loud });
      layer({ rate: 1.15, gain: ROLL, from: CLAP_START, attack: 0.15, hold: 0.2, fall: 0.35, lowpass: 400 + 3000 * loud });
    }
  }

  /** Thunder out of noise, for a clap before the recording has come: the crack, the boom, and the rumble rolling away. */
  private madeUpClap(s: number): void {
    const loud = 0.5 * s * s;
    this.hiss({ filter: 'highpass', freq: 1400, dur: 0.13, gain: 0.55 * loud, attack: 0.002 });
    this.hiss({ filter: 'bandpass', freq: 3000, to: 600, q: 0.6, dur: 0.32, gain: 0.9 * loud, attack: 0.003, at: 0.012 });
    this.hiss({ filter: 'lowpass', freq: 1200, to: 200, dur: 0.75, gain: 3.2 * loud, attack: 0.01, at: 0.04 });
    this.tone(66, { to: 31, dur: 1.1, gain: 0.5 * loud, at: 0.04, attack: 0.02 });
    let at = 0.3;
    for (let k = 0; k < 3; k++) {
      const dur = 0.5 + Math.random() * 0.4;
      this.hiss({ filter: 'lowpass', freq: 320 + Math.random() * 400, to: 130, dur, gain: 3 * loud * (1 - k / 4), attack: 0.07 + Math.random() * 0.1, at });
      at += dur * 0.5;
    }
  }

  /** Another player passed. `step` counts up through one move, so passing several climbs a scale. */
  pass(step: number): void {
    const f = note(PENTATONIC[step % 5] + 12 * Math.min(2, Math.floor(step / 5)), 783.99);
    const gain = step === 0 ? 0.17 : 0.11;
    this.tone(f, { type: 'triangle', dur: 0.26, gain });
    this.tone(f * 1.5, { type: 'triangle', dur: 0.42, gain: gain * 0.75, at: 0.07 });
    this.hiss({ filter: 'highpass', freq: 6200, dur: 0.07, gain: 0.035 });
  }

  record(): void {
    [0, 4, 7, 12].forEach((s, i) => this.tone(note(s, 523.25), { type: 'triangle', dur: 0.4, gain: 0.2, at: i * 0.075 }));
  }

  /** The storm takes the rook. */
  caught(): void {
    this.hiss({ filter: 'lowpass', freq: 900, to: 70, dur: 0.9, gain: 0.35 });
    this.tone(70, { to: 28, dur: 1.5, gain: 0.5 });
    // The pawns swarming over the top.
    for (let i = 0; i < 9; i++) this.tok(480 + Math.random() * 520, 0.1, i * 0.06 + Math.random() * 0.03);
    [0, -1, -3, -8].forEach((s, i) => this.tone(note(s, 196), { type: 'sawtooth', dur: 0.5, gain: 0.12, lowpass: 700, at: 0.1 + i * 0.2 }));
  }

  start(): void {
    [0, 7, 12].forEach((s, i) => this.tone(note(s, 392), { type: 'triangle', dur: 0.3, gain: 0.2, at: i * 0.08 }));
  }

  /**
   * Call every frame during a run. `danger` (0 to 1) is how close the storm is. What is
   * heard of it is the pawns marching: wooden feet in step, left and right, with a drum
   * under them, quicker and louder the nearer they are. (It was a bed of wind that swelled.
   * That was noise, and noise that swells is rain coming on.)
   */
  update(dt: number, danger: number, playing: boolean): void {
    if (!this.ctx) return;
    if (!playing || danger < 0.06) {
      this.beatIn = 0;
      return;
    }
    this.beatIn -= dt;
    if (this.beatIn > 0) return;
    const beat = 0.72 - danger * 0.48;
    this.beatIn = beat;
    this.left = !this.left;
    const loud = 0.035 + danger * 0.15;
    this.tok(this.left ? 640 : 540, this.left ? loud : loud * 0.8);
    this.tone(this.left ? 98 : 87, { to: 58, dur: 0.16, gain: 0.05 + danger * 0.2 });
    // Close by there are more of them than keep step: a lighter foot between the beats.
    if (danger > 0.5) this.tok(800 + Math.random() * 160, loud * 0.45, beat * 0.5);
  }
}
