/**
 * An iambic keyer: the machine behind a paddle. The dit paddle sends dits and
 * the dah paddle dahs, each the right length for the speed, with exactly one
 * unit of silence between them. Hold a paddle and it repeats; squeeze both and
 * they alternate. A paddle pressed while another element is sounding is
 * remembered, so a quick tap is never lost.
 *
 * Pure: times come in as arguments. The caller sends paddle changes and ticks
 * often; the machine says when each element starts and stops.
 */

import type { Signal } from './morse';

export interface IambicState {
  /** Paddles held right now. */
  readonly held: { readonly '.': boolean; readonly '-': boolean };
  /** Paddles pressed during an element, still owed one element each. */
  readonly memory: { readonly '.': boolean; readonly '-': boolean };
  /** The element sounding now (or whose gap is still running). */
  readonly current: { readonly signal: Signal; readonly start: number; readonly end: number } | null;
  /** Earliest start for the next element: one unit after the last one ended. */
  readonly readyAt: number;
  readonly last: Signal | null;
  /** When the paddles last changed. Nothing wanted can predate it. */
  readonly inputAt: number;
}

export type IambicEvent =
  | { type: 'start'; signal: Signal; at: number; end: number }
  | { type: 'stop'; signal: Signal; at: number };

export interface IambicStep {
  state: IambicState;
  events: IambicEvent[];
}

export function iambicInitial(): IambicState {
  return {
    held: { '.': false, '-': false },
    memory: { '.': false, '-': false },
    current: null,
    readyAt: -Infinity,
    last: null,
    inputAt: -Infinity,
  };
}

/** Which element comes next, if any. */
function choose(s: IambicState): Signal | null {
  const want = (p: Signal) => s.held[p] || s.memory[p];
  const dit = want('.');
  const dah = want('-');
  // Both wanted: alternate.
  if (dit && dah) return s.last === '.' ? '-' : '.';
  if (dit) return '.';
  if (dah) return '-';
  return null;
}

/** Run the machine forward to time `t`. */
function advance(s: IambicState, t: number, unit: number, events: IambicEvent[]): IambicState {
  let state = s;
  for (let guard = 0; guard < 1000; guard++) {
    const cur = state.current;
    if (cur && t >= cur.end && cur.end > -Infinity) {
      events.push({ type: 'stop', signal: cur.signal, at: cur.end });
      state = { ...state, current: null };
      continue;
    }
    if (cur || t < state.readyAt) return state;

    const signal = choose(state);
    if (signal === null) return state;
    // What is wanted now has been wanted since the paddles last changed, so
    // the element starts at the later of that moment and the end of the gap:
    // chained elements land exactly on time, however late the tick comes, and
    // from rest an element starts when the paddle went down.
    const start = Math.max(state.readyAt, state.inputAt);
    const end = start + (signal === '.' ? unit : 3 * unit);
    events.push({ type: 'start', signal, at: start, end });
    state = {
      ...state,
      memory: { ...state.memory, [signal]: false },
      current: { signal, start, end },
      readyAt: end + unit,
      last: signal,
    };
  }
  return state;
}

export function iambicTick(s: IambicState, t: number, unit: number): IambicStep {
  const events: IambicEvent[] = [];
  return { state: advance(s, t, unit, events), events };
}

export function iambicPaddle(s: IambicState, paddle: Signal, down: boolean, t: number, unit: number): IambicStep {
  const events: IambicEvent[] = [];
  let state = advance(s, t, unit, events);
  const busy = state.current !== null || t < state.readyAt;
  state = {
    ...state,
    held: { ...state.held, [paddle]: down },
    inputAt: t,
    // Pressed while something is sounding: owed one element later.
    memory: down && busy ? { ...state.memory, [paddle]: true } : state.memory,
  };
  return { state: advance(state, t, unit, events), events };
}

/** Is anything still going on (sounding, owed, or held)? */
export function iambicBusy(s: IambicState, t: number): boolean {
  return s.current !== null || t < s.readyAt || s.held['.'] || s.held['-'] || s.memory['.'] || s.memory['-'];
}

/** When the machine next needs a tick, or null when it can sleep. */
export function iambicNextAt(s: IambicState): number | null {
  if (s.current) return s.current.end;
  if (choose(s) !== null) return s.readyAt;
  return null;
}
