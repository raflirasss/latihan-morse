/**
 * Turns key presses into Morse: press durations become dits and dahs, and the
 * silences between them commit letters and spaces.
 *
 * This module never reads the clock. Every function takes the current time as
 * an argument and returns a new state plus the events that happened, so the
 * whole thing can be driven by a fake timeline in tests. The caller is
 * expected to call `tick` regularly (once per animation frame is plenty); the
 * results do not depend on how often it does, because `press` and `release`
 * first settle everything that was due before them.
 */

import { ROOT, charAt, nextCode, type Char, type Signal } from './morse';

export interface ClassifierConfig {
  dotDashThreshold: number;
  letterCommit: number;
  wordCommit: number;
}

export interface ClassifierState {
  /** Signals locked in for the letter being keyed. */
  readonly code: string;
  readonly pressedAt: number | null;
  /** The current press has already crossed the dit/dah threshold. */
  readonly crossed: boolean;
  /** The current press was rejected; ignore it until it is released. */
  readonly dead: boolean;
  readonly lastReleaseAt: number | null;
  /** At least one letter has been committed since the last space. */
  readonly wordOpen: boolean;
}

export type ClassifierEvent =
  /**
   * Key went down. `preview` is the dit child: where a release right now
   * would land (null if only a dah can follow). `fresh`: this press starts a
   * new character.
   */
  | { type: 'down'; preview: string | null; fresh: boolean }
  /** Still held at the threshold: the press is a dah. Swap the highlight. */
  | { type: 'swap'; from: string | null; preview: string }
  /** Key came up and the signal is locked in. `code` is the node reached. */
  | { type: 'signal'; signal: Signal; code: string }
  /** The press was cancelled (focus lost, pointer cancelled). Nothing is keyed. */
  | { type: 'abort'; preview: string }
  /** The tree has no such branch. `at` is where the user was standing. */
  | { type: 'invalid'; at: string }
  /** A character is done: a letter, a digit or a punctuation mark. */
  | { type: 'letter'; letter: Char; code: string }
  | { type: 'space' };

export interface Step {
  state: ClassifierState;
  events: ClassifierEvent[];
}

export function initialState(): ClassifierState {
  return {
    code: ROOT,
    pressedAt: null,
    crossed: false,
    dead: false,
    lastReleaseAt: null,
    wordOpen: false,
  };
}

/** True when nothing is pending: no press, no half-keyed letter, no space due. */
export function isIdle(s: ClassifierState): boolean {
  return s.pressedAt === null && s.code === ROOT && !(s.wordOpen && s.lastReleaseAt !== null);
}

/** Apply every time-based transition that is due at time `t`. */
function settle(
  s: ClassifierState,
  t: number,
  cfg: ClassifierConfig,
  events: ClassifierEvent[],
): ClassifierState {
  if (s.pressedAt !== null) {
    if (!s.dead && !s.crossed && t - s.pressedAt >= cfg.dotDashThreshold) {
      const dit = nextCode(s.code, '.');
      const dah = nextCode(s.code, '-');
      if (dah !== null) {
        events.push({ type: 'swap', from: dit, preview: dah });
        return { ...s, crossed: true };
      }
      // Held into a dah where only a dit can follow.
      events.push({ type: 'invalid', at: s.code });
      return { ...s, code: ROOT, crossed: true, dead: true };
    }
    return s;
  }

  if (s.lastReleaseAt === null) return s;
  const silence = t - s.lastReleaseAt;
  let next = s;

  if (next.code !== ROOT && silence >= cfg.letterCommit) {
    next = finishChar(next, events);
  }
  if (next.wordOpen && next.code === ROOT && silence >= cfg.wordCommit) {
    events.push({ type: 'space' });
    next = { ...next, wordOpen: false, lastReleaseAt: null };
  }
  return next;
}

