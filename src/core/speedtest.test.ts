import { describe, expect, it } from 'vitest';
import { charUnits, roundTenth, scoreRun, textUnits, wpmFor } from './speedtest';

describe('units', () => {
  it('counts a character the standard way', () => {
    expect(charUnits('E')).toBe(1);
    expect(charUnits('T')).toBe(3);
    expect(charUnits('0')).toBe(19); // five dahs and four gaps
  });

  it('makes PARIS (with its word gap) exactly 50 units', () => {
    expect(textUnits('PARIS') + 7).toBe(50);
  });

  it('adds 3 between characters and 7 between words', () => {
    expect(textUnits('EE')).toBe(1 + 3 + 1);
    expect(textUnits('E E')).toBe(1 + 7 + 1);
    expect(textUnits('')).toBe(0);
  });
});

describe('speed', () => {
  it('turns units and time into WPM', () => {
    // PARIS at 12 WPM: 50 units of 100 ms.
    expect(wpmFor(50, 5000)).toBe(12);
    expect(wpmFor(50, 0)).toBe(0);
    expect(wpmFor(0, 1000)).toBe(0);
  });

  it('scores a clean run at full speed', () => {
    const units = textUnits('OWL RADIO');
    const r = scoreRun(['OWL', 'RADIO'], ['OWL', 'RADIO'], units * 100);
    expect(r.gross).toBeCloseTo(12);
    expect(r.accuracy).toBe(1);
    expect(r.net).toBeCloseTo(12);
  });

  it('takes mistakes and missing letters off the net speed', () => {
    const units = textUnits('OWL RADIO');
    const r = scoreRun(['OWL', 'RADIO'], ['OWL', 'RAD'], units * 100);
    expect(r.accuracy).toBeCloseTo(6 / 8);
    expect(r.net).toBeCloseTo(12 * (6 / 8));
    expect(scoreRun(['OWL'], ['OIL'], 1000).accuracy).toBeCloseTo(2 / 3);
  });

  it('keeps records to a tenth', () => {
    expect(roundTenth(17.349)).toBe(17.3);
    expect(roundTenth(17.35)).toBe(17.4);
  });
});
