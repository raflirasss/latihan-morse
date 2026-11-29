import { describe, expect, it } from 'vitest';
import { TWO_FINGER_MS, twoFingerPartner } from './keyer';

describe('twoFingerPartner', () => {
  it('pairs a second finger that lands right after the first', () => {
    const downs = new Map([['pointer:1', 1000]]);
    expect(twoFingerPartner(downs, 1000)).toBe('pointer:1');
    expect(twoFingerPartner(downs, 1000 + TWO_FINGER_MS)).toBe('pointer:1');
  });

  it('leaves a finger that has been holding longer alone (that is a dah)', () => {
    const downs = new Map([['pointer:1', 1000]]);
    expect(twoFingerPartner(downs, 1000 + TWO_FINGER_MS + 1)).toBeNull();
  });

  it('finds nothing with no finger down', () => {
    expect(twoFingerPartner(new Map(), 500)).toBeNull();
  });

  it('ignores timestamps from the future', () => {
    expect(twoFingerPartner(new Map([['pointer:1', 2000]]), 1990)).toBeNull();
  });
});
