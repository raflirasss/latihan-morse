import { describe, expect, it } from 'vitest';
import { LETTERS, MORSE, letterAt } from './morse';
import {
  FRESH_BOOST,
  LEVELS,
  canPlay,
  drillWeight,
  isMilestone,
  lettersThrough,
  levelOf,
  lockedCodes,
  nextCombo,
  pickWeighted,
  scoreAnswer,
  stepsOf,
} from './progression';

/** A deterministic stand-in for Math.random. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('levels', () => {
  it('teach every letter exactly once', () => {
    const taught = LEVELS.flatMap((l) => l.letters);
    expect(taught).toHaveLength(26);
    expect([...taught].sort()).toEqual([...LETTERS]);
  });

  it('start with the two root keys, E and T', () => {
    expect(LEVELS[0]!.letters).toEqual(['E', 'T']);
  });

  it('only ever grow a node from a parent already learned', () => {
    for (const letter of LETTERS) {
      const parent = letterAt(MORSE[letter].slice(0, -1));
      if (parent === null) continue; // E and T hang off the antenna
      expect(levelOf(parent)).toBeLessThan(levelOf(letter));
    }
  });

  it('end some levels with a message made only of letters known by then', () => {
    const withMessage = LEVELS.map((l, i) => [l.message, i] as const).filter(([m]) => m !== undefined);
    expect(withMessage.length).toBeGreaterThanOrEqual(2);
    for (const [message, i] of withMessage) {
      const known = new Set<string>(lettersThrough(i));
      for (const ch of message!.replace(/ /g, '')) expect(known.has(ch)).toBe(true);
      expect(message).toMatch(/^[A-Z]+( [A-Z]+)*$/);
    }
  });

  it('lists the steps of a level', () => {
    expect(stepsOf(0)).toEqual(['listen', 'send']);
    expect(stepsOf(1)).toEqual(['listen', 'send', 'message']);
    expect(stepsOf(99)).toEqual(['listen', 'send']);
  });

  it('accumulates known letters', () => {
    expect(lettersThrough(0)).toEqual(['E', 'T']);
    expect(lettersThrough(1)).toEqual(['E', 'T', 'I', 'A', 'N', 'M']);
    expect(lettersThrough(LEVELS.length - 1)).toHaveLength(26);
  });

  it('lets you play finished levels and the next one, nothing further', () => {
    expect(canPlay(0, 0)).toBe(true);
    expect(canPlay(1, 0)).toBe(false);
    expect(canPlay(2, 3)).toBe(true);
    expect(canPlay(3, 3)).toBe(true);
    expect(canPlay(LEVELS.length, LEVELS.length)).toBe(false);
    expect(canPlay(-1, 3)).toBe(false);
    expect(canPlay(1.5, 3)).toBe(false);
  });

  it('greys out exactly the nodes not yet open', () => {
    const locked = lockedCodes(lettersThrough(0));
    expect(locked.size).toBe(24);
    expect(locked.has(MORSE.E)).toBe(false);
    expect(locked.has(MORSE.A)).toBe(true);
    expect(lockedCodes(lettersThrough(LEVELS.length - 1)).size).toBe(0);
  });
});

describe('scoring', () => {
  it('earns a point for a right answer and loses one for a wrong one', () => {
    expect(scoreAnswer(3, true)).toBe(4);
    expect(scoreAnswer(3, false)).toBe(2);
    expect(scoreAnswer(0, false)).toBe(0);
  });

  it('counts a combo of right answers and breaks it on a miss', () => {
    let combo = 0;
    for (const right of [true, true, true]) combo = nextCombo(combo, right);
    expect(combo).toBe(3);
    expect(nextCombo(combo, false)).toBe(0);
  });

  it('celebrates the round numbers', () => {
    expect([1, 4, 5, 9, 10, 15, 20, 25, 30].filter(isMilestone)).toEqual([5, 10, 20, 30]);
  });
});

describe('pickWeighted', () => {
  it('follows the weights', () => {
    const rand = seeded(7);
    const counts = { A: 0, B: 0 };
    for (let i = 0; i < 4000; i++) counts[pickWeighted(['A', 'B'] as const, (x) => (x === 'A' ? 3 : 1), rand)]++;
    expect(counts.A / 4000).toBeGreaterThan(0.7);
    expect(counts.A / 4000).toBeLessThan(0.8);
  });

  it('never repeats the item to avoid, unless it is the only one', () => {
    const rand = seeded(3);
    for (let i = 0; i < 200; i++) expect(pickWeighted(['E', 'T'], () => 1, rand, 'E')).toBe('T');
    expect(pickWeighted(['E'], () => 1, rand, 'E')).toBe('E');
  });

  it('falls back to an even pick when every weight is zero', () => {
    expect(['X', 'Y']).toContain(pickWeighted(['X', 'Y'], () => 0, seeded(1)));
  });

  it('refuses an empty list', () => {
    expect(() => pickWeighted([], () => 1, Math.random)).toThrow(RangeError);
  });

  it('is repeatable with the same random source', () => {
    const a = seeded(42);
    const b = seeded(42);
    const run = (r: () => number) => Array.from({ length: 20 }, () => pickWeighted(LETTERS, () => 1, r));
    expect(run(a)).toEqual(run(b));
  });
});

describe('drillWeight', () => {
  it('boosts new letters and keeps the weakness', () => {
    expect(drillWeight('S', ['S'], () => 2)).toBe(2 * FRESH_BOOST);
    expect(drillWeight('E', ['S'], () => 2)).toBe(2);
  });
});
