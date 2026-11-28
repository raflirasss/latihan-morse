/**
 * Versioned localStorage. Everything the app remembers lives in one JSON
 * document under one key. Storage can be missing, full or blocked (private
 * windows), so every access is wrapped and the app simply runs on defaults.
 */

import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '../core/settings';

const KEY = 'morse-code-trainer';
export const SCHEMA_VERSION = 1;

interface SaveFile {
  version: number;
  settings: Settings;
}

/**
 * Bring any stored document up to the current schema. Unknown or damaged data
 * falls back to defaults field by field rather than being thrown away whole.
 */
export function migrate(data: unknown): SaveFile {
  const doc = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  // Version 1 is the first schema. Later versions add their upgrade steps here.
  return { version: SCHEMA_VERSION, settings: sanitizeSettings(doc.settings) };
}

function load(): SaveFile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    // Blocked storage or broken JSON: start fresh.
  }
  return { version: SCHEMA_VERSION, settings: { ...DEFAULT_SETTINGS } };
}

function save(file: SaveFile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(file));
  } catch {
    // Nothing to do; the session keeps working from memory.
  }
}

let file: SaveFile | null = null;
const listeners = new Set<(settings: Settings) => void>();

function current(): SaveFile {
  file ??= load();
  return file;
}

export function getSettings(): Settings {
  return current().settings;
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = sanitizeSettings({ ...current().settings, ...patch });
  file = { ...current(), settings: next };
  save(file);
  for (const listener of listeners) listener(next);
  return next;
}

export function resetSettings(): Settings {
  return setSettings({ ...DEFAULT_SETTINGS });
}

/** Subscribe to settings changes. Returns the unsubscribe function. */
export function onSettings(listener: (settings: Settings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
