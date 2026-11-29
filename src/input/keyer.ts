/**
 * One key, many ways to press it. Pointer presses on any registered key area
 * and the Space / Enter keys are merged into a single press / release stream:
 * the key is "down" while at least one source holds it.
 *
 * Timestamps come from the input events themselves, which is more precise
 * than reading the clock inside the handler.
 */

export interface KeyerHandlers {
  onPress(t: number): void;
  onRelease(t: number): void;
  /** The press was interrupted (focus lost, pointer cancelled). Nothing was keyed. */
  onCancel(t: number): void;
  /** "Send it now": a right-click or a two-finger tap on a key area, or the right arrow key. */
  onCommit?(t: number): void;
  /**
   * May this source key right now? Asked on every press, so a settings change
   * applies at once. Touch is never asked: it always keys. Default: yes.
   */
  allows?(source: 'keyboard' | 'mouse'): boolean;
}

export interface Keyer {
  /** Make an element act as the key. Returns a function that undoes it. */
  addArea(el: HTMLElement): () => void;
  destroy(): void;
}

/** Focused controls keep their own Space / Enter behaviour, unless they are the key. */
const OWN_KEYS = 'input, textarea, select, button, a[href], [role="switch"], [contenteditable]';
const KEYS = new Set(['Space', 'Enter', 'NumpadEnter']);
/** Sends the letter (or ends the word) without waiting for the pause. */
const COMMIT_KEYS = new Set(['ArrowRight']);

/**
 * Two fingers landing this close together are one gesture ("send"), not two
 * presses. A second finger arriving later, while the first holds a dah, is
 * just ignored, as before.
 */
export const TWO_FINGER_MS = 120;

/**
 * The finger a new touch pairs with into a two-finger tap: one still down
 * that landed at most TWO_FINGER_MS earlier. Pure, so it can be tested.
 */
export function twoFingerPartner(
  downs: ReadonlyMap<string, number>,
  t: number,
  windowMs: number = TWO_FINGER_MS,
): string | null {
  for (const [id, at] of downs) if (t - at >= 0 && t - at <= windowMs) return id;
  return null;
}

/** Event time on the performance.now() timeline, with a guard for odd browsers. */
function stamp(e: Event): number {
  const now = performance.now();
  return Math.abs(e.timeStamp - now) < 1000 ? e.timeStamp : now;
}

export function createKeyer(handlers: KeyerHandlers): Keyer {
  const allowed = (source: 'keyboard' | 'mouse') => handlers.allows?.(source) ?? true;
  const sources = new Set<string>();
  const cleanups: Array<() => void> = [];
  /** Touches currently down on a key area, with when they landed. */
  const touches = new Map<string, number>();
  /** Fingers that made up a two-finger tap: their lifting means nothing. */
  const gesture = new Set<string>();

  const down = (id: string, t: number) => {
    if (sources.has(id)) return;
    sources.add(id);
    if (sources.size === 1) handlers.onPress(t);
  };
  const up = (id: string, t: number) => {
    if (!sources.delete(id)) return;
    if (sources.size === 0) handlers.onRelease(t);
  };
  const drop = (id: string, t: number) => {
    if (!sources.delete(id)) return;
    if (sources.size === 0) handlers.onCancel(t);
  };
  const dropAll = () => {
    touches.clear();
    gesture.clear();
    if (sources.size === 0) return;
    sources.clear();
    handlers.onCancel(performance.now());
  };

  const listen = <K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    type: K,
    fn: (e: GlobalEventHandlersEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) => {
    target.addEventListener(type, fn as EventListener, options);
    return () => target.removeEventListener(type, fn as EventListener, options);
  };

  // Keyboard
  cleanups.push(
    listen(window, 'keydown', (e) => {
      // Not keying with the keyboard: Space, Enter and the arrows keep their usual jobs.
      if (!allowed('keyboard')) return;
      if (handlers.onCommit && COMMIT_KEYS.has(e.code) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Arrow keys move the caret in text fields and sliders; leave those alone.
        const el = e.target instanceof Element ? e.target : null;
        if (el?.closest('input, textarea, select, [contenteditable]')) return;
        e.preventDefault();
        handlers.onCommit(stamp(e));
        return;
      }
      if (!KEYS.has(e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
      const id = `key:${e.code}`;
      if (e.repeat) {
        if (sources.has(id)) e.preventDefault();
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(OWN_KEYS) && !target.closest('[data-key-area]')) return;
      e.preventDefault(); // no page scroll, no button click
      down(id, stamp(e));
    }),
    listen(window, 'keyup', (e) => {
      if (!KEYS.has(e.code)) return;
      const id = `key:${e.code}`;
      if (sources.has(id)) e.preventDefault();
      up(id, stamp(e));
    }),
    listen(window, 'blur', dropAll),
  );
  const onVisibility = () => {
    if (document.hidden) dropAll();
  };
  document.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));

  /** A finger lifted. True if it belonged to a two-finger tap (and is now forgotten). */
  function settleGesture(pointer: string): boolean {
    touches.delete(pointer);
    return gesture.delete(pointer);
  }

  function addArea(el: HTMLElement): () => void {
    el.dataset.keyArea = '';
    const id = (e: PointerEvent) => `pointer:${e.pointerId}`;

    const offs = [
      listen(el, 'pointerdown', (e) => {
        // Not keying with the mouse: clicks on the card do nothing special.
        if (e.pointerType === 'mouse' && !allowed('mouse')) return;
        if (e.pointerType === 'mouse' && e.button === 2) {
          // Right-click: send what is keyed so far, now.
          e.preventDefault();
          handlers.onCommit?.(stamp(e));
          return;
        }
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target instanceof Element && e.target.closest('[data-no-key]')) return;
        e.preventDefault(); // no text selection, no focus theft, no ghost mouse events
        if (e.pointerType === 'touch' && handlers.onCommit) {
          const t = stamp(e);
          const partner = twoFingerPartner(touches, t);
          if (partner !== null) {
            // Two fingers at once: the first finger's press never happened; send now.
            touches.delete(partner);
            gesture.add(partner);
            gesture.add(id(e));
            drop(partner, t);
            handlers.onCommit(t);
            return;
          }
          touches.set(id(e), t);
        }
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone; pointerup / cancel will still reach us or not matter.
        }
        down(id(e), stamp(e));
      }),
      listen(el, 'pointerup', (e) => {
        if (settleGesture(id(e))) return;
        up(id(e), stamp(e));
      }),
      listen(el, 'pointercancel', (e) => {
        if (settleGesture(id(e))) return;
        drop(id(e), stamp(e));
      }),
      // Safety net: capture lost without an up (element removed, browser quirk).
      listen(el, 'lostpointercapture', (e) => {
        if (settleGesture(id(e))) return;
        up(id(e), stamp(e));
      }),
      // A long press is a dah, and a right-click is "send": never the context menu.
      listen(el, 'contextmenu', (e) => {
        const mouse = !(e instanceof PointerEvent) || e.pointerType === 'mouse' || e.pointerType === '';
        if (mouse && !allowed('mouse')) return;
        e.preventDefault();
      }),
    ];
    const off = () => {
      for (const fn of offs) fn();
      delete el.dataset.keyArea;
    };
    cleanups.push(off);
    return off;
  }

  return {
    addArea,
    destroy() {
      for (const fn of cleanups.splice(0)) fn();
      sources.clear();
    },
  };
}
