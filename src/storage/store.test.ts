import { describe, expect, it } from 'vitest';
import { LEVELS } from '../core/progression';
import { DEFAULT_SETTINGS } from '../core/settings';
import {
  EMPTY_DAILY,
  EMPTY_PROGRESS,
  SCHEMA_VERSION,
  migrate,
  nextRound,
  retryRound,
  sanitizeDaily,
  sanitizeProgress,
  type DailySave,
} from './store';

describe('migrate', () => {
  it('builds a current document from nothing', () => {
    const empty = {
      version: SCHEMA_VERSION,
      settings: DEFAULT_SETTINGS,
      stats: {},
      daily: EMPTY_DAILY,
      progress: EMPTY_PROGRESS,
    };
    expect(migrate(null)).toEqual(empty);
    expect(migrate('corrupt')).toEqual(empty);
  });

  it('upgrades a version 1 document, keeping its settings', () => {
    const doc = migrate({ version: 1, settings: { ...DEFAULT_SETTINGS, toneHz: 640, uiSounds: false } });
    expect(doc.version).toBe(SCHEMA_VERSION);
    expect(doc.settings.toneHz).toBe(640);
    expect(doc.settings.uiSounds).toBe(false);
    expect(doc.stats).toEqual({});
    expect(doc.daily).toEqual(EMPTY_DAILY);
    expect(doc.progress).toEqual(EMPTY_PROGRESS);
  });

  it('upgrades a version 2 document without losing its stats or streak', () => {
    const doc = migrate({ version: 2, stats: { T: { heard: '1', keyed: [] } }, daily: { played: 4, won: 3 } });
    expect(doc.stats.T?.heard).toBe('1');
    expect(doc.daily.played).toBe(4);
    expect(doc.progress).toEqual(EMPTY_PROGRESS);
  });

  it('keeps learning progress from a version 3 document', () => {
    const progress = { completed: 3, bestCombo: 17, challengeBest: 88, challengePlayed: 5, introDone: true, speedBest10: 183 };
    expect(migrate({ version: 3, progress }).progress).toEqual(progress);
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
      round: 0,
      helped: false,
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

describe('sanitizeProgress', () => {
  it('never claims more levels than exist', () => {
    expect(sanitizeProgress({ completed: 999 }).completed).toBe(LEVELS.length);
  });

  it('drops negative and fractional numbers', () => {
    expect(sanitizeProgress({ completed: -1, bestCombo: 2.5, challengeBest: '9' })).toEqual(EMPTY_PROGRESS);
  });
});

describe('nextRound', () => {
  const finished: DailySave = {
    day: 100,
    guesses: ['RADAR', 'RADIO'],
    streak: { count: 3, best: 3, lastDay: 100 },
    played: 8,
    won: 6,
    round: 0,
    helped: false,
  };

  it('moves to a fresh round and leaves the streak and record alone', () => {
    expect(nextRound(finished, 100)).toEqual({ ...finished, guesses: [], round: 1 });
    expect(nextRound({ ...finished, round: 4 }, 100).round).toBe(5);
  });

  it('starts at round 1 on a day with no save yet', () => {
    expect(nextRound({ ...finished, day: 99, round: 7 }, 100)).toMatchObject({ day: 100, round: 1, guesses: [] });
  });

  it('keeps the round through storage, and repairs a bad one', () => {
    expect(sanitizeDaily(JSON.parse(JSON.stringify({ ...finished, round: 2 }))).round).toBe(2);
    expect(sanitizeDaily({ ...finished, round: -3 }).round).toBe(0);
  });
});

describe('helped rounds', () => {
  const helped: DailySave = {
    day: 100,
    guesses: ['RADIO'],
    streak: { count: 2, best: 2, lastDay: 99 },
    played: 3,
    won: 2,
    round: 0,
    helped: true,
  };

  it('keeps the helped flag through storage, so a reload cannot clear it', () => {
    expect(sanitizeDaily(JSON.parse(JSON.stringify(helped))).helped).toBe(true);
    expect(sanitizeDaily({ ...helped, helped: 'yes' }).helped).toBe(false);
  });

  it('retries the same word from scratch, letters hidden, record untouched', () => {
    expect(retryRound(helped, 100)).toEqual({ ...helped, guesses: [], helped: false });
  });

  it('a new word is never helped to start with', () => {
    expect(nextRound(helped, 100).helped).toBe(false);
  });
});
