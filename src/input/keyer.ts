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
  /** "Send it now": a right-click on a key area, or the right arrow key. */
  onCommit?(t: number): void;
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

/** Event time on the performance.now() timeline, with a guard for odd browsers. */
function stamp(e: Event): number {
  const now = performance.now();
  return Math.abs(e.timeStamp - now) < 1000 ? e.timeStamp : now;
}

export function createKeyer(handlers: KeyerHandlers): Keyer {
  const sources = new Set<string>();
  const cleanups: Array<() => void> = [];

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

  function addArea(el: HTMLElement): () => void {
    el.dataset.keyArea = '';
    const id = (e: PointerEvent) => `pointer:${e.pointerId}`;

    const offs = [
      listen(el, 'pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button === 2) {
          // Right-click: send what is keyed so far, now.
          e.preventDefault();
          handlers.onCommit?.(stamp(e));
          return;
        }
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target instanceof Element && e.target.closest('[data-no-key]')) return;
        e.preventDefault(); // no text selection, no focus theft, no ghost mouse events
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone; pointerup / cancel will still reach us or not matter.
        }
        down(id(e), stamp(e));
      }),
      listen(el, 'pointerup', (e) => up(id(e), stamp(e))),
      listen(el, 'pointercancel', (e) => drop(id(e), stamp(e))),
      // Safety net: capture lost without an up (element removed, browser quirk).
      listen(el, 'lostpointercapture', (e) => up(id(e), stamp(e))),
      // A long press is a dah, and a right-click is "send": never the context menu.
      listen(el, 'contextmenu', (e) => e.preventDefault()),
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
