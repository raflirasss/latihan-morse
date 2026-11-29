/**
 * The shape of the user's settings, their limits, and a sanitiser that turns
 * anything (old saves, hand-edited storage, garbage) into a valid Settings.
 */

import { DEFAULT_TIMING, playbackFromWpm, type PlaybackTiming } from './timing';

/**
 * What keys Morse on a computer. Touch always works on top of either, so a
 * phone can never end up with no way to key.
 * - mouse: clicks on the card and the KEY button; right-click sends.
 * - keyboard: Space and Enter key, the right arrow sends; clicks do not key.
 */
export type KeyWith = 'mouse' | 'keyboard';

/**
 * How the key behaves.
 * - straight: one key; how long you hold it decides dit or dah.
 * - paddle: an iambic keyer; one side sends dits, the other dahs, timed by
 *   the machine at `paddleWpm`. Hold to repeat, squeeze both to alternate.
 */
export type KeyStyle = 'straight' | 'paddle';

export interface Settings {
  toneHz: number;
  /** 0-100. */
  volume: number;
  /** Character speed for practice playback. */
  wpm: number;
  /** Farnsworth spacing: keep characters at `wpm`, stretch the gaps. */
  farnsworth: boolean;
  /** Overall speed when Farnsworth spacing is on. Never above `wpm`. */
  overallWpm: number;
  /**
   * Character speed for Learn and practice. Letters play this fast and the
   * gaps stretch to `wpm` instead (Farnsworth), so each letter is learned as
   * one sound rather than counted dot by dot.
   */
  learnWpm: number;
  dotDashThreshold: number;
  letterCommit: number;
  wordCommit: number;
  pathHold: number;
  showLabels: boolean;
  reduceMotion: boolean;
  uiSounds: boolean;
  /** Buzz on each press, on phones that can. */
  vibrate: boolean;
  keyWith: KeyWith;
  keyStyle: KeyStyle;
  paddleWpm: number;
  /** Interface language: follow the device, or a fixed choice. */
  language: 'auto' | 'en' | 'id';
}

export const LIMITS = {
  toneHz: { min: 400, max: 1200, step: 10 },
  volume: { min: 0, max: 100, step: 1 },
  wpm: { min: 5, max: 30, step: 1 },
  overallWpm: { min: 3, max: 30, step: 1 },
  learnWpm: { min: 10, max: 30, step: 1 },
  paddleWpm: { min: 8, max: 40, step: 1 },
  dotDashThreshold: { min: 80, max: 600, step: 10 },
  letterCommit: { min: 300, max: 2000, step: 50 },
  wordCommit: { min: 600, max: 4000, step: 50 },
  pathHold: { min: 200, max: 2500, step: 50 },
} as const;

export type NumericSetting = keyof typeof LIMITS;

/** A word pause has to be clearly longer than a letter pause to mean anything. */
export const MIN_WORD_OVER_LETTER = 200;

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  toneHz: DEFAULT_TIMING.toneHz,
  volume: 60,
  wpm: 1200 / DEFAULT_TIMING.unit,
  farnsworth: false,
  overallWpm: 8,
  learnWpm: 18,
  dotDashThreshold: DEFAULT_TIMING.input.dotDashThreshold,
  letterCommit: DEFAULT_TIMING.input.letterCommit,
  wordCommit: DEFAULT_TIMING.input.wordCommit,
  pathHold: DEFAULT_TIMING.input.pathHold,
  showLabels: true,
  reduceMotion: false,
  uiSounds: true,
  vibrate: true,
  keyWith: 'mouse',
  keyStyle: 'straight',
  paddleWpm: 15,
  language: 'auto',
};

function num(value: unknown, key: NumericSetting): number {
  const { min, max } = LIMITS[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS[key];
  return Math.min(max, Math.max(min, Math.round(value)));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function sanitizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;

  const wpm = num(r.wpm, 'wpm');
  const letterCommit = num(r.letterCommit, 'letterCommit');

  return {
    toneHz: num(r.toneHz, 'toneHz'),
    volume: num(r.volume, 'volume'),
    wpm,
    farnsworth: bool(r.farnsworth, d.farnsworth),
    overallWpm: Math.min(wpm, num(r.overallWpm, 'overallWpm')),
    learnWpm: num(r.learnWpm, 'learnWpm'),
    dotDashThreshold: num(r.dotDashThreshold, 'dotDashThreshold'),
    letterCommit,
    wordCommit: Math.max(num(r.wordCommit, 'wordCommit'), letterCommit + MIN_WORD_OVER_LETTER),
    pathHold: num(r.pathHold, 'pathHold'),
    showLabels: bool(r.showLabels, d.showLabels),
    reduceMotion: bool(r.reduceMotion, d.reduceMotion),
    uiSounds: bool(r.uiSounds, d.uiSounds),
    vibrate: bool(r.vibrate, d.vibrate),
    keyWith: r.keyWith === 'keyboard' || r.keyWith === 'mouse' ? r.keyWith : d.keyWith,
    keyStyle: r.keyStyle === 'paddle' || r.keyStyle === 'straight' ? r.keyStyle : d.keyStyle,
    paddleWpm: num(r.paddleWpm, 'paddleWpm'),
    language: r.language === 'en' || r.language === 'id' || r.language === 'auto' ? r.language : d.language,
  };
}

/** Practice playback timing for these settings, optionally at a different character speed. */
export function playbackTiming(s: Settings, wpm: number = s.wpm): PlaybackTiming {
  return playbackFromWpm(wpm, s.farnsworth ? Math.min(s.overallWpm, wpm) : wpm);
}

/**
 * Timing for Learn and practice: letters at `learnWpm` (never slower than the
 * normal speed), gaps stretched so the overall pace is the normal speed.
 */
export function learnTiming(s: Settings): PlaybackTiming {
  const charWpm = Math.max(s.learnWpm, s.wpm);
  return playbackFromWpm(charWpm, s.wpm);
}

/**
 * Timing for the paddle keyer. Its elements are machine-exact, so a short
 * silence can safely end a character: two units after the last element, and
 * five for a word.
 */
export function paddleConfig(s: Settings): { unit: number; letterCommit: number; wordCommit: number; dotDashThreshold: number } {
  const unit = 1200 / s.paddleWpm;
  return { unit, letterCommit: 2 * unit, wordCommit: 5 * unit, dotDashThreshold: s.dotDashThreshold };
}
