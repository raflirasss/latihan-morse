import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, LIMITS, sanitizeSettings } from './settings';

describe('sanitizeSettings', () => {
  it('falls back to defaults for anything that is not an object', () => {
    for (const junk of [null, undefined, 42, 'nope', [], true]) {
      expect(sanitizeSettings(junk)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('starts from the timing the brief asks for', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      toneHz: 1000,
      wpm: 12,
      dotDashThreshold: 200,
      letterCommit: 600,
      wordCommit: 1400,
      pathHold: 900,
    });
  });

  it('keeps valid values and fills in missing ones', () => {
    const s = sanitizeSettings({ toneHz: 700, showLabels: false });
    expect(s.toneHz).toBe(700);
    expect(s.showLabels).toBe(false);
    expect(s.volume).toBe(DEFAULT_SETTINGS.volume);
  });

  it('clamps numbers into range and rounds them', () => {
    const s = sanitizeSettings({ toneHz: 99_999, volume: -3, wpm: 12.6, dotDashThreshold: 1 });
    expect(s.toneHz).toBe(LIMITS.toneHz.max);
    expect(s.volume).toBe(0);
    expect(s.wpm).toBe(13);
    expect(s.dotDashThreshold).toBe(LIMITS.dotDashThreshold.min);
  });

  it('rejects wrong types instead of coercing them', () => {
    const s = sanitizeSettings({ toneHz: '880', volume: NaN, wpm: Infinity, uiSounds: 'yes', reduceMotion: 1 });
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the word pause clearly longer than the letter pause', () => {
    const s = sanitizeSettings({ letterCommit: 1500, wordCommit: 1000 });
    expect(s.letterCommit).toBe(1500);
    expect(s.wordCommit).toBe(1700);
  });

  it('never lets the overall speed exceed the character speed', () => {
    expect(sanitizeSettings({ wpm: 10, overallWpm: 25 }).overallWpm).toBe(10);
    expect(sanitizeSettings({ wpm: 20, overallWpm: 6 }).overallWpm).toBe(6);
  });

  it('drops unknown keys', () => {
    expect(sanitizeSettings({ hacked: true })).toEqual(DEFAULT_SETTINGS);
  });

  it('is idempotent', () => {
    const once = sanitizeSettings({ letterCommit: 1950, wordCommit: 700, wpm: 7, overallWpm: 30 });
    expect(sanitizeSettings(once)).toEqual(once);
  });

  it('keys with the mouse unless keyboard is chosen', () => {
    expect(DEFAULT_SETTINGS.keyWith).toBe('mouse');
    expect(sanitizeSettings({ keyWith: 'keyboard' }).keyWith).toBe('keyboard');
    expect(sanitizeSettings({ keyWith: 'feet' }).keyWith).toBe('mouse');
    expect(sanitizeSettings({ keyWith: 1 }).keyWith).toBe('mouse');
  });
});
