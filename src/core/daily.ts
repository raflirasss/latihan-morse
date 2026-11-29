/**
 * The daily challenge: one word per calendar day, the same for everyone, with
 * no server. The word is picked from a bundled list by the local date, so two
 * people who open the app on the same date get the same word wherever they are.
 *
 * Everything here is pure: dates come in as numbers, never from the clock.
 */

import { DAILY_WORDS } from './words';

export const DAILY_ATTEMPTS = 5;

const MS_PER_DAY = 86_400_000;

/** Days since 1970-01-01 for a calendar date. `month` is 1-12. */
export function dayNumberOf(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/** The day number of a moment, read in the device's local time zone. */
export function localDay(date: Date): number {
  return dayNumberOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Daily #1 was 29 November 2026. */
export const LAUNCH_DAY = dayNumberOf(2026, 11, 29);

export function puzzleNumber(day: number): number {
  return day - LAUNCH_DAY + 1;
}

/** Small, fast, seeded PRNG (mulberry32). Same seed, same sequence, on every device. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The bundled list in a fixed shuffled order, so neighbouring days are not alphabetical. */
export const DAILY_ORDER: readonly string[] = (() => {
  const words = [...DAILY_WORDS];
  const rand = mulberry32(0x6d6f7273); // "mors"
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [words[i], words[j]] = [words[j]!, words[i]!];
  }
  return words;
})();

export function wordForDay(day: number): string {
  const n = DAILY_ORDER.length;
  const index = (((day - LAUNCH_DAY) % n) + n) % n;
  return DAILY_ORDER[index]!;
}

export type Mark = 'hit' | 'miss';

/** Letter by letter: is this the right letter in the right place? */
export function grade(guess: string, answer: string): Mark[] {
  return Array.from(answer, (ch, i) => (guess[i] === ch ? 'hit' : 'miss'));
}

/** Uppercase letters only. Daily guesses never contain spaces. */
export function cleanGuess(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, '');
}

export interface DailyRound {
  guesses: readonly string[];
  answer: string;
}

export function isSolved(round: DailyRound): boolean {
  return round.guesses.includes(round.answer);
}

export function isFinished(round: DailyRound): boolean {
  return isSolved(round) || round.guesses.length >= DAILY_ATTEMPTS;
}

/**
 * The shareable result. A hit is ●, a miss is ▬, one row per guess. It looks
 * like Morse and gives nothing away about the word.
 */
export function shareText(number: number, round: DailyRound): string {
  const solved = isSolved(round);
  const used = solved ? round.guesses.indexOf(round.answer) + 1 : 'X';
  const rows = round.guesses
    .slice(0, solved ? round.guesses.indexOf(round.answer) + 1 : DAILY_ATTEMPTS)
    .map((guess) =>
      grade(guess, round.answer)
        .map((mark) => (mark === 'hit' ? '●' : '▬'))
        .join(''),
    );
  return [`Morse Daily #${number} ${used}/${DAILY_ATTEMPTS}`, ...rows].join('\n');
}

export interface Streak {
  /** Solved days in a row, ending on `lastDay`. */
  count: number;
  best: number;
  /** The last day that was solved, or null. */
  lastDay: number | null;
}

export const NO_STREAK: Streak = { count: 0, best: 0, lastDay: null };

/** Fold one finished day into the streak. Recording the same day twice changes nothing. */
export function recordDay(streak: Streak, day: number, solved: boolean): Streak {
  if (streak.lastDay !== null && day <= streak.lastDay) return streak;
  if (!solved) return { ...streak, count: 0 };
  const count = streak.lastDay === day - 1 && streak.count > 0 ? streak.count + 1 : 1;
  return { count, best: Math.max(streak.best, count), lastDay: day };
}

/** The streak as it stands today: it survives until the end of the day after the last solve. */
export function streakOn(streak: Streak, today: number): number {
  if (streak.lastDay === null) return 0;
  return today - streak.lastDay <= 1 ? streak.count : 0;
}
