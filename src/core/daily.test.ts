import { describe, expect, it } from 'vitest';
import {
  DAILY_ATTEMPTS,
  DAILY_ORDER,
  LAUNCH_DAY,
  NO_STREAK,
  cleanGuess,
  clockText,
  msUntilNextDay,
  dayNumberOf,
  grade,
  isFinished,
  isSolved,
  localDay,
  puzzleNumber,
  recordDay,
  shareText,
  wordForRound,
  streakOn,
  wordForDay,
} from './daily';
import { DAILY_WORDS } from './words';

describe('word list', () => {
  it('holds only clean words of 3 to 6 letters', () => {
    for (const word of DAILY_WORDS) expect(word).toMatch(/^[A-Z]{3,6}$/);
  });

  it('has no duplicates and enough words for two years', () => {
    expect(new Set(DAILY_WORDS).size).toBe(DAILY_WORDS.length);
    expect(DAILY_WORDS.length).toBeGreaterThanOrEqual(730);
  });

  it('plays in list order, starting with SOLAR on day one', () => {
    expect(DAILY_ORDER).toBe(DAILY_WORDS);
    expect(DAILY_ORDER[0]).toBe('SOLAR');
  });

  it('is not alphabetical, so neighbouring days feel random', () => {
    const sorted = [...DAILY_WORDS].sort();
    const sameSpot = DAILY_WORDS.filter((w, i) => sorted[i] === w).length;
    expect(sameSpot).toBeLessThan(DAILY_WORDS.length / 20);
  });

  /**
   * Append-only: the words already scheduled must never change, or everyone's
   * daily word would. Adding words at the end keeps this passing. If it fails,
   * a scheduled word was edited, removed or moved: undo that instead of
   * updating these numbers.
   */
  it('never changes a word that is already scheduled', () => {
    const PINNED = 916;
    const PINNED_HASH = 5716592;
    let h = 0x811c9dc5;
    for (const ch of DAILY_WORDS.slice(0, PINNED).join(',')) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    expect(DAILY_WORDS.length).toBeGreaterThanOrEqual(PINNED);
    expect(h).toBe(PINNED_HASH);
  });
});

describe('days', () => {
  it('counts calendar days', () => {
    expect(dayNumberOf(1970, 1, 1)).toBe(0);
    expect(dayNumberOf(1970, 1, 2)).toBe(1);
    expect(dayNumberOf(2026, 12, 1) - dayNumberOf(2026, 11, 30)).toBe(1);
    expect(dayNumberOf(2028, 3, 1) - dayNumberOf(2028, 2, 28)).toBe(2); // leap year
  });

  it('reads the local calendar date, whatever the time of day', () => {
    const morning = new Date(2026, 11, 3, 0, 0, 1);
    const night = new Date(2026, 11, 3, 23, 59, 59);
    expect(localDay(morning)).toBe(dayNumberOf(2026, 12, 3));
    expect(localDay(night)).toBe(localDay(morning));
    expect(localDay(new Date(2026, 11, 4, 0, 0, 0))).toBe(localDay(morning) + 1);
  });

  it('numbers puzzles from launch day', () => {
    expect(puzzleNumber(LAUNCH_DAY)).toBe(1);
    expect(puzzleNumber(dayNumberOf(2026, 12, 25))).toBe(27);
  });
});

describe('wordForDay', () => {
  it('gives the same word for the same day, every time', () => {
    const day = dayNumberOf(2027, 4, 1);
    expect(wordForDay(day)).toBe(wordForDay(day));
    expect(wordForDay(LAUNCH_DAY)).toBe(DAILY_ORDER[0]);
  });

  it('never repeats a word until the whole list has been used', () => {
    const seen = new Set<string>();
    for (let d = 0; d < DAILY_ORDER.length; d++) seen.add(wordForDay(LAUNCH_DAY + d));
    expect(seen.size).toBe(DAILY_ORDER.length);
    expect(wordForDay(LAUNCH_DAY + DAILY_ORDER.length)).toBe(wordForDay(LAUNCH_DAY));
  });

  it('still works for dates before launch (a clock set wrong)', () => {
    expect(DAILY_ORDER).toContain(wordForDay(LAUNCH_DAY - 1));
    expect(wordForDay(LAUNCH_DAY - 1)).toBe(DAILY_ORDER[DAILY_ORDER.length - 1]);
  });
});

