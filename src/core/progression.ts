/**
 * Learn mode: the tree unlocks branch by branch, from the two root keys
 * outwards, and every level teaches its new letters by ear first (Listen) and
 * by hand second (Send). Some levels end with a secret message that has to be
 * decoded before the next one opens.
 *
 * Pure logic only: randomness comes in as a function, nothing reads the clock.
 */

import { LETTERS, MORSE, type Char } from './morse';

export type Step = 'listen' | 'send' | 'message';

/** Letters live on the card's tree; numbers and signs run past its edge. */
export type Group = 'letters' | 'numbers' | 'signs';

export interface Level {
  group: Group;
  /** The characters this level introduces. */
  letters: readonly Char[];
  /** A message made only of letters known by the end of this level. */
  message?: string;
}

/**
 * Depth first, then breadth: a letter only ever appears after its parent on
 * the tree, so every new node grows from one you already know.
 */
export const LEVELS: readonly Level[] = [
  { group: 'letters', letters: ['E', 'T'] },
  { group: 'letters', letters: ['I', 'A', 'N', 'M'], message: 'TIME' },
  { group: 'letters', letters: ['S', 'U', 'R', 'W'] },
  { group: 'letters', letters: ['D', 'K', 'G', 'O'], message: 'GOOD WORDS' },
  { group: 'letters', letters: ['H', 'V', 'F', 'L'] },
  { group: 'letters', letters: ['P', 'J', 'B', 'X'], message: 'JUMP HIGHER' },
  { group: 'letters', letters: ['C', 'Y', 'Z', 'Q'], message: 'YOU CRACKED THE WHOLE TREE' },
  // Past the edge of the card: five signals each, with a pattern to them.
  { group: 'numbers', letters: ['1', '2', '3', '4', '5'] },
  { group: 'numbers', letters: ['6', '7', '8', '9', '0'] },
  { group: 'signs', letters: ['.', ',', '?', '/', '='] },
  { group: 'signs', letters: ["'", '(', ')', ':', '+', '-', '"', '@'] },
];

/**
 * What a level's drills ask: everything of the level's own group learned so
 * far. A numbers level asks numbers, not the whole alphabet as well.
 */
export function poolOf(level: number): Char[] {
  const group = LEVELS[level]?.group;
  return LEVELS.slice(0, level + 1)
    .filter((l) => l.group === group)
    .flatMap((l) => l.letters);
}

/** Points needed to pass a step. A right answer earns one, a wrong one costs one. */
export const TARGET: Readonly<Record<'listen' | 'send', number>> = { listen: 8, send: 6 };

export function stepsOf(level: number): Step[] {
  return LEVELS[level]?.message ? ['listen', 'send', 'message'] : ['listen', 'send'];
}

/** Every letter known once `level` (0-based) is done. */
export function lettersThrough(level: number): Char[] {
  return LEVELS.slice(0, level + 1).flatMap((l) => l.letters);
}

/** The level that introduces a letter. */
export function levelOf(letter: Char): number {
  return LEVELS.findIndex((l) => l.letters.includes(letter));
}

/** Levels are played in order; any finished level can be played again. */
export function canPlay(level: number, completed: number): boolean {
  return Number.isInteger(level) && level >= 0 && level < LEVELS.length && level <= completed;
}

/** Mastery points after an answer: up one when right, down one when wrong, never below zero. */
export function scoreAnswer(points: number, correct: boolean): number {
  return correct ? points + 1 : Math.max(0, points - 1);
}

/** Consecutive right answers. */
export function nextCombo(combo: number, correct: boolean): number {
  return correct ? combo + 1 : 0;
}

/** Combo milestones get a little extra fanfare. */
export function isMilestone(combo: number): boolean {
  return combo === 5 || combo === 10 || (combo >= 20 && combo % 10 === 0);
}

/**
 * Pick one item at random, each with its own weight. Never repeats `avoid`
 * unless there is nothing else. `rand` returns a number in [0, 1).
 */
export function pickWeighted<T>(
  items: readonly T[],
  weight: (item: T) => number,
  rand: () => number,
  avoid?: T,
): T {
  const pool = items.length > 1 && avoid !== undefined ? items.filter((i) => i !== avoid) : items;
  if (pool.length === 0) throw new RangeError('Nothing to pick from');
  const weights = pool.map((i) => Math.max(0, weight(i)));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return pool[Math.floor(rand() * pool.length)]!;
  let r = rand() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i]!;
    if (r < 0) return pool[i]!;
  }
  return pool[pool.length - 1]!;
}

/** New letters show up more often while they are being learned. */
export const FRESH_BOOST = 2.5;

/** Weight of a letter in a drill: how weak it is, boosted while it is new. */
export function drillWeight(letter: Char, fresh: readonly Char[], weakness: (l: Char) => number): number {
  return weakness(letter) * (fresh.includes(letter) ? FRESH_BOOST : 1);
}

/** Tree nodes that are still locked once `completed` levels are done (the next level counts as open). */
export function lockedCodes(open: readonly Char[]): Set<string> {
  return new Set(LETTERS.filter((l) => !open.includes(l)).map((l) => MORSE[l]));
}
