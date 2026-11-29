import { describe, expect, it } from 'vitest';
import {
  HEARD_WINDOW,
  KEYED_WINDOW,
  accuracy,
  hardestToHear,
  hasAnyStats,
  letterUnits,
  recordGuess,
  recordHeard,
  recordKeyed,
  sanitizeStats,
  slowestToKey,
  smoothedRate,
  speedWpm,
  weakness,
  type StatsData,
} from './stats';

describe('letterUnits', () => {
  it('counts dits, dahs and the gaps between them', () => {
    expect(letterUnits('E')).toBe(1);
    expect(letterUnits('T')).toBe(3);
    expect(letterUnits('A')).toBe(5); // 1 + gap + 3
    expect(letterUnits('H')).toBe(7);
    expect(letterUnits('O')).toBe(11);
  });
});

describe('hearing', () => {
  it('counts right and wrong', () => {
    let data: StatsData = {};
    data = recordHeard(data, 'K', true);
    data = recordHeard(data, 'K', false);
    data = recordHeard(data, 'K', true);
    expect(accuracy(data.K)).toEqual({ right: 2, total: 3, rate: 2 / 3 });
    expect(accuracy(data.E)).toBeNull();
  });

  it('does not change the data it was given', () => {
    const before: StatsData = {};
    recordHeard(before, 'A', true);
    expect(before).toEqual({});
  });

  it('keeps only the most recent results', () => {
    let data: StatsData = {};
    for (let i = 0; i < HEARD_WINDOW; i++) data = recordHeard(data, 'Q', false);
    for (let i = 0; i < HEARD_WINDOW; i++) data = recordHeard(data, 'Q', true);
    expect(accuracy(data.Q)).toEqual({ right: HEARD_WINDOW, total: HEARD_WINDOW, rate: 1 });
  });

  it('scores a guess position by position', () => {
    const data = recordGuess({}, 'RADAR', 'RADIO');
    expect(accuracy(data.R)?.right).toBe(1);
    expect(accuracy(data.I)).toEqual({ right: 0, total: 1, rate: 0 });
    expect(accuracy(data.O)).toEqual({ right: 0, total: 1, rate: 0 });
    // Letters only in the guess are not part of the answer and are not recorded.
    expect(data.Z).toBeUndefined();
  });

  it('counts repeated letters once per position', () => {
    const data = recordGuess({}, 'LEVEL', 'LEVEL');
    expect(accuracy(data.L)).toEqual({ right: 2, total: 2, rate: 1 });
    expect(accuracy(data.E)?.total).toBe(2);
  });

  it('smooths small samples towards one half', () => {
    expect(smoothedRate({ right: 1, total: 1, rate: 1 })).toBeCloseTo(2 / 3);
    expect(smoothedRate({ right: 0, total: 1, rate: 0 })).toBeCloseTo(1 / 3);
    expect(smoothedRate({ right: 90, total: 100, rate: 0.9 })).toBeCloseTo(91 / 102);
  });
});

describe('keying speed', () => {
  it('converts a keying time into WPM', () => {
    // A at 12 WPM: 5 units of 100 ms.
    const data = recordKeyed({}, 'A', 500);
    expect(data.A?.keyed).toEqual([100]);
    expect(speedWpm(data.A)).toBe(12);
  });

  it('uses the median, so one fumble does not wreck the number', () => {
    let data: StatsData = {};
    for (const ms of [100, 100, 100, 100, 500]) data = recordKeyed(data, 'E', ms);
    expect(speedWpm(data.E)).toBe(12);
  });

  it('drops slips and stalls', () => {
    expect(recordKeyed({}, 'E', 5)).toEqual({});
    expect(recordKeyed({}, 'E', 900)).toEqual({});
    expect(recordKeyed({}, 'E', NaN)).toEqual({});
    expect(recordKeyed({}, 'E', -40)).toEqual({});
  });

  it('keeps only the most recent speeds', () => {
    let data: StatsData = {};
    for (let i = 0; i < KEYED_WINDOW + 5; i++) data = recordKeyed(data, 'T', 300);
    expect(data.T?.keyed).toHaveLength(KEYED_WINDOW);
  });

  it('reports no speed without data', () => {
    expect(speedWpm(undefined)).toBeNull();
  });
});

