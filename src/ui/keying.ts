/**
 * A keying session: the keyer, the classifier, the sidetone and a tree, wired
 * together. A screen that wants live keying creates one of these and listens
 * for letters. All the rules live in core/classifier; this module only turns
 * its events into light, sound and vibration.
 */

import { keyDown, keyUp } from '../audio/tone';
import {
  cancel,
  initialState,
  isIdle,
  press,
  release,
  tick,
  type ClassifierConfig,
  type ClassifierEvent,
  type ClassifierState,
  type Step,
} from '../core/classifier';
import { pathTo, type Letter } from '../core/morse';
import { createKeyer } from '../input/keyer';
import { getSettings } from '../storage/store';
import { buzz } from './haptics';
import type { TreeView } from './tree/tree';

export interface KeyingHandlers {
  /** The key is about to go down. A good moment to stop anything else that is playing. */
  onPress?(): void;
  /** The physical key changed state, valid press or not. */
  onDown?(down: boolean): void;
  /** Signals locked in so far for the unfinished letter ("" when there are none). */
  onPending?(code: string): void;
  onLetter?(letter: Letter, code: string): void;
  onSpace?(): void;
  /** The tree has no such branch. */
  onInvalid?(): void;
}

export interface Keying {
  /** Make an element act as the key (Space and Enter always do). */
  addArea(el: HTMLElement): void;
  /** Forget the half-keyed letter and darken the tree. */
  reset(): void;
  destroy(): void;
}

export function createKeying(tree: TreeView, on: KeyingHandlers = {}): Keying {
  let state = initialState();
  /** The node under the finger: lit, but not locked in yet. */
  let preview: string | null = null;
  /** A committed letter's path, kept lit for a moment after it is done. */
  let linger: string[] | null = null;
  let lingerUntil = 0;
  let frame = 0;

  const paint = () => tree.setLit(linger ?? pathTo(state.code), preview);

  const silence = () => {
    keyUp();
    tree.setLive(false);
  };

  function handle(e: ClassifierEvent, before: ClassifierState, t: number): void {
    switch (e.type) {
      case 'down':
        linger = null;
        preview = e.preview;
        keyDown();
        tree.setLive(true);
        buzz(8);
        break;
      case 'swap':
        preview = e.preview;
        buzz(18);
        break;
      case 'signal':
        preview = null;
        paint(); // light the node before it bursts
        tree.burst(e.code);
        on.onPending?.(e.code);
        break;
      case 'abort':
        preview = null;
        break;
      case 'invalid':
        preview = null;
        linger = null;
        silence();
        buzz([30, 40, 30]);
        on.onPending?.('');
        on.onInvalid?.();
        break;
      case 'letter': {
        // The path outlives the commit: it clears `pathHold` after the last
        // release, but never before the letter itself has been committed.
        const s = getSettings();
        linger = pathTo(e.code);
        lingerUntil = (before.lastReleaseAt ?? t) + Math.max(s.pathHold, s.letterCommit);
        on.onPending?.('');
        on.onLetter?.(e.letter, e.code);
        break;
      }
      case 'space':
        on.onSpace?.();
        break;
    }
  }

  function run(step: (s: ClassifierState, cfg: ClassifierConfig) => Step, t: number): void {
    const before = state;
    const result = step(before, getSettings());
    state = result.state;
    for (const event of result.events) handle(event, before, t);
    paint();
    schedule();
  }

  /** Time-based transitions: the dah swap, letter and word commits, the path clearing. */
  const loop = () => {
    frame = 0;
    const now = performance.now();
    run((s, cfg) => tick(s, now, cfg), now);
    if (linger !== null && now >= lingerUntil) {
      linger = null;
      paint();
    }
    schedule();
  };

  /** The loop only runs while something is pending. */
  function schedule(): void {
    if (frame === 0 && (!isIdle(state) || linger !== null)) frame = requestAnimationFrame(loop);
  }

  const keyer = createKeyer({
    onPress(t) {
      on.onPress?.();
      on.onDown?.(true);
      run((s, cfg) => press(s, t, cfg), t);
    },
    onRelease(t) {
      on.onDown?.(false);
      silence();
      run((s, cfg) => release(s, t, cfg), t);
    },
    onCancel(t) {
      on.onDown?.(false);
      silence();
      run((s) => cancel(s, t), t);
    },
  });

  return {
    addArea(el) {
      keyer.addArea(el);
    },
    reset() {
      state = initialState();
      preview = null;
      linger = null;
      silence();
      paint();
      on.onPending?.('');
    },
    destroy() {
      keyer.destroy();
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      silence();
    },
  };
}