describe('grading', () => {
  it('marks each position', () => {
    expect(grade('RADAR', 'RADIO')).toEqual(['hit', 'hit', 'hit', 'miss', 'miss']);
    expect(grade('RADIO', 'RADIO').every((m) => m === 'hit')).toBe(true);
  });

  it('treats a short guess as misses at the end', () => {
    expect(grade('RA', 'RADIO')).toEqual(['hit', 'hit', 'miss', 'miss', 'miss']);
  });

  it('cleans guesses down to letters', () => {
    expect(cleanGuess(' ra-dio! ')).toBe('RADIO');
  });

  it('knows when a round is over', () => {
    expect(isFinished({ answer: 'OWL', guesses: ['OIL'] })).toBe(false);
    expect(isFinished({ answer: 'OWL', guesses: ['OIL', 'OWL'] })).toBe(true);
    const five = Array.from({ length: DAILY_ATTEMPTS }, () => 'OIL');
    expect(isFinished({ answer: 'OWL', guesses: five })).toBe(true);
    expect(isSolved({ answer: 'OWL', guesses: five })).toBe(false);
  });
});

describe('shareText', () => {
  it('draws hits and misses without giving the word away', () => {
    const text = shareText(12, { answer: 'RADIO', guesses: ['RADAR', 'RATIO', 'RADIO'] });
    expect(text).toBe(['Morse Daily #12 3/5', '●●●▬▬', '●●▬●●', '●●●●●'].join('\n'));
    expect(text).not.toMatch(/RADIO|RADAR|RATIO/);
  });

  it('shows X for a day that was not solved', () => {
    const guesses = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE'];
    const text = shareText(3, { answer: 'RADIO', guesses });
    expect(text.split('\n')[0]).toBe('Morse Daily #3 X/5');
    expect(text.split('\n')).toHaveLength(6);
  });
});

describe('streaks', () => {
  const d = LAUNCH_DAY;

  it('grows on consecutive solved days', () => {
    let s = NO_STREAK;
    s = recordDay(s, d, true);
    s = recordDay(s, d + 1, true);
    s = recordDay(s, d + 2, true);
    expect(s).toEqual({ count: 3, best: 3, lastDay: d + 2 });
  });

  it('starts over after a missed day, and remembers the best', () => {
    let s = recordDay(recordDay(NO_STREAK, d, true), d + 1, true);
    s = recordDay(s, d + 3, true);
    expect(s).toEqual({ count: 1, best: 2, lastDay: d + 3 });
  });

  it('breaks on a failed day', () => {
    let s = recordDay(recordDay(NO_STREAK, d, true), d + 1, false);
    expect(s.count).toBe(0);
    s = recordDay(s, d + 2, true);
    expect(s).toEqual({ count: 1, best: 1, lastDay: d + 2 });
  });

  it('ignores a day recorded twice or out of order', () => {
    const s = recordDay(NO_STREAK, d + 5, true);
    expect(recordDay(s, d + 5, true)).toBe(s);
    expect(recordDay(s, d + 4, true)).toBe(s);
  });

  it('lasts until the end of the next day', () => {
    const s = recordDay(NO_STREAK, d, true);
    expect(streakOn(s, d)).toBe(1);
    expect(streakOn(s, d + 1)).toBe(1);
    expect(streakOn(s, d + 2)).toBe(0);
    expect(streakOn(NO_STREAK, d)).toBe(0);
  });
});

describe('extra rounds', () => {
  const day = LAUNCH_DAY + 10;

  it('round 0 is the real daily', () => {
    expect(wordForRound(day, 0)).toBe(wordForDay(day));
  });

  it('gives a new word every round, never the daily, all different', () => {
    const words = Array.from({ length: 50 }, (_, r) => wordForRound(day, r));
    expect(new Set(words).size).toBe(50);
  });

  it('visits the whole list before repeating', () => {
    const n = DAILY_ORDER.length;
    const words = new Set(Array.from({ length: n }, (_, r) => wordForRound(day, r)));
    expect(words.size).toBe(n);
    expect(wordForRound(day, n)).toBe(wordForDay(day));
  });

  it('is the same on every device: same day and round, same word', () => {
    expect(wordForRound(day, 3)).toBe(wordForRound(day, 3));
    expect(wordForRound(day, 3)).not.toBe(wordForRound(day + 1, 3));
  });

  it('marks extra rounds in the shared result', () => {
    const text = shareText(5, { answer: 'OWL', guesses: ['OWL'] }, 2);
    expect(text.split('\n')[0]).toBe('Morse Daily #5 extra 2 1/5');
    expect(shareText(5, { answer: 'OWL', guesses: ['OWL'] }).split('\n')[0]).toBe('Morse Daily #5 1/5');
  });
});

describe('countdown to the next word', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilNextDay(new Date(2026, 11, 3, 23, 59, 30))).toBe(30_000);
    expect(msUntilNextDay(new Date(2026, 11, 3, 0, 0, 0))).toBe(86_400_000);
    expect(msUntilNextDay(new Date(2026, 11, 31, 12, 0, 0))).toBe(12 * 3_600_000);
  });

  it('formats as hours, minutes, seconds', () => {
    expect(clockText(0)).toBe('00:00:00');
    expect(clockText((5 * 3600 + 3 * 60 + 9) * 1000)).toBe('05:03:09');
    expect(clockText(1)).toBe('00:00:01');
    expect(clockText(-50)).toBe('00:00:00');
  });
});
