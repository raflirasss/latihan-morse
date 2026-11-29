/**
 * The keying speed test: key a handful of words as fast and as cleanly as you
 * can. Speed is measured the standard way (PARIS: a word is 50 units), from
 * the first press to the last release, so the pause after the last word does
 * not count against you.
 */

import { CODES, isChar, type Char } from './morse';

export const SPEED_WORDS = 5;

/** A character's length in units: dits 1, dahs 3, one unit between signals. */
export function charUnits(ch: Char): number {
  const code = CODES[ch];
  let units = code.length - 1;
  for (const s of code) units += s === '.' ? 1 : 3;
  return units;
}

/**
 * Units from the first signal to the last of a text: characters, 3 units
 * between characters, 7 between words. Unknown characters are skipped.
 */
export function textUnits(text: string): number {
  const words = text.split(' ').filter(Boolean);
  let units = 0;
  words.forEach((word, w) => {
    if (w > 0) units += 7;
    const chars = Array.from(word).filter(isChar);
    chars.forEach((ch, i) => {
      if (i > 0) units += 3;
      units += charUnits(ch);
    });
  });
  return units;
}

/** Words per minute for keying `units` in `ms`. */
export function wpmFor(units: number, ms: number): number {
  if (!(ms > 0) || units <= 0) return 0;
  return (units * 1200) / ms;
}

export interface SpeedResult {
  /** Raw speed over the whole run. */
  gross: number;
  /** Share of characters keyed right, 0-1. */
  accuracy: number;
  /** gross x accuracy: what goes on the record. */
  net: number;
}

/** Score a run: the targets, what was keyed for each, and how long it took. */
export function scoreRun(targets: readonly string[], keyed: readonly string[], ms: number): SpeedResult {
  let right = 0;
  let total = 0;
  targets.forEach((word, i) => {
    const got = keyed[i] ?? '';
    for (let j = 0; j < word.length; j++) {
      total++;
      if (got[j] === word[j]) right++;
    }
  });
  const gross = wpmFor(textUnits(targets.join(' ')), ms);
  const accuracy = total === 0 ? 0 : right / total;
  return { gross, accuracy, net: gross * accuracy };
}

/** Records are kept to a tenth of a WPM. */
export function roundTenth(wpm: number): number {
  return Math.round(wpm * 10) / 10;
}
