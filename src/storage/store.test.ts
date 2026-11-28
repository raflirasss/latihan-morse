import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings';
import { SCHEMA_VERSION, migrate } from './store';

describe('migrate', () => {
  it('builds a current document from nothing', () => {
    expect(migrate(null)).toEqual({ version: SCHEMA_VERSION, settings: DEFAULT_SETTINGS });
    expect(migrate('corrupt')).toEqual({ version: SCHEMA_VERSION, settings: DEFAULT_SETTINGS });
  });

  it('keeps valid settings from a version 1 document', () => {
    const doc = migrate({ version: 1, settings: { ...DEFAULT_SETTINGS, toneHz: 640, uiSounds: false } });
    expect(doc.settings.toneHz).toBe(640);
    expect(doc.settings.uiSounds).toBe(false);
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