describe('weakest letters', () => {
  const heard = (data: StatsData, letter: 'A' | 'B' | 'C' | 'D', results: string) =>
    Array.from(results).reduce((d, r) => recordHeard(d, letter, r === '1'), data);

  it('lists the letters heard wrong most often, worst first', () => {
    let data: StatsData = {};
    data = heard(data, 'A', '1111');
    data = heard(data, 'B', '0001');
    data = heard(data, 'C', '0111');
    data = heard(data, 'D', '00'); // too few to judge
    expect(hardestToHear(data)).toEqual(['B', 'C']);
  });

  it('leaves out letters that were never missed', () => {
    expect(hardestToHear(heard({}, 'A', '11111'))).toEqual([]);
  });

  it('lists the slowest letters', () => {
    let data: StatsData = {};
    for (let i = 0; i < 3; i++) {
      data = recordKeyed(data, 'E', 100); // 12 WPM
      data = recordKeyed(data, 'T', 600); // 6 WPM
      data = recordKeyed(data, 'A', 400); // 15 WPM
    }
    data = recordKeyed(data, 'M', 900); // only one sample
    expect(slowestToKey(data)).toEqual(['T', 'E', 'A']);
    expect(slowestToKey(data, 1)).toEqual(['T']);
  });

  it('knows whether there is anything to show', () => {
    expect(hasAnyStats({})).toBe(false);
    expect(hasAnyStats(recordKeyed({}, 'E', 100))).toBe(true);
  });
});

describe('weakness', () => {
  it('is highest for letters you keep missing', () => {
    let data: StatsData = {};
    for (let i = 0; i < 10; i++) {
      data = recordHeard(data, 'A', true);
      data = recordHeard(data, 'B', false);
    }
    expect(weakness(data, 'A')).toBeCloseTo(1 + 2 * (1 / 12));
    expect(weakness(data, 'B')).toBeCloseTo(1 + 2 * (11 / 12));
    expect(weakness(data, 'B')).toBeGreaterThan(weakness(data, 'A'));
  });

  it('gives unheard letters a small nudge', () => {
    expect(weakness({}, 'Q')).toBe(1.3);
  });

  it('adds up to half a point for keying slower than usual', () => {
    let data: StatsData = {};
    for (const l of ['E', 'I', 'S'] as const) data = recordKeyed(data, l, 100 * letterUnits(l)); // 12 WPM
    data = recordKeyed(data, 'T', 600 * 3); // 2 WPM: far slower
    expect(weakness(data, 'E')).toBe(1.3);
    expect(weakness(data, 'T')).toBeCloseTo(1.8);
  });
});

describe('sanitizeStats', () => {
  it('keeps valid records and repairs or drops the rest', () => {
    const clean = sanitizeStats({
      A: { heard: '10x1', keyed: [100, 'fast', 5, 9999, 120.4] },
      B: { heard: 7, keyed: null },
      nope: { heard: '1', keyed: [] },
      C: 'broken',
    });
    expect(clean).toEqual({ A: { heard: '101', keyed: [100, 120] } });
  });

  it('turns junk into empty stats', () => {
    for (const junk of [null, undefined, 3, 'x', []]) expect(sanitizeStats(junk)).toEqual({});
  });

  it('trims oversized windows', () => {
    const clean = sanitizeStats({ E: { heard: '1'.repeat(100), keyed: Array(50).fill(100) } });
    expect(clean.E?.heard).toHaveLength(HEARD_WINDOW);
    expect(clean.E?.keyed).toHaveLength(KEYED_WINDOW);
  });
});
