import { describe, expect, it } from 'vitest';
import { CLASSIC_PLAYBACK, DEFAULT_TIMING, playbackFromWpm, unitFromWpm, wpmFromUnit } from './timing';
import { buildTimeline } from './timeline';

describe('defaults', () => {
  it('keeps the values measured from the reference video', () => {
    expect(DEFAULT_TIMING.toneHz).toBe(1000);
    expect(CLASSIC_PLAYBACK).toEqual({
      dot: 100,
      dash: 340,
      intraGap: 200,
      letterGap: 1650,
      wordGap: 2800,
      pathHold: 900,
    });
    expect(DEFAULT_TIMING.input).toEqual({
      dotDashThreshold: 200,
      letterCommit: 600,
      wordCommit: 1400,
      pathHold: 900,
    });
  });

  it('does not share the classic object with the defaults', () => {
    expect(CLASSIC_PLAYBACK).not.toBe(DEFAULT_TIMING.playback);
  });
});

describe('WPM', () => {
  it('converts between WPM and unit length', () => {
    expect(unitFromWpm(12)).toBe(100);
    expect(unitFromWpm(20)).toBe(60);
    expect(wpmFromUnit(DEFAULT_TIMING.unit)).toBe(12);
    expect(wpmFromUnit(unitFromWpm(17))).toBeCloseTo(17);
  });

  it('rejects nonsense speeds', () => {
    expect(() => unitFromWpm(0)).toThrow(RangeError);
    expect(() => unitFromWpm(-5)).toThrow(RangeError);
    expect(() => unitFromWpm(NaN)).toThrow(RangeError);
    expect(() => playbackFromWpm(20, 0)).toThrow(RangeError);
  });

  it('uses the standard 1 / 3 / 1 / 3 / 7 proportions', () => {
    expect(playbackFromWpm(12)).toEqual({
      dot: 100,
      dash: 300,
      intraGap: 100,
      letterGap: 300,
      wordGap: 700,
      pathHold: 900,
    });
    const fast = playbackFromWpm(24);
    expect(fast.dot).toBe(50);
    expect(fast.dash).toBe(150);
    expect(fast.wordGap).toBe(350);
  });

  it('makes PARIS take exactly one word-slot at any speed', () => {
    for (const wpm of [5, 12, 13, 20, 30]) {
      const t = playbackFromWpm(wpm);
      const twoWords = buildTimeline('PARIS PARIS', t);
      // Start of the second PARIS = one full 50-unit word.
      expect(twoWords.letters[5]!.start).toBeCloseTo(60_000 / wpm, 6);
    }
  });
});

describe('Farnsworth spacing', () => {
  it('keeps the characters at full speed and stretches only the gaps', () => {
    const plain = playbackFromWpm(18);
    const roomy = playbackFromWpm(18, 5);
    expect(roomy.dot).toBe(plain.dot);
    expect(roomy.dash).toBe(plain.dash);
    expect(roomy.intraGap).toBe(plain.intraGap);
    expect(roomy.letterGap).toBeGreaterThan(plain.letterGap);
    expect(roomy.wordGap / roomy.letterGap).toBeCloseTo(7 / 3);
  });

  it('matches the ARRL formula (18 WPM characters at 5 WPM overall)', () => {
    // t_a = (60c - 37.2s) / (s * c) seconds; letter gap = 3 t_a / 19, word gap = 7 t_a / 19.
    const ta = ((60 * 18 - 37.2 * 5) / (5 * 18)) * 1000;
    const roomy = playbackFromWpm(18, 5);
    expect(roomy.letterGap).toBeCloseTo((3 * ta) / 19, 6);
    expect(roomy.wordGap).toBeCloseTo((7 * ta) / 19, 6);
  });

  it('paces PARIS at the overall speed', () => {
    const twoWords = buildTimeline('PARIS PARIS', playbackFromWpm(20, 8));
    expect(twoWords.letters[5]!.start).toBeCloseTo(60_000 / 8, 6);
  });

  it('changes nothing when the overall speed is not slower', () => {
    expect(playbackFromWpm(15, 15)).toEqual(playbackFromWpm(15));
    expect(playbackFromWpm(15, 25)).toEqual(playbackFromWpm(15));
  });
});
