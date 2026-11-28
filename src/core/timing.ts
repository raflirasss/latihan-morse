/**
 * Timing config and the values derived from it. All durations are milliseconds.
 *
 * The `playback` defaults were measured from the reference video of the
 * keychain card playing "HELP". They are deliberately not WPM-exact (a dash is
 * 3.4 dots, the letter gap is very long); that lazy rhythm is the card's
 * character, so "Classic HELP" uses them untouched.
 */

export const DEFAULT_TIMING = {
  toneHz: 1000,
  unit: 100, // 12 WPM; unit(ms) = 1200 / WPM
  playback: { dot: 100, dash: 340, intraGap: 200, letterGap: 1650, wordGap: 2800, pathHold: 900 },
  input: { dotDashThreshold: 200, letterCommit: 600, wordCommit: 1400, pathHold: 900 },
} as const;

export interface PlaybackTiming {
  dot: number;
  dash: number;
  /** Silence between two signals of the same letter. */
  intraGap: number;
  /** Silence between two letters. */
  letterGap: number;
  /** Silence between two words. */
  wordGap: number;
  /** How long a finished letter's path stays lit after its last signal. */
  pathHold: number;
}

export interface InputTiming {
  /** Presses shorter than this are dits; this long or longer are dahs. */
  dotDashThreshold: number;
  /** Silence after a release that commits the letter. */
  letterCommit: number;
  /** Silence after a release that inserts a space. */
  wordCommit: number;
  pathHold: number;
}

/** The rhythm of the reference card, exactly as measured. */
export const CLASSIC_PLAYBACK: PlaybackTiming = { ...DEFAULT_TIMING.playback };

/** PARIS standard: one word is 50 units, so a unit lasts 1200 / WPM ms. */
export function unitFromWpm(wpm: number): number {
  if (!(wpm > 0)) throw new RangeError(`WPM must be positive, got ${wpm}`);
  return 1200 / wpm;
}

export function wpmFromUnit(unit: number): number {
  if (!(unit > 0)) throw new RangeError(`Unit must be positive, got ${unit}`);
  return 1200 / unit;
}

/**
 * Standard proportions for practice playback: dot 1, dash 3, gap inside a
 * letter 1, between letters 3, between words 7.
 *
 * With Farnsworth spacing (`overallWpm` below `charWpm`) the characters keep
 * their speed and only the letter and word gaps stretch, so that the word
 * PARIS takes exactly 60 / overallWpm seconds. PARIS is 31 units of character
 * time plus 19 units of spacing (four letter gaps and one word gap).
 */
export function playbackFromWpm(charWpm: number, overallWpm: number = charWpm): PlaybackTiming {
  const unit = unitFromWpm(charWpm);
  let gapUnit = unit;
  if (overallWpm < charWpm) {
    if (!(overallWpm > 0)) throw new RangeError(`WPM must be positive, got ${overallWpm}`);
    gapUnit = (60_000 / overallWpm - 31 * unit) / 19;
  }
  return {
    dot: unit,
    dash: 3 * unit,
    intraGap: unit,
    letterGap: 3 * gapUnit,
    wordGap: 7 * gapUnit,
    pathHold: DEFAULT_TIMING.playback.pathHold,
  };
}
