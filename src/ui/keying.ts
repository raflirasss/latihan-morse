/**
 * A keying session: the keyer, the classifier, the sidetone and a tree, wired
 * together. A screen that wants live keying creates one of these and listens
 * for letters. All the rules live in core/classifier; this module only turns
 * its events into light, sound and vibration.
 */

import { keyDown, keyUp } from '../audio/tone';
import {
  cancel,
  commit,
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
import { pathTo, type Char } from '../core/morse';
import { recordKeyed } from '../core/stats';
import { createKeyer } from '../input/keyer';
import { getSettings, updateStats } from '../storage/store';
import { buzz } from './haptics';
import type { TreeView } from './tree/tree';

export interface KeyingHandlers {
  /** The key is about to go down. A good moment to stop anything else that is playing. */
  onPress?(t: number): void;
  /** The physical key changed state, valid press or not. */
  onDown?(down: boolean): void;
  /** Signals locked in so far for the unfinished letter ("" when there are none). */
  onPending?(code: string): void;
  /** A character is done. `releasedAt`: when its last signal was released. */
  onLetter?(letter: Char, code: string, releasedAt: number): void;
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
  /** When the first signal of the letter being keyed went down, for the keying-speed stats. */
  let letterStart: number | null = null;

  const paint = () => tree.setLit(linger ?? pathTo(state.code), preview);

  const silence = () => {
    keyUp();
    tree.setLive(false);
  };

  function handle(e: ClassifierEvent, before: ClassifierState, t: number): void {
    switch (e.type) {
      case 'down':
        if (e.fresh) letterStart = t;
        linger = null;
        // Nothing new lights yet. Lighting the dit branch here and then jumping
        // to the dah branch at the threshold made every dah flicker through a
        // dit first. The press is felt through the beep, the card going down
        // and the antenna; the branch lights once it is known: the dah branch
        // the moment the hold crosses the threshold, the dit branch on release.
        preview = null;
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
        letterStart = null;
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
        // Speed is measured from the first press to the last release of the letter.
        if (letterStart !== null && before.lastReleaseAt !== null) {
          const ms = before.lastReleaseAt - letterStart;
          const letter = e.letter;
          updateStats((stats) => recordKeyed(stats, letter, ms));
        }
        letterStart = null;
        on.onPending?.('');
        on.onLetter?.(e.letter, e.code, before.lastReleaseAt ?? t);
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
    allows: (source) => getSettings().keyWith === source,
    onPress(t) {
      on.onPress?.(t);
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
    onCommit(t) {
      run((s, cfg) => commit(s, t, cfg), t);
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
      letterStart = null;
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
