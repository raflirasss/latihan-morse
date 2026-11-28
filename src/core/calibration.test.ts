import { describe, expect, it } from 'vitest';
import { calibrateThreshold, median } from './calibration';

const LIMITS = { min: 80, max: 600 };

describe('median', () => {
  it('handles odd, even and unsorted input', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
    expect(median([])).toBeNaN();
  });
});

describe('calibrateThreshold', () => {
  it('puts the threshold at the midpoint between taps and holds', () => {
    const result = calibrateThreshold([90, 100, 110, 95, 105], [380, 400, 420, 390, 410], LIMITS);
    expect(result).toEqual({ ok: true, tapMs: 100, holdMs: 400, threshold: 250 });
  });

  it('shrugs off one fumbled press', () => {
    const result = calibrateThreshold([90, 100, 110, 95, 900], [380, 400, 420, 390, 60], LIMITS);
    expect(result).toMatchObject({ ok: true, tapMs: 100, holdMs: 390, threshold: 245 });
  });

  it('clamps to the allowed range', () => {
    const slow = calibrateThreshold([500, 500, 500, 500, 500], [2000, 2000, 2000, 2000, 2000], LIMITS);
    expect(slow).toMatchObject({ ok: true, threshold: 600 });
    const quick = calibrateThreshold([10, 10, 10, 10, 10], [80, 80, 80, 80, 80], LIMITS);
    expect(quick).toMatchObject({ ok: true, threshold: 80 });
  });

  it('needs five of each', () => {
    expect(calibrateThreshold([100, 100], [400, 400, 400, 400, 400], LIMITS)).toEqual({ ok: false, reason: 'too-few' });
    expect(calibrateThreshold([100, 100, 100, 100, 100], [], LIMITS)).toEqual({ ok: false, reason: 'too-few' });
  });

  it('refuses when holds are not clearly longer than taps', () => {
    const same = calibrateThreshold([150, 150, 150, 150, 150], [170, 170, 170, 170, 170], LIMITS);
    expect(same).toEqual({ ok: false, reason: 'too-close' });
    const swapped = calibrateThreshold([400, 400, 400, 400, 400], [100, 100, 100, 100, 100], LIMITS);
    expect(swapped).toEqual({ ok: false, reason: 'too-close' });
  });
});
