/**
 * A keying session: the keyer, the classifier, the sidetone and a tree, wired
 * together. A screen that wants live keying creates one of these and listens
 * for letters. All the rules live in core/classifier (and core/iambic for the
 * paddle); this module only turns their events into light, sound and vibration.
 *
 * Two key styles (Settings): a straight key, where the length of each press
 * decides dit or dah, and an iambic paddle, where a keyer machine sends
 * perfectly timed elements for as long as a paddle is held.
 */

import { hushKey, keyDown, keyUp, scheduleTone } from '../audio/tone';
import {
  cancel,
  commit,
  initialState,
  isIdle,
  keySignal,
  press,
  release,
  tick,
  type ClassifierConfig,
  type ClassifierEvent,
  type ClassifierState,
  type Step,
} from '../core/classifier';
import { iambicBusy, iambicInitial, iambicNextAt, iambicPaddle, iambicTick, type IambicStep, type IambicState } from '../core/iambic';
import { pathTo, type Char } from '../core/morse';
import { paddleConfig } from '../core/settings';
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
  /** The paddle keyer machine, and a timer that wakes it exactly when it is due. */
  let iambic: IambicState = iambicInitial();
  let iambicTimer = 0;

  const paddleOn = () => getSettings().keyStyle === 'paddle';
  /** Commit timing: the straight key's from Settings, the paddle's from its speed. */
  const config = (): ClassifierConfig => (paddleOn() ? paddleConfig(getSettings()) : getSettings());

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
    const result = step(before, config());
    state = result.state;
    for (const event of result.events) handle(event, before, t);
    paint();
    schedule();
  }

  // ---- Paddle -------------------------------------------------------------------

  /** Feed the paddle machine and act on what it sends. */
  function paddleStep(step: (s: IambicState, unit: number) => IambicStep): void {
    const { unit } = paddleConfig(getSettings());
    const result = step(iambic, unit);
    iambic = result.state;
    for (const ev of result.events) {
      if (ev.type === 'start') {
        // The element's kind is known from the start, so it lights at once.
        on.onPress?.(ev.at);
        on.onDown?.(true);
        scheduleTone(ev.at, ev.end);
        tree.setLive(true);
        buzz(6);
        const before = state;
        const keyed = keySignal(before, ev.signal, ev.at, ev.end, config());
        state = keyed.state;
        for (const e of keyed.events) {
          if (e.type === 'signal') {
            linger = null;
            preview = e.code; // shown pressed in while it sounds
            on.onPending?.(e.code);
          } else {
            handle(e, before, ev.at);
          }
        }
        paint();
      } else {
        on.onDown?.(false);
        tree.setLive(false);
        if (preview !== null) {
          const code = preview;
          preview = null;
          paint();
          tree.burst(code);
        }
      }
    }
    schedule();
    wakePaddle();
  }

  /** A timer for the machine's next due moment: tighter than waiting for a frame. */
  function wakePaddle(): void {
    window.clearTimeout(iambicTimer);
    const next = iambicNextAt(iambic);
    if (next === null) return;
    iambicTimer = window.setTimeout(
      () => paddleStep((s, unit) => iambicTick(s, performance.now(), unit)),
      Math.max(0, next - performance.now()),
    );
  }

  /** Time-based transitions: the dah swap, letter and word commits, the path clearing. */
  const loop = () => {
    frame = 0;
    const now = performance.now();
    if (iambicBusy(iambic, now)) paddleStep((s, unit) => iambicTick(s, now, unit));
    run((s, cfg) => tick(s, now, cfg), now);
    if (linger !== null && now >= lingerUntil) {
      linger = null;
      paint();
    }
    schedule();
  };

  /** The loop only runs while something is pending. */
  function schedule(): void {
    const busy = !isIdle(state) || linger !== null || iambicBusy(iambic, performance.now());
    if (frame === 0 && busy) frame = requestAnimationFrame(loop);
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
    paddle: paddleOn,
    onPaddle(side, down, t) {
      paddleStep((s, unit) => iambicPaddle(s, side, down, t, unit));
    },
  });

  return {
    addArea(el) {
      keyer.addArea(el);
    },
    reset() {
      iambic = iambicInitial();
      window.clearTimeout(iambicTimer);
      hushKey();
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
      window.clearTimeout(iambicTimer);
      hushKey();
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      silence();
    },
  };
}
