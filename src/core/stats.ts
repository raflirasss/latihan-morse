/**
 * Per-letter statistics. Two things are tracked for every letter:
 *
 * - hearing: was it recognised when it was played to you (right / wrong)?
 * - keying: how fast you key it, as a speed in WPM.
 *
 * Only the most recent results are kept, so the numbers follow you as you
 * improve instead of averaging over everything you ever did.
 */

import { LETTERS, MORSE, isLetter, type Letter } from './morse';

/** How many recent hearing results count, per letter. */
export const HEARD_WINDOW = 40;
/** How many recent keying speeds count, per letter. */
export const KEYED_WINDOW = 20;
/** Fewer results than this and a letter is not judged yet. */
export const MIN_SAMPLES = 3;

export interface LetterRecord {
  /** Recent hearing results, oldest first: "1" right, "0" wrong. */
  heard: string;
  /** Recent keying speeds in ms per Morse unit, oldest first. */
  keyed: number[];
}

export type StatsData = Partial<Record<Letter, LetterRecord>>;

const EMPTY: LetterRecord = { heard: '', keyed: [] };

/**
 * A letter's length in Morse units, from its first signal to its last:
 * dits are 1, dahs are 3, and the gap between two signals is 1.
 */
export function letterUnits(letter: Letter): number {
  const code = MORSE[letter];
  let units = code.length - 1;
  for (const s of code) units += s === '.' ? 1 : 3;
  return units;
}

export function recordHeard(data: StatsData, letter: Letter, right: boolean): StatsData {
  const rec = data[letter] ?? EMPTY;
  const heard = (rec.heard + (right ? '1' : '0')).slice(-HEARD_WINDOW);
  return { ...data, [letter]: { ...rec, heard } };
}

/**
 * Record how long a letter took to key, from its first press to its last
 * release. Implausible times (faster than 60 WPM or slower than 2 WPM) are
 * dropped; they are slips and stalls, not speed.
 */
export function recordKeyed(data: StatsData, letter: Letter, ms: number): StatsData {
  if (!Number.isFinite(ms) || ms <= 0) return data;
  const unitMs = ms / letterUnits(letter);
  if (unitMs < 1200 / 60 || unitMs > 1200 / 2) return data;
  const rec = data[letter] ?? EMPTY;
  const keyed = [...rec.keyed, Math.round(unitMs)].slice(-KEYED_WINDOW);
  return { ...data, [letter]: { ...rec, keyed } };
}

/** Record every letter of a guess against the answer, position by position. */
export function recordGuess(data: StatsData, guess: string, answer: string): StatsData {
  let next = data;
  Array.from(answer).forEach((ch, i) => {
    if (isLetter(ch)) next = recordHeard(next, ch, guess[i] === ch);
  });
  return next;
}

export interface Accuracy {
  right: number;
  total: number;
  rate: number;
}

export function accuracy(rec: LetterRecord | undefined): Accuracy | null {
  if (!rec || rec.heard.length === 0) return null;
  let right = 0;
  for (const ch of rec.heard) if (ch === '1') right++;
  return { right, total: rec.heard.length, rate: right / rec.heard.length };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Typical keying speed in WPM (median of recent letters), or null without data. */
export function speedWpm(rec: LetterRecord | undefined): number | null {
  if (!rec || rec.keyed.length === 0) return null;
  return 1200 / median(rec.keyed);
}

/**
 * Accuracy pulled towards 50% while there is little evidence, so one lucky or
 * unlucky try does not put a letter at the top or bottom of the list.
 */
export function smoothedRate(acc: Accuracy): number {
  return (acc.right + 1) / (acc.total + 2);
}

/** The letters heard wrong most often, worst first. Needs MIN_SAMPLES per letter. */
export function hardestToHear(data: StatsData, count = 5): Letter[] {
  return LETTERS.flatMap((letter) => {
    const acc = accuracy(data[letter]);
    return acc && acc.total >= MIN_SAMPLES && acc.right < acc.total ? [{ letter, score: smoothedRate(acc) }] : [];
  })
    .sort((a, b) => a.score - b.score || (a.letter < b.letter ? -1 : 1))
    .slice(0, count)
    .map((x) => x.letter);
}

/** The letters keyed most slowly, slowest first. Needs MIN_SAMPLES per letter. */
export function slowestToKey(data: StatsData, count = 5): Letter[] {
  return LETTERS.flatMap((letter) => {
    const rec = data[letter];
    const wpm = speedWpm(rec);
    return wpm !== null && rec!.keyed.length >= MIN_SAMPLES ? [{ letter, wpm }] : [];
  })
    .sort((a, b) => a.wpm - b.wpm || (a.letter < b.letter ? -1 : 1))
    .slice(0, count)
    .map((x) => x.letter);
}

/**
 * How much practice a letter needs, as a weight for picking drill questions:
 * 1 for a letter you know well, up to about 3.5 for one you keep missing or
 * key far slower than your others. Letters never heard sit a little above 1,
 * so they get tried.
 */
export function weakness(data: StatsData, letter: Letter): number {
  const rec = data[letter];
  const acc = accuracy(rec);
  let w = acc ? 1 + 2 * (1 - smoothedRate(acc)) : 1.3;

  const wpm = speedWpm(rec);
  if (wpm !== null) {
    const others = LETTERS.map((l) => speedWpm(data[l])).filter((v): v is number => v !== null);
    const typical = median(others);
    // Slower than your own typical speed adds up to half a point.
    if (wpm < typical) w += Math.min(0.5, (typical / wpm - 1) * 0.5);
  }
  return w;
}

export function hasAnyStats(data: StatsData): boolean {
  return LETTERS.some((l) => (data[l]?.heard.length ?? 0) > 0 || (data[l]?.keyed.length ?? 0) > 0);
}

/** Turn anything read back from storage into valid stats. */
export function sanitizeStats(raw: unknown): StatsData {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: StatsData = {};
  for (const letter of LETTERS) {
    const rec = (raw as Record<string, unknown>)[letter];
    if (typeof rec !== 'object' || rec === null) continue;
    const r = rec as Record<string, unknown>;
    const heard = typeof r.heard === 'string' ? r.heard.replace(/[^01]/g, '').slice(-HEARD_WINDOW) : '';
    const keyed = Array.isArray(r.keyed)
      ? r.keyed
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 20 && v <= 600)
          .map(Math.round)
          .slice(-KEYED_WINDOW)
      : [];
    if (heard !== '' || keyed.length > 0) out[letter] = { heard, keyed };
  }
  return out;
}
