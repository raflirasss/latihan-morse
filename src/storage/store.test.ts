import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings';
import { EMPTY_DAILY, SCHEMA_VERSION, migrate, sanitizeDaily } from './store';

describe('migrate', () => {
  it('builds a current document from nothing', () => {
    const empty = { version: SCHEMA_VERSION, settings: DEFAULT_SETTINGS, stats: {}, daily: EMPTY_DAILY };
    expect(migrate(null)).toEqual(empty);
    expect(migrate('corrupt')).toEqual(empty);
  });

  it('upgrades a version 1 document, keeping its settings', () => {
    const doc = migrate({ version: 1, settings: { ...DEFAULT_SETTINGS, toneHz: 640, uiSounds: false } });
    expect(doc.version).toBe(2);
    expect(doc.settings.toneHz).toBe(640);
    expect(doc.settings.uiSounds).toBe(false);
    expect(doc.stats).toEqual({});
    expect(doc.daily).toEqual(EMPTY_DAILY);
  });

  it('keeps stats and daily progress from a version 2 document', () => {
    const doc = migrate({
      version: 2,
      settings: DEFAULT_SETTINGS,
      stats: { E: { heard: '11', keyed: [100] } },
      daily: { day: 20800, guesses: ['radar'], streak: { count: 2, best: 5, lastDay: 20799 }, played: 6, won: 5 },
    });
    expect(doc.stats).toEqual({ E: { heard: '11', keyed: [100] } });
    expect(doc.daily).toEqual({
      day: 20800,
      guesses: ['RADAR'],
      streak: { count: 2, best: 5, lastDay: 20799 },
      played: 6,
      won: 5,
    });
  });

  it('repairs damaged fields instead of discarding the whole save', () => {
    const doc = migrate({ version: 1, settings: { toneHz: 'loud', volume: 35 } });
    expect(doc.settings.toneHz).toBe(DEFAULT_SETTINGS.toneHz);
    expect(doc.settings.volume).toBe(35);
  });

  it('survives a document from a newer, unknown version', () => {
    const doc = migrate({ version: 99, settings: { volume: 20, somethingNew: [1, 2, 3] } });
    expect(doc.version).toBe(SCHEMA_VERSION);
    expect(doc.settings.volume).toBe(20);
    expect(doc.settings).not.toHaveProperty('somethingNew');
  });
});

describe('sanitizeDaily', () => {
  it('cleans guesses and caps them at five', () => {
    const daily = sanitizeDaily({ day: 1, guesses: ['a b', 3, '', '!!', 'c', 'd', 'e', 'f', 'g', 'h'] });
    expect(daily.guesses).toEqual(['AB', 'C', 'D', 'E', 'F']);
  });

  it('rejects impossible numbers', () => {
    const daily = sanitizeDaily({ day: -4, played: 2, won: 9, streak: { count: 7, best: 3, lastDay: 1.5 } });
    expect(daily.day).toBeNull();
    expect(daily.won).toBe(2);
    expect(daily.streak).toEqual({ count: 7, best: 7, lastDay: null });
  });
});
