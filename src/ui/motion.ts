/**
 * Reduced motion. Either the operating system asks for it or the user flips
 * the switch in Settings; both end up as `data-motion="reduced"` on <html>,
 * which the stylesheet uses to switch animations off. Scripted effects
 * (particles, flying letters, shakes) check `motionOK()` before they start.
 */

const query =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

let userReduced = false;

/** Does the operating system ask for less motion? Then the in-app switch cannot turn it back on. */
export function systemReducesMotion(): boolean {
  return query?.matches ?? false;
}

/** Hear about the system setting changing. Returns the unsubscribe function. */
export function onSystemMotion(listener: () => void): () => void {
  query?.addEventListener('change', listener);
  return () => query?.removeEventListener('change', listener);
}

export function motionOK(): boolean {
  return !userReduced && !(query?.matches ?? false);
}

function sync(): void {
  document.documentElement.dataset.motion = motionOK() ? 'full' : 'reduced';
}

export function setReduceMotion(on: boolean): void {
  userReduced = on;
  sync();
}

query?.addEventListener('change', sync);
