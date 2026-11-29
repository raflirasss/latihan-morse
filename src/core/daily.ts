/**
 * The daily challenge: one word per calendar day, the same for everyone, with
 * no server. Day N since launch plays word N of the bundled list (kept in play
 * order, append-only), so two people who open the app on the same date get the
 * same word wherever they are.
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

/** Milliseconds from `now` until the next local midnight, when the next word lands. */
export function msUntilNextDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next.getTime() - now.getTime());
}

/** 5h 3m 9s -> "05:03:09". */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

export function puzzleNumber(day: number): number {
  return day - LAUNCH_DAY + 1;
}

/**
 * The schedule. The list is stored already in play order, so growing it at
 * the end never moves a word that is already scheduled (a shuffle at load
 * time would reshuffle everyone's words on every addition).
 */
export const DAILY_ORDER: readonly string[] = DAILY_WORDS;

export function wordForDay(day: number): string {
  return wordForRound(day, 0);
}

/**
 * Stride between extra rounds. A prime that does not divide the list length,
 * so extra rounds 1, 2, 3, ... visit every other word once before repeating,
 * and the early ones land months away from the days they are scheduled for.
 */
const EXTRA_STRIDE = 397;

/**
 * The word for a round of a day. Round 0 is the real daily, the same for
 * everyone. Rounds 1, 2, ... are extra words for whoever asks for a new one;
 * they never repeat the daily or each other (until the whole list is used).
 */
export function wordForRound(day: number, round: number): string {
  const n = DAILY_ORDER.length;
  const base = (((day - LAUNCH_DAY) % n) + n) % n;
  const index = (base + Math.max(0, Math.floor(round)) * EXTRA_STRIDE) % n;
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
export function shareText(number: number, round: DailyRound, extra = 0): string {
  const solved = isSolved(round);
  const used = solved ? round.guesses.indexOf(round.answer) + 1 : 'X';
  const rows = round.guesses
    .slice(0, solved ? round.guesses.indexOf(round.answer) + 1 : DAILY_ATTEMPTS)
    .map((guess) =>
      grade(guess, round.answer)
        .map((mark) => (mark === 'hit' ? '●' : '▬'))
        .join(''),
    );
  const title = extra > 0 ? `Morse Daily #${number} extra ${extra}` : `Morse Daily #${number}`;
  return [`${title} ${used}/${DAILY_ATTEMPTS}`, ...rows].join('\n');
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
