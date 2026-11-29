import { describe, expect, it } from 'vitest';
import { CHALLENGE_WORDS, isNewBest, multiplier, pickWord, wordPoints } from './challenge';

function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('challenge words', () => {
  it('are short and plentiful', () => {
    expect(CHALLENGE_WORDS.length).toBeGreaterThan(200);
    for (const w of CHALLENGE_WORDS) expect(w).toMatch(/^[A-Z]{3,5}$/);
  });
});

describe('scoring', () => {
  it('multiplies by one more for every three in a row, up to five', () => {
    expect([0, 2, 3, 5, 6, 9, 12, 50].map(multiplier)).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
  });

  it('pays by word length', () => {
    expect(wordPoints('OWL', 0)).toBe(3);
    expect(wordPoints('RADIO', 3)).toBe(10);
  });

  it('only counts a real improvement as a new best', () => {
    expect(isNewBest(10, 9)).toBe(true);
    expect(isNewBest(9, 9)).toBe(false);
    expect(isNewBest(0, 0)).toBe(false);
  });
});

describe('pickWord', () => {
  it('skips used words and the excluded one', () => {
    const rand = seeded(5);
    const used = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const w = pickWord(used, () => 1, rand, 'SOLAR');
      expect(used.has(w)).toBe(false);
      expect(w).not.toBe('SOLAR');
      used.add(w);
    }
  });

  it('starts over once every word has been used', () => {
    const used = new Set(CHALLENGE_WORDS);
    expect(CHALLENGE_WORDS).toContain(pickWord(used, () => 1, seeded(9)));
  });

  it('serves words full of weak letters more often', () => {
    const rand = seeded(11);
    const weakZ = (l: string) => (l === 'Z' ? 50 : 1);
    let withZ = 0;
    for (let i = 0; i < 500; i++) if (pickWord(new Set(), weakZ, rand).includes('Z')) withZ++;
    const share = CHALLENGE_WORDS.filter((w) => w.includes('Z')).length / CHALLENGE_WORDS.length;
    expect(withZ / 500).toBeGreaterThan(share * 3);
  });
});
