/**
 * Challenge mode: one minute, as many words as you can read by ear. Longer
 * words are worth more, and a combo of right answers multiplies the score.
 */

import { pickWeighted } from './progression';
import { isLetter } from './morse';
import { DAILY_WORDS } from './words';

export const ROUND_MS = 60_000;

/** Short words only: a minute is not long. */
export const CHALLENGE_WORDS: readonly string[] = DAILY_WORDS.filter((w) => w.length >= 3 && w.length <= 5);

/** x1 to start, one step up for every three right answers in a row, up to x5. */
export function multiplier(combo: number): number {
  return 1 + Math.min(4, Math.floor(combo / 3));
}

/** Points for a right answer, given the combo before it. */
export function wordPoints(word: string, combo: number): number {
  return word.length * multiplier(combo);
}

/**
 * The next word. Words full of your weak letters come up more often; words
 * already used this round, and `exclude` (today's daily word), never do.
 */
export function pickWord(
  used: ReadonlySet<string>,
  weakness: (letter: string) => number,
  rand: () => number,
  exclude: string | null = null,
): string {
  let pool = CHALLENGE_WORDS.filter((w) => !used.has(w) && w !== exclude);
  if (pool.length === 0) pool = CHALLENGE_WORDS.filter((w) => w !== exclude);
  return pickWeighted(
    pool,
    (word) => {
      let sum = 0;
      for (const ch of word) sum += isLetter(ch) ? weakness(ch) : 1;
      return sum / word.length;
    },
    rand,
  );
}

/** A new personal best? Zero is never a best. */
export function isNewBest(score: number, best: number): boolean {
  return score > 0 && score > best;
}