/**
 * Close the character being keyed. Keying can stop part-way along a path that
 * only leads to longer codes (..-- is on the way to 2 and ?, but is nothing on
 * its own); that is reported as invalid.
 */
function finishChar(s: ClassifierState, events: ClassifierEvent[]): ClassifierState {
  const letter = charAt(s.code);
  if (letter !== null) events.push({ type: 'letter', letter, code: s.code });
  else events.push({ type: 'invalid', at: s.code });
  return { ...s, code: ROOT, wordOpen: letter !== null || s.wordOpen };
}

export function tick(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  const events: ClassifierEvent[] = [];
  return { state: settle(s, t, cfg, events), events };
}

export function press(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  if (s.pressedAt !== null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  const settled = settle(s, t, cfg, events);

  const dit = nextCode(settled.code, '.');
  if (dit === null && nextCode(settled.code, '-') === null) {
    // The end of every path: there is nowhere left to go, so another signal
    // is wrong the moment the key goes down.
    events.push({ type: 'invalid', at: settled.code });
    return {
      state: { ...settled, code: ROOT, pressedAt: t, crossed: false, dead: true },
      events,
    };
  }
  events.push({ type: 'down', preview: dit, fresh: settled.code === ROOT });
  return { state: { ...settled, pressedAt: t, crossed: false, dead: false }, events };
}

export function release(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  if (s.pressedAt === null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  const settled = settle(s, t, cfg, events);
  const up = { pressedAt: null, crossed: false, dead: false, lastReleaseAt: t } as const;

  if (settled.dead) return { state: { ...settled, ...up }, events };

  const signal: Signal = settled.crossed ? '-' : '.';
  const code = nextCode(settled.code, signal);
  if (code === null) {
    // Released as a dit where only a dah can follow (6, for instance).
    events.push({ type: 'invalid', at: settled.code });
    return { state: { ...settled, ...up, code: ROOT }, events };
  }
  events.push({ type: 'signal', signal, code });
  return { state: { ...settled, ...up, code }, events };
}

/**
 * "Send it now", for when waiting for the pause is too slow. With a letter
 * half keyed, it commits that letter at once; with nothing pending, it ends
 * the word at once. Ignored while the key is down.
 *
 * After a forced letter the word still closes by itself after `wordCommit` of
 * silence, exactly as if the letter had committed on its own.
 */
export function commit(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  if (s.pressedAt !== null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  const settled = settle(s, t, cfg, events);

  if (settled.code !== ROOT) return { state: finishChar(settled, events), events };
  if (settled.wordOpen) {
    events.push({ type: 'space' });
    return { state: { ...settled, wordOpen: false, lastReleaseAt: null }, events };
  }
  return { state: settled, events };
}

/**
 * A signal whose kind is already known: an element sent by a paddle keyer
 * (core/iambic), from `start` to `end`. It steps along the tree like a
 * press-and-release would, and the silence that commits the character is
 * counted from `end`.
 */
export function keySignal(
  s: ClassifierState,
  signal: Signal,
  start: number,
  end: number,
  cfg: ClassifierConfig,
): Step {
  const events: ClassifierEvent[] = [];
  const settled = settle(s, start, cfg, events);
  const code = nextCode(settled.code, signal);
  if (code === null) {
    events.push({ type: 'invalid', at: settled.code });
    return { state: { ...settled, code: ROOT, lastReleaseAt: end }, events };
  }
  events.push({ type: 'signal', signal, code });
  return { state: { ...settled, code, lastReleaseAt: end }, events };
}

/** Drop the press in progress without keying anything. */
export function cancel(s: ClassifierState, t: number): Step {
  if (s.pressedAt === null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  if (!s.dead) {
    const preview = nextCode(s.code, s.crossed ? '-' : '.');
    if (preview !== null) events.push({ type: 'abort', preview });
  }
  return {
    state: { ...s, pressedAt: null, crossed: false, dead: false, lastReleaseAt: t },
    events,
  };
}
