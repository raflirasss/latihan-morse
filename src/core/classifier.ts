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

import { ROOT, childOf, letterAt, type Letter, type Signal } from './morse';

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
  /** Key went down. `preview` is the dit child: where a release right now would land. */
  | { type: 'down'; preview: string }
  /** Still held at the threshold: the press is a dah. Swap the highlight. */
  | { type: 'swap'; from: string; preview: string }
  /** Key came up and the signal is locked in. `code` is the node reached. */
  | { type: 'signal'; signal: Signal; code: string }
  /** The press was cancelled (focus lost, pointer cancelled). Nothing is keyed. */
  | { type: 'abort'; preview: string }
  /** The tree has no such branch. `at` is where the user was standing. */
  | { type: 'invalid'; at: string }
  | { type: 'letter'; letter: Letter; code: string }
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
      const dit = childOf(s.code, '.');
      const dah = childOf(s.code, '-');
      if (dit !== null && dah !== null) {
        events.push({ type: 'swap', from: dit, preview: dah });
        return { ...s, crossed: true };
      }
      // Held into a dah where the tree only has a dit (U and R).
      events.push({ type: 'invalid', at: s.code });
      return { ...s, code: ROOT, crossed: true, dead: true };
    }
    return s;
  }

  if (s.lastReleaseAt === null) return s;
  const silence = t - s.lastReleaseAt;
  let next = s;

  if (next.code !== ROOT && silence >= cfg.letterCommit) {
    const letter = letterAt(next.code);
    if (letter !== null) events.push({ type: 'letter', letter, code: next.code });
    next = { ...next, code: ROOT, wordOpen: letter !== null || next.wordOpen };
  }
  if (next.wordOpen && next.code === ROOT && silence >= cfg.wordCommit) {
    events.push({ type: 'space' });
    next = { ...next, wordOpen: false, lastReleaseAt: null };
  }
  return next;
}

export function tick(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  const events: ClassifierEvent[] = [];
  return { state: settle(s, t, cfg, events), events };
}

export function press(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  if (s.pressedAt !== null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  const settled = settle(s, t, cfg, events);

  const dit = childOf(settled.code, '.');
  if (dit === null) {
    // A leaf (or O): there is nowhere left to go, so a fifth signal is wrong
    // the moment the key goes down.
    events.push({ type: 'invalid', at: settled.code });
    return {
      state: { ...settled, code: ROOT, pressedAt: t, crossed: false, dead: true },
      events,
    };
  }
  events.push({ type: 'down', preview: dit });
  return { state: { ...settled, pressedAt: t, crossed: false, dead: false }, events };
}

export function release(s: ClassifierState, t: number, cfg: ClassifierConfig): Step {
  if (s.pressedAt === null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  const settled = settle(s, t, cfg, events);
  const up = { pressedAt: null, crossed: false, dead: false, lastReleaseAt: t } as const;

  if (settled.dead) return { state: { ...settled, ...up }, events };

  const signal: Signal = settled.crossed ? '-' : '.';
  const code = childOf(settled.code, signal);
  if (code === null) {
    // Unreachable: the dit child is checked on press, the dah child on swap.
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

  if (settled.code !== ROOT) {
    const letter = letterAt(settled.code);
    if (letter !== null) events.push({ type: 'letter', letter, code: settled.code });
    return {
      state: { ...settled, code: ROOT, wordOpen: letter !== null || settled.wordOpen },
      events,
    };
  }
  if (settled.wordOpen) {
    events.push({ type: 'space' });
    return { state: { ...settled, wordOpen: false, lastReleaseAt: null }, events };
  }
  return { state: settled, events };
}

/** Drop the press in progress without keying anything. */
export function cancel(s: ClassifierState, t: number): Step {
  if (s.pressedAt === null) return { state: s, events: [] };
  const events: ClassifierEvent[] = [];
  if (!s.dead) {
    const preview = childOf(s.code, s.crossed ? '-' : '.');
    if (preview !== null) events.push({ type: 'abort', preview });
  }
  return {
    state: { ...s, pressedAt: null, crossed: false, dead: false, lastReleaseAt: t },
    events,
  };
}
