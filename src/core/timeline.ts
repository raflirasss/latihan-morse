/**
 * Turns text into a playback timeline: when every tone starts and stops, and
 * when each letter's lit path should clear. Times are ms from the first tone.
 * The audio scheduler and the tree animation both read this one structure, so
 * sound and light can never disagree about the rhythm.
 */

import { MORSE, pathTo, sanitizeText, type Letter, type Signal } from './morse';
import type { PlaybackTiming } from './timing';

export interface TimelineSignal {
  letterIndex: number;
  signal: Signal;
  /** The tree node this signal lands on. */
  code: string;
  start: number;
  end: number;
}

export interface TimelineLetter {
  index: number;
  letter: Letter;
  code: string;
  start: number;
  /** End of the letter's last tone. */
  end: number;
  /** When the lit path goes dark again. */
  clearAt: number;
}

export interface Timeline {
  text: string;
  letters: TimelineLetter[];
  signals: TimelineSignal[];
  /** Until the last path has cleared. */
  duration: number;
}

export function buildTimeline(text: string, timing: PlaybackTiming): Timeline {
  const clean = sanitizeText(text);
  const letters: TimelineLetter[] = [];
  const signals: TimelineSignal[] = [];
  let t = 0;

  for (const word of clean.split(' ').filter(Boolean)) {
    let firstInWord = true;
    for (const ch of word) {
      const letter = ch as Letter;
      const code = MORSE[letter];
      if (letters.length > 0) t += firstInWord ? timing.wordGap : timing.letterGap;
      firstInWord = false;

      const index = letters.length;
      const start = t;
      pathTo(code).forEach((node, i) => {
        if (i > 0) t += timing.intraGap;
        const signal: Signal = node.endsWith('.') ? '.' : '-';
        const duration = signal === '.' ? timing.dot : timing.dash;
        signals.push({ letterIndex: index, signal, code: node, start: t, end: t + duration });
        t += duration;
      });
      letters.push({ index, letter, code, start, end: t, clearAt: t + timing.pathHold });
    }
  }

  // A path must be dark again before the next letter starts. At slow speeds
  // the full hold fits in the gap; at fast speeds it is cut short, leaving a
  // short beat of darkness so two letters never blur into one.
  for (let i = 0; i < letters.length - 1; i++) {
    const current = letters[i]!;
    const next = letters[i + 1]!;
    const gap = next.start - current.end;
    const breath = Math.min(150, Math.max(40, gap * 0.3));
    current.clearAt = Math.min(current.clearAt, next.start - breath);
  }

  const last = letters[letters.length - 1];
  return { text: clean, letters, signals, duration: last ? last.clearAt : 0 };
}
