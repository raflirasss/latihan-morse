/**
 * Versioned localStorage. Everything the app remembers lives in one JSON
 * document under one key. Storage can be missing, full or blocked (private
 * windows), so every access is wrapped and the app simply runs on defaults.
 */

import { DAILY_ATTEMPTS, NO_STREAK, cleanGuess, type Streak } from '../core/daily';
import { LEVELS } from '../core/progression';
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '../core/settings';
import { sanitizeStats, type StatsData } from '../core/stats';

const KEY = 'morse-code-trainer';
export const SCHEMA_VERSION = 3;

/** The daily record as it stood before a day was counted, so that day can be undone. */
export interface DailyUndo {
  day: number;
  streak: Streak;
  played: number;
  won: number;
}

export interface DailySave {
  /** The day the guesses belong to. */
  day: number | null;
  guesses: string[];
  streak: Streak;
  /** Days finished, and days solved, ever. */
  played: number;
  won: number;
  /** Saved when a day is finished: what to go back to if it is reset. */
  undo: DailyUndo | null;
}

export interface ProgressSave {
  /** Learn levels finished, in order. */
  completed: number;
  /** Longest run of right answers in Learn and practice. */
  bestCombo: number;
  /** Challenge mode. */
  challengeBest: number;
  challengePlayed: number;
}

export interface SaveFile {
  version: number;
  settings: Settings;
  stats: StatsData;
  daily: DailySave;
  progress: ProgressSave;
}

export const EMPTY_PROGRESS: ProgressSave = { completed: 0, bestCombo: 0, challengeBest: 0, challengePlayed: 0 };

export function sanitizeProgress(raw: unknown): ProgressSave {
  if (typeof raw !== 'object' || raw === null) return { ...EMPTY_PROGRESS };
  const r = raw as Record<string, unknown>;
  return {
    completed: Math.min(LEVELS.length, int(r.completed) ?? 0),
    bestCombo: int(r.bestCombo) ?? 0,
    challengeBest: int(r.challengeBest) ?? 0,
    challengePlayed: int(r.challengePlayed) ?? 0,
  };
}

export const EMPTY_DAILY: DailySave = { day: null, guesses: [], streak: NO_STREAK, played: 0, won: 0, undo: null };

const int = (v: unknown, min = 0): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min ? v : null;

function sanitizeStreak(raw: unknown): Streak {
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const count = int(s.count) ?? 0;
  return { count, best: Math.max(count, int(s.best) ?? 0), lastDay: int(s.lastDay) };
}

function sanitizeUndo(raw: unknown): DailyUndo | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const day = int(r.day);
  if (day === null) return null;
  const played = int(r.played) ?? 0;
  return { day, streak: sanitizeStreak(r.streak), played, won: Math.min(played, int(r.won) ?? 0) };
}

export function sanitizeDaily(raw: unknown): DailySave {
  if (typeof raw !== 'object' || raw === null) return { ...EMPTY_DAILY };
  const r = raw as Record<string, unknown>;
  const guesses = Array.isArray(r.guesses)
    ? r.guesses
        .filter((g): g is string => typeof g === 'string')
        .map(cleanGuess)
        .filter((g) => g.length > 0 && g.length <= 12)
        .slice(0, DAILY_ATTEMPTS)
    : [];
  const played = int(r.played) ?? 0;
  return {
    day: int(r.day),
    guesses,
    streak: sanitizeStreak(r.streak),
    played,
    won: Math.min(played, int(r.won) ?? 0),
    undo: sanitizeUndo(r.undo),
  };
}

/**
 * Wipe a day's round so it can be played again. If that day was already
 * counted, its effect on the streak and the played / solved record is taken
 * back too, so replaying never counts a day twice.
 */
export function resetDay(daily: DailySave, day: number): DailySave {
  const cleared = { ...daily, day, guesses: [] };
  if (daily.undo === null || daily.undo.day !== day) return cleared;
  const { streak, played, won } = daily.undo;
  return { ...cleared, streak, played, won, undo: null };
}

/**
 * Bring any stored document up to the current schema. Unknown or damaged data
 * falls back to defaults field by field rather than being thrown away whole.
 *
 * v1: settings only. v2: adds stats and the daily challenge. v3: adds learning progress.
 */
export function migrate(data: unknown): SaveFile {
  const doc = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  return {
    version: SCHEMA_VERSION,
    settings: sanitizeSettings(doc.settings),
    stats: sanitizeStats(doc.stats),
    daily: sanitizeDaily(doc.daily),
    progress: sanitizeProgress(doc.progress),
  };
}

function fresh(): SaveFile {
  return {
    version: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    stats: {},
    daily: { ...EMPTY_DAILY },
    progress: { ...EMPTY_PROGRESS },
  };
}

function load(): SaveFile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    // Blocked storage or broken JSON: start fresh.
  }
  return fresh();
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

function write(next: SaveFile): void {
  file = next;
  save(next);
}

// Settings

export function getSettings(): Settings {
  return current().settings;
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = sanitizeSettings({ ...current().settings, ...patch });
  write({ ...current(), settings: next });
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

// Stats

export function getStats(): StatsData {
  return current().stats;
}

export function updateStats(change: (stats: StatsData) => StatsData): void {
  write({ ...current(), stats: change(current().stats) });
}

/** Forget every per-letter number. Settings, streaks and levels are kept. */
export function resetStats(): void {
  write({ ...current(), stats: {} });
}

// Daily challenge

export function getDaily(): DailySave {
  return current().daily;
}

export function setDaily(daily: DailySave): void {
  write({ ...current(), daily });
}

// Learning progress and challenge records

export function getProgress(): ProgressSave {
  return current().progress;
}

export function updateProgress(change: (progress: ProgressSave) => ProgressSave): ProgressSave {
  const next = sanitizeProgress(change(current().progress));
  write({ ...current(), progress: next });
  return next;
}
